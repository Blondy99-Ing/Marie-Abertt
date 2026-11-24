"""Lit schema.dsl, écrit ../sql/01_control.sql et ../sql/02_tenant.sql, et expose le modèle au générateur du document."""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "sql")
TS = "  created_at timestamptz NOT NULL DEFAULT now(),\n  updated_at timestamptz NOT NULL DEFAULT now()"


def load():
    dbs, db, sec, cur = {}, None, None, None
    for n, raw in enumerate(open(os.path.join(HERE, "schema.dsl"), encoding="utf-8"), 1):
        line = raw.strip()
        if not line:
            continue
        if line[0] == "@":
            db = dbs.setdefault(line[1:], [])
        elif line.startswith("## "):
            sec = line[3:]
        elif line.startswith("# "):
            name, purpose = line[2:].split(" : ", 1)
            cur = dict(name=name, purpose=purpose, sec=sec, cols=[], checks=[], idx=[])
            db.append(cur)
        elif line.startswith("! "):
            sql, why = line[2:].rsplit(" : ", 1)
            cur["checks"].append((sql, why))
        elif re.match(r"[uig] ", line):
            sql, why = line[2:].rsplit(" : ", 1)
            cols, _, where = sql.partition(" | ")
            cur["idx"].append((line[0], cols.strip(), where.strip(), why))
        else:
            spec, role = line.split(" : ", 1)
            m = re.match(r"(\w+) ([a-z]+(?:\([\d,]+\))?)(\?)?(.*)$", spec)
            if not m:
                sys.exit(f"ligne {n}: {line}")
            col = dict(name=m[1], type=m[2], null=bool(m[3]), role=role, pk=False, fk=None, cascade=False, default=None, enum=None, check=None)
            rest = m[4]
            b = re.search(r"\{([^}]*)\}", rest.replace("={}", ""))
            if b:
                body = b[1]
                if re.match(r"(>|between)", body):
                    col["check"] = body
                else:
                    col["enum"] = body.split(",")
            for tok in re.sub(r"(?<!=)\{[^}]*\}", "", rest).split():
                if tok == "pk":
                    col["pk"] = True
                elif tok == "cascade":
                    col["cascade"] = True
                elif tok.startswith("->"):
                    t, _, c = tok[2:].partition(".")
                    col["fk"] = (t, c or "id")
                elif tok.startswith("="):
                    col["default"] = tok[1:]
                else:
                    sys.exit(f"ligne {n}: jeton {tok}")
            # clé primaire de type tenant (copie d'identifiant) : pas de défaut
            cur["cols"].append(col)
    # FK vers la clé primaire réelle
    for tables in dbs.values():
        names = {t["name"]: t for t in tables}
        for t in tables:
            t["junction"] = any(c[0].startswith("PRIMARY KEY") for c in t["checks"])
            for c in t["cols"]:
                if c["fk"]:
                    ref = names[c["fk"][0]]
                    if c["fk"][1] not in [x["name"] for x in ref["cols"]]:
                        pk = [x["name"] for x in ref["cols"] if x["pk"]][0]
                        c["fk"] = (c["fk"][0], pk)
    return dbs


def lit(col):
    d = col["default"]
    if d == "now":
        return "now()"
    if d in ("true", "false") or re.fullmatch(r"-?\d+", d):
        return d
    return f"'{d}'" + ("::jsonb" if col["type"] == "jsonb" else "")


def ddl(tables):
    create, fk, cfk, excl, idx = [], [], [], [], []
    for t in tables:
        lines = []
        for c in t["cols"]:
            s = f"  {c['name']} {c['type']}"
            if c["pk"]:
                s += " PRIMARY KEY"
                if c["type"] == "uuid" and c["name"] == "id":
                    s += " DEFAULT gen_random_uuid()"
            elif not c["null"]:
                s += " NOT NULL"
            if c["default"] is not None:
                s += " DEFAULT " + lit(c)
            if c["enum"]:
                s += f" CHECK ({c['name']} IN ({', '.join(repr(e) for e in c['enum'])}))"
            if c["check"]:
                s += f" CHECK ({c['name']} {c['check']})"
            lines.append(s)
            if c["fk"]:
                fk.append(f"ALTER TABLE {t['name']} ADD FOREIGN KEY ({c['name']}) REFERENCES {c['fk'][0]}({c['fk'][1]}) ON DELETE {'CASCADE' if c['cascade'] else 'RESTRICT'};")
        for sql, _ in t["checks"]:
            if sql.startswith("FOREIGN"):
                cfk.append(f"ALTER TABLE {t['name']} ADD {sql} ON DELETE RESTRICT;")
            elif sql.startswith("EXCLUDE"):
                excl.append(f"ALTER TABLE {t['name']} ADD {sql};")
            else:
                lines.append("  " + sql)
        if not t["junction"]:
            lines.append(TS)
        create.append(f"-- {t['purpose']}\nCREATE TABLE {t['name']} (\n" + ",\n".join(lines) + "\n);")
        lead = set()
        for sql, _ in t["checks"]:
            m = re.match(r"(?:PRIMARY KEY|UNIQUE) \((\w+)", sql)
            if m:
                lead.add(m[1])
        for k, cols, where, _ in t["idx"]:
            if not where:
                lead.add(cols.split(",")[0].strip())
            using = "USING gist " if k == "g" else ""
            idx.append(f"CREATE {'UNIQUE ' if k == 'u' else ''}INDEX ON {t['name']} {using}({cols})" + (f" WHERE {where}" if where else "") + ";")
        # un index par clé étrangère non déjà couverte
        for c in t["cols"]:
            if c["fk"] and not c["pk"] and c["name"] not in lead:
                idx.append(f"CREATE INDEX ON {t['name']} ({c['name']});")
                lead.add(c["name"])
        for sql, _ in t["checks"]:
            m = re.match(r"FOREIGN KEY \((\w+)", sql)
            if m and m[1] not in lead:
                idx.append(f"CREATE INDEX ON {t['name']} ({m[1]});")
                lead.add(m[1])
    return create, fk, cfk, excl, idx


def main():
    os.makedirs(OUT, exist_ok=True)
    stats = {}
    for db, tables in load().items():
        create, fk, cfk, excl, idx = ddl(tables)
        parts = [f"-- EduPlan 4.1 : base {db}. Fichier généré par source/build_sql.py ; modifier schema.dsl.", "BEGIN;"]
        if db == "tenant":
            parts.append("CREATE EXTENSION IF NOT EXISTS btree_gist;")
        uniq = [i for i in idx if i.startswith("CREATE UNIQUE")]
        rest = [i for i in idx if not i.startswith("CREATE UNIQUE")]
        parts += ["\n".join(x) for x in (create, uniq, fk, cfk, excl, rest)]
        if db == "tenant":
            parts.append(open(os.path.join(HERE, "rules.sql"), encoding="utf-8").read())
        parts.append("COMMIT;")
        f = "01_control.sql" if db == "control" else "02_tenant.sql"
        open(os.path.join(OUT, f), "w", encoding="utf-8", newline="\n").write("\n\n".join(parts) + "\n")
        stats[db] = dict(tables=len(tables), cols=sum(len(t["cols"]) for t in tables), fk=len(fk) + len(cfk), idx=len(idx))
    return stats


if __name__ == "__main__":
    print(main())

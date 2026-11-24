"""Génère les modèles Django (non gérés) depuis docs/conception/source/schema.dsl.

Usage, depuis la racine du dépôt : python backend/tools/gen_models.py
La base reste l'autorité : contraintes, triggers et suppressions en cascade y sont appliqués.
"""
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "docs", "conception", "source"))
from build_sql import load  # noqa: E402


def cls(table: str) -> str:
    word = table.split("_")
    w = word[-1]
    special = {"series_resources": "SeriesResource", "session_series": "SessionSeries", "series_groups": "SeriesGroup", "planning_campaigns": "PlanningCampaign"}
    if table in special:
        return special[table]
    if w.endswith("ies"):
        w = w[:-3] + "y"
    elif w.endswith("s") and w not in ("settings", "access", "equipment", "process"):
        w = w[:-1]
    return "".join(x.capitalize() for x in word[:-1] + [w])


def field(c: dict, junction: bool, tables: dict) -> tuple[str, str]:
    name, t = c["name"], c["type"]
    kw = []
    if c["null"]:
        kw += ["null=True", "blank=True"]
    d = c["default"]
    if d == "now":
        kw.append("default=timezone.now")
    elif d in ("true", "false"):
        kw.append(f"default={d.capitalize()}")
    elif d == "{}":
        kw.append("default=dict")
    elif d == "[]":
        kw.append("default=list")
    elif d is not None:
        kw.append(f"default={d}" if re.fullmatch(r"-?\d+", d) else f"default={d!r}")
    if c["fk"]:
        ref, col = c["fk"]
        fname = re.sub(r"_(id|code)$", "", name)
        kind = "OneToOneField" if c["pk"] else "ForeignKey"
        pk = ["primary_key=True"] if c["pk"] else []
        to = [f'to_field="{col}"'] if col != "id" and not next(x for x in tables[ref]["cols"] if x["name"] == col)["pk"] else []
        return fname, f'models.{kind}("{cls(ref)}", models.DO_NOTHING, {", ".join([*pk, *to, f"db_column={name!r}", "related_name=" + repr("+"), *kw])})'
    if c.get("referenced"):
        kw.append("unique=True")
    if c["pk"]:
        kw.insert(0, "primary_key=True")
        if name == "id":
            kw.append("default=uuid.uuid4")
    if c["enum"]:
        kw.append("choices=[" + ", ".join(f"({e!r}, {e!r})" for e in c["enum"]) + "]")
    if c["check"]:
        m = re.fullmatch(r"(>=?)\s*(\d+)", c["check"])
        b = re.fullmatch(r"between (-?\d+) and (-?\d+)", c["check"])
        if m:
            kw.append(f"validators=[MinValueValidator({int(m[2]) + (m[1] == '>')})]")
        elif b:
            kw.append(f"validators=[MinValueValidator({b[1]}), MaxValueValidator({b[2]})]")
    v = re.fullmatch(r"(var)?char\((\d+)\)", t)
    n = re.fullmatch(r"numeric\((\d+),(\d+)\)", t)
    if v:
        base = "CharField"
        kw.insert(0, f"max_length={v[2]}")
    elif n:
        base = "DecimalField"
        kw.insert(0, f"max_digits={n[1]}, decimal_places={n[2]}")
    else:
        base = {"uuid": "UUIDField", "text": "TextField", "boolean": "BooleanField", "integer": "IntegerField", "smallint": "SmallIntegerField", "timestamptz": "DateTimeField",
                "date": "DateField", "time": "TimeField", "jsonb": "JSONField", "numeric": "FloatField", "tstzrange": "DateTimeRangeField"}[t]
    prefix = "" if base == "DateTimeRangeField" else "models."
    return name, f"{prefix}{base}({', '.join(kw)})"


def generate(db: str, tables: list[dict]) -> str:
    byname = {t["name"]: t for t in tables}
    for t in tables:  # cible d'une FK autre que la clé primaire : Django exige unique=True
        for c in t["cols"]:
            if c["fk"]:
                target = next(x for x in byname[c["fk"][0]]["cols"] if x["name"] == c["fk"][1])
                target["referenced"] = not target["pk"]
    out = [f'"""Modèles de la base {db}. Fichier généré par tools/gen_models.py : ne pas modifier à la main."""', "import uuid", ""]
    out += ["from django.contrib.postgres.fields import DateTimeRangeField"] if any(c["type"] == "tstzrange" for t in tables for c in t["cols"]) else []
    out += ["from django.core.validators import MaxValueValidator, MinValueValidator"] if db == "tenant" else ["from django.core.validators import MinValueValidator"]
    out += ["from django.db import models", "from django.utils import timezone", ""]
    for t in tables:
        out += ["", f"class {cls(t['name'])}(models.Model):", f'    """{t["purpose"]}"""']
        if t["junction"]:
            cols = re.match(r"PRIMARY KEY \((.*)\)", next(s for s, _ in t["checks"] if s.startswith("PRIMARY")))[1].split(", ")
            att = []
            for k in cols:
                c = next(x for x in t["cols"] if x["name"] == k)
                att.append(re.sub(r"_(id|code)$", "", k) + "_id" if c["fk"] else k)
            out.append(f"    pk = models.CompositePrimaryKey({', '.join(map(repr, att))})")
        for c in t["cols"]:
            n, f = field(c, t["junction"], byname)
            out.append(f"    {n} = {f}")
        if not t["junction"]:
            out += ["    created_at = models.DateTimeField(auto_now_add=True)", "    updated_at = models.DateTimeField(auto_now=True)"]
        out += ["", "    class Meta:", "        managed = False", f'        db_table = "{t["name"]}"', ""]
    return "\n".join(out).rstrip() + "\n"


def main() -> None:
    for db, tables in load().items():
        path = os.path.join(ROOT, "backend", "control" if db == "control" else "tenant", "models.py")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "w", encoding="utf-8", newline="\n").write(generate(db, tables))
        print(path, len(tables))


if __name__ == "__main__":
    main()

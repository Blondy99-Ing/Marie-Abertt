"""Ligne de commande : diagnose, solve, bench, seed, pipeline."""
from __future__ import annotations

import argparse
import json
import resource
import sys
import time
from dataclasses import asdict

from . import datasets
from .diagnose import diagnose
from .model import Instance, Proposal, from_json, hhmm, load
from .solver import PROFILES, proposals, solve
from .verify import verify

DAYS = ["", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]


def get(name: str) -> Instance:
    if name == "demo":
        return from_json(datasets.demo())
    if name == "demo-brute":
        return from_json(datasets.demo(resolved=False))
    if name.startswith("synth:"):
        a = [int(x) for x in name.split(":")[1:]]
        return from_json(datasets.synthetic(a[0], sites=a[1] if len(a) > 1 else 1))
    return load(name)


def show_diag(inst: Instance) -> int:
    ds = diagnose(inst)
    for d in ds:
        print(f"  [{'bloquant' if d.severity == 'error' else 'tension'}] {d.message}")
    print(f"  {sum(d.severity == 'error' for d in ds)} point(s) bloquant(s), {sum(d.severity == 'warning' for d in ds)} tension(s)")
    return sum(d.severity == "error" for d in ds)


def show(inst: Instance, p: Proposal, group: str | None) -> None:
    errs = verify(inst, p)
    n = len(p.sessions)
    print(f"\n{p.profile} : {p.status}, {n} séances par cycle, {p.seconds} s, score {p.objective:.0f}, {p.soft}")
    print(f"  contrôle indépendant : {'aucune violation' if not errs else str(len(errs)) + ' VIOLATION(S)'}")
    for x in errs[:10]:
        print("   !", x)
    for k, m in p.unplaced.items():
        print(f"  non placé : {inst.demands[k].label}, {m} min par cycle. {' ; '.join(p.reasons.get(k, []))}")
    if group:
        print(f"  Semaine type de {group} :")
        for x in p.sessions:
            d = inst.demands[x.demand]
            if group in d.groups:
                print(f"   {DAYS[x.day]} {hhmm(x.start)}-{hhmm(x.start + x.duration)} {'' if x.parity == 'AB' else '(' + x.parity + ') '}{d.label}, {', '.join(inst.teachers[t].name for t in d.teachers)}, {x.room}")


def main(argv: list[str] | None = None) -> int:
    a = argparse.ArgumentParser(prog="eduplan-solver")
    sub = a.add_subparsers(dest="cmd", required=True)
    for n in ("diagnose", "solve"):
        q = sub.add_parser(n)
        q.add_argument("instance", help="demo, demo-brute, synth:<groupes>[:<sites>] ou fichier JSON")
        if n == "solve":
            q.add_argument("--time", type=float, default=60)
            q.add_argument("--workers", type=int, default=4)
            q.add_argument("--profile", choices=[*PROFILES, "all"], default="equilibre")
            q.add_argument("--group")
            q.add_argument("--json")
            q.add_argument("--log", action="store_true")
    q = sub.add_parser("bench")
    q.add_argument("--time", type=float, default=120)
    q.add_argument("--workers", type=int, default=4)
    q.add_argument("--cases", nargs="+", default=["demo", "synth:8", "synth:20", "synth:40"])
    q = sub.add_parser("pipeline", help="jeu démo -> base -> calcul -> versions -> approbation -> publication")
    q.add_argument("--dsn", default=None)
    q.add_argument("--time", type=float, default=30)
    q.add_argument("--workers", type=int, default=4)
    o = a.parse_args(argv)

    if o.cmd == "diagnose":
        inst = get(o.instance)
        print(inst.name)
        return 1 if show_diag(inst) else 0
    if o.cmd == "solve":
        inst = get(o.instance)
        print(inst.name)
        show_diag(inst)
        res = proposals(inst, o.time, o.workers) if o.profile == "all" else [r for r in [solve(inst, o.profile, o.time, o.workers, log=o.log)] if r]
        if not res:
            print("Aucune solution : les séances verrouillées se contredisent.")
            return 2
        for p in res:
            show(inst, p, o.group)
        if o.json:
            json.dump([asdict(p) for p in res], open(o.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        return 1 if any(verify(inst, p) for p in res) else 0
    if o.cmd == "bench":
        print("cas | groupes | enseignants | salles | besoins | séances/cycle | statut | non placé (min/cycle) | volume maximal prouvé | volume placé en (s) | durée (s) | mémoire max (Mo) | violations")
        for c in o.cases:
            inst = get(c)
            t = time.perf_counter()
            p = solve(inst, "equilibre", o.time, o.workers)
            mem = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
            if p is None:
                print(c, "| infaisable")
                continue
            print(f"{c} | {len(inst.groups)} | {len(inst.teachers)} | {len(inst.rooms)} | {len(inst.demands)} | {len(p.sessions)} | {p.status} | {sum(p.unplaced.values())} | {'oui' if p.placed_optimal else 'non'} | {p.placed_seconds:.0f} | {time.perf_counter() - t:.0f} | {mem:.0f} | {len(verify(inst, p))}", flush=True)
        return 0
    from .pipeline import run
    return run(o.dsn, o.time, o.workers)


if __name__ == "__main__":
    sys.exit(main())

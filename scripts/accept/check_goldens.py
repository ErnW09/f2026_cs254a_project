#!/usr/bin/env python3
"""Check the goldens in golden/ against the project's preserved reference
runs (results/runs/<set>/<label>.txt).

Usage: scripts/accept/check_goldens.py [--runs RESULTS_RUNS]
  --runs  default: results/runs of this project

For each acceptance case, every reference run listed below is compared with
the golden: the LAUNCH, DATALINK, MEMHOME and PERF lines and the PASSED!
marker, exactly. The first reference of each case is the primary one (made
on the same simulator, Vortex 5c0e100, where one exists); the others are
older runs of the same configuration, kept to show where older output
differs. Prints one row per (case, reference) and exits 1 if any primary
reference disagrees.
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True   # no __pycache__ next to the harness
import accept_lines as al  # noqa: E402

D = ("d0", "d1", "d2")
STOCK = dict(d0="stock", d1="mode1", d2="mode2")
REFS = {
    "01_sgemm_n16_c2": ["tiefix/cl_hub_sgemm_c2", "verify2/hub_sgemm_c2", "probes/base_sgemm_c2"],
    "02_chain_c2": ["tiefix/cl_hub_chain_c2", "sgemm_chain/c2_stock", "numa/gate_chain_c2"],
    "03_chain_c2_link": ["tiefix/cl_hub_chain_c2_link", "sgemm_chain/c2_stock_link",
                         "numa/gate_chain_c2_link"],
}
for d in D:
    REFS[f"04_c2x4_n32_hub_link_{d}"] = [f"chiplet_memory/c2x4_n32_hub_{d}",
                                         f"sgemm_chain/c2x4_{STOCK[d]}_link"]
    REFS[f"05_c4x4_n64_hub_link_{d}"] = [f"chiplet_memory/c4x4_n64_hub_{d}",
                                         f"sgemm_chain/c4x4_{STOCK[d]}_link"]
    REFS[f"06_c4x8_n64_hub_link_{d}"] = [f"chiplet_memory/c4x8_n64_hub_{d}",
                                         f"tiefix/cl_hub_c4x8_link_{d}",
                                         f"sgemm_chain/c4x8_{STOCK[d]}_link"]
    REFS[f"07_c4x4_n64_hub_nolink_{d}"] = [
        f"verify/hub_c4x4_nolink_{d}",
        "sgemm_chain/scale_4x4" if d == "d0" else f"sgemm_chain/c4x4_{STOCK[d]}"]
    for p in ("il", "ft"):
        REFS[f"08_c4x4_n64_pc_{p}_link_{d}"] = [f"chiplet_memory/c4x4_n64_pc_{p}_{d}"]
REFS["07_c4x4_n64_hub_nolink_d1"].insert(1, "cold_start_warm/hub_nl_d1")


def main():
    ap = argparse.ArgumentParser()
    proj = os.path.dirname(os.path.dirname(HERE))   # scripts/accept -> project
    ap.add_argument("--runs", default=os.path.join(proj, "results", "runs"))
    a = ap.parse_args()
    bad = 0
    for case, refs in REFS.items():
        gpath = os.path.join(HERE, "golden", case + ".lines")
        if not os.path.exists(gpath):
            print(f"MISSING golden {case}")
            bad += 1
            continue
        g = [l.rstrip("\n") for l in open(gpath, encoding="utf-8")]
        for i, ref in enumerate(refs):
            rp = os.path.join(a.runs, ref + ".txt")
            if not os.path.exists(rp):
                print(f"{'MISSING':8} {case:28} {ref}")
                bad += i == 0
                continue
            r = al.extract(rp)
            if r == g:
                verdict, why = "SAME", ""
            else:
                verdict = "DIFFER"
                sg, sr = al.summary(g), al.summary(r)
                diff = next((k for k, (x, y) in enumerate(zip(g, r)) if x != y), None)
                why = (f"{len(r)} vs {len(g)} lines" if len(r) != len(g) else "")
                if diff is not None:
                    why += f"; first difference line {diff + 1}: golden '{g[diff]}' ref '{r[diff]}'"
                why += f"; walls ref {sr['walls']} golden {sg['walls']}"
                bad += i == 0
            print(f"{verdict:8} {case:28} {'primary ' if i == 0 else 'older   '}{ref}"
                  + (f"  ({why.lstrip('; ')})" if why else ""))
    print("all primary references agree" if not bad else f"{bad} primary reference(s) disagree")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

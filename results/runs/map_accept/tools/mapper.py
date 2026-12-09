#!/usr/bin/env python3
"""Write CTA dispatch tables for SimX (VX_CFG_CHIPLET_DISPATCH=4, and mode 3
with VX_CFG_REBALANCE_BASE=2). The simulator reads the file named by
VORTEX_DISPATCH_TABLE; the format is documented in
vortex sim/simx/kmu/dispatch_table.h:

    # comment
    launch <i>              optional: the section for launch i onwards
    grid <x> <y> <z>        optional: the CTA grid the section is for
    <group> <chiplet> <core|->   one entry per CTA group, in issue order

CTA groups are numbered in the KMU's walk order: x fastest, one group per
cluster_dim cluster (sgemm_chain has single-CTA groups). Each chiplet issues
its own entries in file order; entries are written grouped by chiplet, each
chiplet's in ascending group order (walk order), unless stated.

Usage:
  mapper.py --grid X Y Z -C CHIPLETS -K CORES [--cluster X Y Z] POLICY [-o FILE]

Policies (counts are CTA groups per chiplet):
  contiguous               mode 1's split: chiplet k gets [kG/C, (k+1)G/C)
  interleaved              mode 2's split: group g goes to chiplet g % C
  counts N0,N1,...         explicit counts; --layout contiguous|interleaved
  weights W0,W1,...        counts proportional to the weights (largest
                           remainder), then as `counts`
  profile T0,T1,...        counts chosen from each chiplet's time per CTA
                           (see choose_counts), then as `counts`
  pinned                   correctness only: --layout split over chiplets, then
                           each chiplet's groups in K consecutive blocks, block
                           j pinned to core j; --pin-every N leaves all but
                           every Nth entry as '-' (mixed pinned / any)

Layouts for a given count vector:
  contiguous   bands in chiplet order: chiplet 0 the first N0 groups, ...
  interleaved  weighted round-robin: walk the groups in order and give each to
               the chiplet furthest behind its quota (largest N_k*(g+1)/G -
               assigned_k, lowest id on a tie). Equal counts give exactly g % C.

--counts and --weights accept several vectors separated by ';' to write one
`launch <i>` section per vector (the last one then covers later launches).
"""
import argparse
import math
import sys


def contiguous_begin(k, G, C):
    return (k * G) // C


def counts_from_weights(weights, G):
    total = sum(weights)
    raw = [w * G / total for w in weights]
    n = [int(math.floor(x)) for x in raw]
    rest = G - sum(n)
    order = sorted(range(len(raw)), key=lambda k: (-(raw[k] - n[k]), k))
    for k in order[:rest]:
        n[k] += 1
    return n


def choose_counts(times, G, K, tol=0.01):
    """Integer counts that minimise the predicted makespan.

    Model: chiplet k runs its n_k CTA groups on its K cores in ceil(n_k / K)
    waves, each taking t_k (its measured time per CTA), so it finishes at
    ceil(n_k / K) * t_k, and the launch at the maximum over chiplets. t_k is
    taken as independent of n_k and of which groups the chiplet gets.

    Times measured a few cycles apart would otherwise decide alone which
    chiplet runs an extra wave, so chiplets whose times are within tol (1% by
    default) of the fastest of their group are first given their group's mean
    time. The smallest makespan T is then a value w * t_k; at T chiplet k can
    take up to cap_k = floor(T / t_k) * K groups. Take the smallest T whose
    capacities cover G. Among the count vectors that fit, take the one closest
    to proportional to speed: counts proportional to 1 / t_k (largest
    remainder), then any count above its capacity moved, one group at a time,
    to the chiplet with the most room left (fastest, then lowest id, on a tie).
    """
    C = len(times)
    order = sorted(range(C), key=lambda k: times[k])
    groups, cur = [], [order[0]]
    for k in order[1:]:
        if times[k] <= times[cur[0]] * (1 + tol):
            cur.append(k)
        else:
            groups.append(cur)
            cur = [k]
    groups.append(cur)
    times = list(times)
    for grp in groups:
        mean = sum(times[k] for k in grp) / len(grp)
        for k in grp:
            times[k] = mean
    cands = sorted({w * t for t in times for w in range(1, G + 1)})
    for T in cands:
        cap = [int(math.floor(T / t + 1e-9)) * K for t in times]
        if sum(cap) >= G:
            n = counts_from_weights([1.0 / t for t in times], G)
            while True:
                over = [k for k in range(C) if n[k] > cap[k]]
                if not over:
                    return n, T
                n[over[0]] -= 1
                j = max((k for k in range(C) if n[k] < cap[k]),
                        key=lambda k: (cap[k] - n[k], -times[k], -k))
                n[j] += 1
    raise SystemExit("no feasible counts")


def layout_contiguous(n, G):
    out, g = [], 0
    for k, nk in enumerate(n):
        out += [(gg, k) for gg in range(g, g + nk)]
        g += nk
    assert g == G
    return out


def layout_interleaved(n, G):
    C = len(n)
    got = [0] * C
    out = []
    for g in range(G):
        best = None
        for k in range(C):
            if got[k] >= n[k]:
                continue
            d = n[k] * (g + 1) / G - got[k]
            if best is None or d > best[0] + 1e-12:
                best = (d, k)
        k = best[1]
        got[k] += 1
        out.append((g, k))
    return out


def entries_for(n, G, layout):
    pairs = layout_contiguous(n, G) if layout == "contiguous" else layout_interleaved(n, G)
    return [(g, k, "-") for g, k in pairs]


def pinned_entries(G, C, K, layout, every):
    base = [contiguous_begin(k + 1, G, C) - contiguous_begin(k, G, C) for k in range(C)]
    pairs = layout_contiguous(base, G) if layout == "contiguous" else layout_interleaved(base, G)
    per = [[g for g, k in pairs if k == c] for c in range(C)]
    out = []
    for c in range(C):
        groups = per[c]
        for j, g in enumerate(groups):
            core = (j * K) // len(groups)
            pin = str(core) if (every <= 1 or j % every == 0) else "-"
            out.append((g, c, pin))
    return out


def write(sections, grid, header, f):
    for line in header:
        f.write(f"# {line}\n")
    multi = len(sections) > 1
    for i, (note, entries) in enumerate(sections):
        if multi:
            f.write(f"launch {i}\n")
        if note:
            f.write(f"# {note}\n")
        f.write(f"grid {grid[0]} {grid[1]} {grid[2]}\n")
        # grouped by chiplet, each chiplet in issue order
        for c in sorted({k for _, k, _ in entries}):
            for g, k, core in entries:
                if k == c:
                    f.write(f"{g} {k} {core}\n")


def vec(s, typ):
    return [typ(x) for x in s.split(",")]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--grid", nargs=3, type=int, required=True, metavar=("X", "Y", "Z"))
    ap.add_argument("--cluster", nargs=3, type=int, default=[1, 1, 1], metavar=("X", "Y", "Z"))
    ap.add_argument("-C", type=int, required=True, help="chiplets (clusters)")
    ap.add_argument("-K", type=int, required=True, help="cores per chiplet")
    ap.add_argument("--layout", choices=["contiguous", "interleaved"], default="interleaved")
    ap.add_argument("--pin-every", type=int, default=1)
    ap.add_argument("--tolerance", type=float, default=0.01,
                    help="profile: makespans within this fraction of the best count as equal")
    ap.add_argument("-o", "--out")
    ap.add_argument("policy", choices=["contiguous", "interleaved", "counts", "weights", "profile", "pinned"])
    ap.add_argument("values", nargs="?")
    a = ap.parse_args()
    G = 1
    for d in range(3):
        if a.grid[d] % a.cluster[d]:
            raise SystemExit("grid not a multiple of cluster_dim")
        G *= a.grid[d] // a.cluster[d]
    C, K = a.C, a.K
    header = [f"mapper.py {' '.join(sys.argv[1:])}",
              f"grid {a.grid} cluster {a.cluster}: {G} CTA groups, {C} chiplets x {K} cores"]
    sections = []
    if a.policy == "contiguous":
        n = [contiguous_begin(k + 1, G, C) - contiguous_begin(k, G, C) for k in range(C)]
        sections.append((f"counts {n}", entries_for(n, G, "contiguous")))
    elif a.policy == "interleaved":
        sections.append((None, [(g, g % C, "-") for g in range(G)]))
    elif a.policy in ("counts", "weights"):
        for part in a.values.split(";"):
            n = vec(part, int) if a.policy == "counts" else counts_from_weights(vec(part, float), G)
            if len(n) != C or sum(n) != G or min(n) < 0:
                raise SystemExit(f"counts {n} must be {C} values summing to {G}")
            sections.append((f"counts {n}, layout {a.layout}", entries_for(n, G, a.layout)))
    elif a.policy == "profile":
        t = vec(a.values, float)
        if len(t) != C:
            raise SystemExit(f"need {C} times per CTA")
        n, T = choose_counts(t, G, K, a.tolerance)
        pred = [math.ceil(nk / K) * tk for nk, tk in zip(n, t)]
        header.append(f"profile t={t}, tolerance {a.tolerance}: counts {n}, predicted finish per chiplet "
                      f"{[round(p) for p in pred]}, makespan {round(max(pred))} (best {round(T)})")
        static = [contiguous_begin(k + 1, G, C) - contiguous_begin(k, G, C) for k in range(C)]
        header.append(f"even split {static}: predicted makespan {round(max(math.ceil(s / K) * tk for s, tk in zip(static, t)))}")
        sections.append((f"counts {n}, layout {a.layout}", entries_for(n, G, a.layout)))
    else:
        sections.append((f"pinned, layout {a.layout}, pin every {a.pin_every}",
                         pinned_entries(G, C, K, a.layout, a.pin_every)))
    f = open(a.out, "w") if a.out else sys.stdout
    write(sections, a.grid, header, f)
    if a.out:
        f.close()
        print("\n".join(header[1:]) + f"\nwrote {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()

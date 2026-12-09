#!/usr/bin/env python3
"""Gate for the grouped_gemm workload: does each static split give the
chiplets unequal work? Computed on the host, before any simulation.

Replays the test's routing exactly (the same splitmix64 stream as
vortex tests/regression/grouped_gemm/main.cpp), then for each seed:
  - the tokens per expert and each CTA group's work, in the test's units
    (row tiles: ceil(tokens / rows_per_tile) iterations of the CTA's loop);
  - each chiplet's share of the work under contiguous dispatch (mode 1,
    group g -> floor(g*C/G)) and interleaved dispatch (mode 2, g -> g % C),
    as busiest chiplet / mean;
  - the granularity: the heaviest CTA over the mean work per core;
  - a makespan model (list scheduling): each chiplet hands its CTAs, in its
    issue order, to whichever of its K cores frees first; every CTA costs its
    work plus a fixed overhead. Reported against the lower bound
    max(total / cores, heaviest CTA). "greedy" is one list over every core
    in walk order (an ideal coordinator); "lpt" is the LPT table that
    scripts/map/grouped_table.py writes from the same work ("oracle"); "stale"
    is the LPT table built from the next seed in the list, run on this one;
    "ntile" is grouped_table.py --policy ntile (chiplet = N-tile % C, walk
    order), which needs the kernel's structure but no loads.

Usage:
  python3 -I scripts/grouped_gemm_gate.py [-e E] [-g EX] [-t NT] [-s S]
      [-a TOPK] [-z SHIFT] [--rows R] [--overhead H] [-C 4] [-K 4,8]
      [--seeds 1,2] [--scan N] [--emit-work SEED]

  -e, -g, -t, -s, -a, -z mirror the test's options (experts, experts per
  group, N-tiles per expert, tokens, experts per token, Zipf shift). --scan N
  summarises seeds 1..N instead of printing per-seed tables. --emit-work SEED
  prints the test's GGEMM_TOKENS and GGEMM_WORK lines for that seed and exits.
"""
import argparse
import sys

M64 = (1 << 64) - 1
POP_SCALE = 1 << 20


class SplitMix64:
    def __init__(self, seed):
        self.s = seed & M64

    def next(self):
        self.s = (self.s + 0x9E3779B97F4A7C15) & M64
        z = self.s
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & M64
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & M64
        return z ^ (z >> 31)

    def below(self, n):
        return self.next() % n


def route(E, S, topk, shift, seed):
    """Tokens per expert, as the test draws them.

    Expert popularity by rank r is floor(2^20 / (r + shift)) (Zipf-Mandelbrot
    with exponent 1); a seeded Fisher-Yates shuffle places the ranks on expert
    ids. Each token then draws topk distinct experts by popularity.
    """
    rng = SplitMix64(seed)
    perm = list(range(E))
    for i in range(E - 1, 0, -1):
        j = rng.below(i + 1)
        perm[i], perm[j] = perm[j], perm[i]
    pop = [0] * E
    for r in range(E):
        pop[perm[r]] = POP_SCALE // (r + shift)
    total = sum(pop)
    counts = [0] * E
    for _ in range(S):
        chosen = []
        while len(chosen) < topk:
            u = rng.below(total)
            e, acc = 0, pop[0]
            while u >= acc:
                e += 1
                acc += pop[e]
            if e in chosen:
                continue
            chosen.append(e)
            counts[e] += 1
    return counts


def grid_of(E, EX, NT):
    return (EX, NT, E // EX)


def cta_work(counts, E, EX, NT, rows):
    """Work per CTA group in walk order (x = expert in group, y = N-tile,
    z = group; x fastest)."""
    gx, gy, gz = grid_of(E, EX, NT)
    w = []
    for z in range(gz):
        for y in range(gy):
            for x in range(gx):
                e = z * EX + x
                w.append(-(-counts[e] // rows))
    return w


def contiguous(G, C):
    return [(g * C) // G for g in range(G)]


def interleaved(G, C):
    return [g % C for g in range(G)]


def lpt_table(work, C):
    """Chiplet per group by LPT; each chiplet's groups in issue order
    (heaviest first). Ties: lowest group id first, then least-loaded chiplet
    with the lowest id. Same rule as scripts/map/grouped_table.py."""
    order = sorted(range(len(work)), key=lambda g: (-work[g], g))
    load = [0] * C
    lists = [[] for _ in range(C)]
    for g in order:
        k = min(range(C), key=lambda c: (load[c], c))
        load[k] += work[g]
        lists[k].append(g)
    return lists


def ntile(grid, C):
    gx, gy, gz = grid
    return [(g // gx) % gy % C for g in range(gx * gy * gz)]


def lists_from_owner(owner, C):
    lists = [[] for _ in range(C)]
    for g, k in enumerate(owner):
        lists[k].append(g)
    return lists


def list_schedule(order, work, K, h):
    free = [0.0] * K
    for g in order:
        i = min(range(K), key=lambda j: (free[j], j))
        free[i] += work[g] + h
    return max(free) if order else 0.0


def makespan(lists, work, K, h):
    return max(list_schedule(l, work, K, h) for l in lists)


def shares(lists, work):
    s = [sum(work[g] for g in l) for l in lists]
    return s, max(s) / (sum(s) / len(s))


def parse_list(s, typ=int):
    return [typ(x) for x in s.split(",") if x != ""]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-e", type=int, default=16, help="experts")
    ap.add_argument("-g", type=int, default=4, help="experts per group (grid x)")
    ap.add_argument("-t", type=int, default=16, help="N-tiles per expert (grid y)")
    ap.add_argument("-s", type=int, default=64, help="tokens")
    ap.add_argument("-a", type=int, default=2, help="experts per token (top-k)")
    ap.add_argument("-z", type=int, default=2, help="Zipf shift: popularity of rank r is 1/(r + z)")
    ap.add_argument("--rows", type=int, default=4, help="rows per tile (block y = warps per core)")
    ap.add_argument("--overhead", type=float, default=0.25,
                    help="makespan model: fixed cost per CTA, in row tiles")
    ap.add_argument("-C", type=int, default=4, help="chiplets")
    ap.add_argument("-K", default="4,8", help="cores per chiplet, comma-separated")
    ap.add_argument("--seeds", default="1,2", help="seeds, comma-separated")
    ap.add_argument("--scan", type=int, default=0, help="summarise seeds 1..N")
    ap.add_argument("--emit-work", type=int, metavar="SEED")
    a = ap.parse_args()
    E, EX, NT, C = a.e, a.g, a.t, a.C
    if E < 1 or EX < 1 or NT < 1 or E % EX or a.a < 1 or a.a > E or a.s < 1 or a.z < 1:
        raise SystemExit("need E >= 1, EX dividing E, NT >= 1, 1 <= topk <= E, S >= 1, shift >= 1")
    grid = grid_of(E, EX, NT)
    G = grid[0] * grid[1] * grid[2]

    if a.emit_work is not None:
        counts = route(E, a.s, a.a, a.z, a.emit_work)
        work = cta_work(counts, E, EX, NT, a.rows)
        print("GGEMM_TOKENS: " + ",".join(map(str, counts)))
        print(f"GGEMM_WORK: grid={grid[0]},{grid[1]},{grid[2]} rows_per_tile={a.rows} work=" + ",".join(map(str, work)))
        return

    Ks = parse_list(a.K)
    seeds = list(range(1, a.scan + 1)) if a.scan else parse_list(a.seeds)
    print(f"# grouped_gemm gate: E={E} EX={EX} NT={NT} S={a.s} topk={a.a} shift={a.z} rows/tile={a.rows}; "
          f"grid {grid[0]}x{grid[1]}x{grid[2]} = {G} CTA groups; C={C}")
    works = {s: cta_work(route(E, a.s, a.a, a.z, s), E, EX, NT, a.rows) for s in seeds}
    rows = []
    for i, s in enumerate(seeds):
        counts = route(E, a.s, a.a, a.z, s)
        work = works[s]
        stale_from = seeds[(i + 1) % len(seeds)]
        lc = lists_from_owner(contiguous(G, C), C)
        li = lists_from_owner(interleaved(G, C), C)
        lo = lpt_table(work, C)
        ls = lpt_table(works[stale_from], C)
        ln = lists_from_owner(ntile(grid, C), C)
        sc, ic = shares(lc, work)
        si, ii = shares(li, work)
        so, io = shares(lo, work)
        ss, is_ = shares(ls, work)
        sn, in_ = shares(ln, work)
        W = sum(work)
        r = dict(seed=s, counts=counts, W=W, wmax=max(work), sc=sc, ic=ic, si=si, ii=ii, so=so, io=io,
                 ss=ss, is_=is_, sn=sn, in_=in_, stale_from=stale_from, ms={})
        for K in Ks:
            P = C * K
            lb = max(W / P + a.overhead * G / P, max(work) + a.overhead)
            r["ms"][K] = dict(
                rho=max(work) / (W / P),
                lb=lb,
                contig=makespan(lc, work, K, a.overhead) / lb,
                inter=makespan(li, work, K, a.overhead) / lb,
                greedy=list_schedule(list(range(G)), work, P, a.overhead) / lb,
                lpt=makespan(lo, work, K, a.overhead) / lb,
                stale=makespan(ls, work, K, a.overhead) / lb,
                ntile=makespan(ln, work, K, a.overhead) / lb,
            )
        rows.append(r)

    if a.scan:
        n = len(rows)
        both15 = sum(1 for r in rows if min(r["ic"], r["ii"]) >= 1.15)
        both20 = sum(1 for r in rows if min(r["ic"], r["ii"]) >= 1.20)
        med = lambda xs: sorted(xs)[len(xs) // 2]
        print(f"seeds 1..{n}: both splits >= 1.15 x mean in {both15}, >= 1.20 in {both20}")
        print(f"  median busiest/mean: contiguous {med([r['ic'] for r in rows]):.3f}, "
              f"interleaved {med([r['ii'] for r in rows]):.3f}, LPT {med([r['io'] for r in rows]):.3f}, "
              f"stale LPT {med([r['is_'] for r in rows]):.3f}, N-tile {med([r['in_'] for r in rows]):.3f}")
        for K in Ks:
            print(f"  {C}x{K}: median heaviest CTA / mean per core {med([r['ms'][K]['rho'] for r in rows]):.2f}; "
                  f"median makespan / bound: contiguous {med([r['ms'][K]['contig'] for r in rows]):.3f}, "
                  f"interleaved {med([r['ms'][K]['inter'] for r in rows]):.3f}, "
                  f"greedy {med([r['ms'][K]['greedy'] for r in rows]):.3f}, "
                  f"LPT {med([r['ms'][K]['lpt'] for r in rows]):.3f}, "
                  f"stale {med([r['ms'][K]['stale'] for r in rows]):.3f}, "
                  f"N-tile {med([r['ms'][K]['ntile'] for r in rows]):.3f}")
        return

    for r in rows:
        print(f"\nseed {r['seed']}: tokens per expert {','.join(map(str, r['counts']))}")
        print(f"  work {r['W']} row tiles over {G} CTAs, heaviest CTA {r['wmax']}")
        print("  | Split | Work per chiplet | Busiest / mean |")
        print("  |---|---|---|")
        print(f"  | Contiguous (mode 1) | {'-'.join(map(str, r['sc']))} | {r['ic']:.3f} |")
        print(f"  | Interleaved (mode 2) | {'-'.join(map(str, r['si']))} | {r['ii']:.3f} |")
        print(f"  | LPT table, same seed | {'-'.join(map(str, r['so']))} | {r['io']:.3f} |")
        print(f"  | LPT table from seed {r['stale_from']} | {'-'.join(map(str, r['ss']))} | {r['is_']:.3f} |")
        print(f"  | N-tile % C (no loads) | {'-'.join(map(str, r['sn']))} | {r['in_']:.3f} |")
        for K, m in r["ms"].items():
            print(f"  {C}x{K}: heaviest CTA / mean per core {m['rho']:.2f}; makespan / bound: "
                  f"contiguous {m['contig']:.3f}, interleaved {m['inter']:.3f}, greedy {m['greedy']:.3f}, "
                  f"LPT {m['lpt']:.3f}, stale {m['stale']:.3f}, N-tile {m['ntile']:.3f}")


if __name__ == "__main__":
    main()

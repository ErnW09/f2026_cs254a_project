#!/usr/bin/env python3
"""List the hardware parameters of every run the headline figures use.

Replays make_figures.py's three figures without saving them, records every run
they read (and the claim-2 run file), and groups the runs by their hardware
configuration: every CONFIGS flag except dispatch policy (mode, rebalance base
and pool, dispatch table). For each configuration it compiles
hardware_probe.cpp with the run's CONFIGS against the Vortex headers the runs
were built from, so every value below is the simulator's own, and converts
cycles and bytes per cycle to ns and GB/s at the platform clock.

Usage (in the container, which has matplotlib):
  python3 headline_figures/hardware_params.py [--vortex DIR] [--build DIR] [--commit SHA]
    --vortex  Vortex source tree (default: vortex/ next to this project)
    --build   a configured build of it, for sw/VX_config.h (default: <vortex>/build)
    --commit  the commit to name in the output, when git cannot read --vortex

Writes hardware.md next to this script, and data/hardware_configs.csv (one row
per configuration) and data/hardware_cases.csv (one row per run read, with its
configuration and dispatch policy).
"""
import argparse
import csv
import subprocess
import sys
import tempfile
from collections import OrderedDict, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import make_figures as mf  # noqa: E402

# CONFIGS flags that choose a dispatch policy, not hardware.
POLICY = {"VX_CFG_CHIPLET_DISPATCH", "VX_CFG_REBALANCE_BASE", "VX_CFG_REBALANCE_POOL",
          "VX_CFG_MEM_TIE_SEED"}
# Hardware flags whose effect hardware_probe.cpp prints. Configurations are
# grouped by the probe's values, so a flag outside this list would be merged
# away unseen: it stops the script instead.
PROBED = {"VX_CFG_NUM_CLUSTERS", "VX_CFG_NUM_CORES", "VX_CFG_L2_ENABLE", "VX_CFG_L3_ENABLE",
          "VX_CFG_L2_SIZE", "VX_CFG_CHIPLET_MEMORY", "VX_CFG_MEM_PLACEMENT",
          "VX_CFG_MEM_PAGE_SIZE", "VX_CFG_MEM_REMOTE_HOPS", "VX_CFG_MEM_CODE_LOCAL",
          "VX_CFG_DATA_LINK_LATENCY", "VX_CFG_DATA_LINK_BW", "VX_CFG_DATA_LINK_HEADER",
          "VX_CFG_SLOW_CHIPLET", "VX_CFG_SLOW_CHIPLET_LINK_LATENCY",
          "VX_CFG_SLOW_CHIPLET_LINK_BW", "VX_CFG_KMU_LINK_LATENCY", "VX_CFG_KMU_LAUNCH_CREDITS",
          "VX_CFG_KERNEL_BOUNDARY", "VX_CFG_LOCAL_BARRIER", "VX_CFG_HOST_RTT"}
DISPATCH = {"0": "stock coordinator", "1": "per-chiplet, contiguous",
            "2": "per-chiplet, interleaved", "3": "coordinator with stealing",
            "4": "per-chiplet, compiled table"}
# Bytes a DRAM channel moves per transfer (dram_sim.cpp: 128-bit HBM channels,
# 32-bit GDDR6 channels).
CHANNEL_BYTES = {"HBM2": 16, "HBM3": 16, "GDDR6": 4}
BARRIER = {0: "through the hub", 1: "direct chiplet links", 2: "host round trip"}


def replay():
    """(figure, set, label) of every run the three figures read, in order."""
    reads, cur = [], {"fig": None}
    cycles, claim2 = mf.cycles, mf.claim2_shares

    def rec_cycles(set_name, label):
        reads.append((cur["fig"], set_name, label))
        return cycles(set_name, label)

    def rec_claim2(path):
        p = Path(path)
        reads.append((cur["fig"], p.parent.name, p.stem))
        return claim2(path)

    mf.cycles, mf.claim2_shares = rec_cycles, rec_claim2
    mf.save = lambda fig, name: mf.plt.close(fig)
    mf.write_csv = lambda *a, **k: None
    for fig, fn in (("1", mf.figure_1), ("2", mf.figure_2), ("3", mf.figure_3)):
        cur["fig"] = fig
        fn()
    return list(OrderedDict.fromkeys(reads))


def flags(configs):
    """CONFIGS as {name: value}, the last of a repeated flag winning."""
    out = {}
    for tok in configs.split():
        if tok.startswith("-D"):
            name, _, value = tok[2:].partition("=")
            out[name] = value
    return out


def probe(defines, vortex, build, workdir):
    exe = workdir / "probe"
    cmd = (["g++", "-std=c++17", f"-I{build / 'sw'}", f"-I{vortex / 'sim' / 'simx'}",
            f"-I{vortex / 'sw' / 'common'}", "-DVX_CFG_XLEN=32", "-DVX_CFG_XLEN_32"]
           + [f"-D{k}" + (f"={v}" if v != "" else "") for k, v in defines]
           + ["-o", str(exe), str(HERE / "hardware_probe.cpp")])
    subprocess.run(cmd, check=True, capture_output=True, text=True)
    out = subprocess.run([str(exe)], check=True, capture_output=True, text=True).stdout
    vals = dict(line.split("=", 1) for line in out.splitlines())
    return {k: (v if k == "dram_type" else int(v)) for k, v in vals.items()}


def derive(p):
    """Values in ns and GB/s, at the platform clock."""
    mhz = p["clock_mhz"]
    ns = lambda cycles: cycles * 1000.0 / mhz  # noqa: E731
    gbs = lambda bytes_per_cycle: bytes_per_cycle * mhz / 1000.0  # noqa: E731
    d = dict(p)
    d["total_cores"] = p["clusters"] * p["cores_per_cluster"]
    d["lanes"] = d["total_cores"] * p["threads"]
    d["ns_per_cycle"] = ns(1)
    width = CHANNEL_BYTES.get(p["dram_type"])
    d["dram_channel_gbs"] = width * p["dram_data_rate"] / 1000.0 if width else None
    d["dram_total_channels"] = p["l3_partitions"] * p["dram_channels"]
    d["dram_total_gbs"] = (d["dram_channel_gbs"] * d["dram_total_channels"]
                           if width else None)
    d["l2_ports_total"] = p["clusters"] * p["l2_mem_ports"]
    d["port_ondie_gbs"] = gbs(p["block_bytes"])          # one block per port per cycle
    linked = p["link_latency"] != 0 or p["link_bw"] != 0
    d["link_built"] = int(linked)
    d["link_latency_ns"] = ns(p["link_latency"]) if linked else None
    d["link_chiplet_gbs"] = gbs(p["link_bw"]) if p["link_bw"] else None
    d["link_lane_gbs"] = gbs(p["link_bw"] / p["l2_mem_ports"]) if p["link_bw"] else None
    d["slow_latency_ns"] = ns(p["slow_link_latency"]) if p["slow_chiplet"] >= 0 else None
    d["slow_chiplet_gbs"] = gbs(p["slow_link_bw"]) if p["slow_link_bw"] else None
    d["kmu_latency_ns"] = ns(p["kmu_link_latency"])
    d["host_rtt_us"] = p["host_rtt"] / mhz
    return d


def fmt_bytes(n):
    return f"{n // (1 << 20)} MB" if n >= (1 << 20) and n % (1 << 20) == 0 else f"{n // 1024} KB"


def fmt_ns(x):
    return f"{x:g} ns" if x < 1000 else f"{x / 1000:g} µs"


def fmt_gbs(x):
    return f"{x:g} GB/s"


def memory_name(d):
    if d["clusters"] == 1:
        return "monolithic (one die)"
    if not d["chiplet_memory"]:
        return "hub memory"
    return "per-chiplet, " + ("first touch" if d["mem_placement"] else "pages interleaved")


def link_text(d, slow=False):
    if slow:
        if d["slow_chiplet"] < 0:
            return "none"
        bw = fmt_gbs(d["slow_chiplet_gbs"]) if d["slow_chiplet_gbs"] else "unlimited"
        return (f"chiplet {d['slow_chiplet']}: {d['slow_link_latency']} cycles "
                f"({fmt_ns(d['slow_latency_ns'])}), {bw}")
    if not d["link_built"]:
        return "off (on-die wiring)"
    bw = fmt_gbs(d["link_chiplet_gbs"]) if d["link_chiplet_gbs"] else "unlimited"
    return f"{d['link_latency']} cycles ({fmt_ns(d['link_latency_ns'])}), {bw} per chiplet"


def path_text(d):
    """The L2-to-memory path of one chiplet."""
    n = d["l2_mem_ports"]
    ondie = f"{n} ports × {fmt_gbs(d['port_ondie_gbs'])} on-die"
    if d["clusters"] == 1 or not d["link_built"]:
        return ondie
    lane = fmt_gbs(d["link_lane_gbs"]) if d["link_lane_gbs"] else "unlimited"
    over = f"{n} lanes × {lane} over the link"
    if d["chiplet_memory"]:
        hops = d["mem_remote_hops"]
        return f"local pages: {ondie}; others: {over}, {hops} crossings each way"
    return over


def boundary_text(d):
    if not d["kernel_boundary"]:
        return "not modelled"
    b = BARRIER.get(d["local_barrier"], str(d["local_barrier"]))
    if d["local_barrier"] == 2:
        b += f" ({d['host_rtt']} cycles, {d['host_rtt_us']:g} µs)"
    return f"modelled; local-view barrier {b}"


# A build: the cores and memory hierarchy, whatever the links.
BUILD_KEYS = ("clusters", "cores_per_cluster", "chiplet_memory", "mem_placement")
BUILD_SHOWN = [
    ("Chiplets × cores", lambda d: f"{d['clusters']} × {d['cores_per_cluster']}"),
    ("Cores (lanes)", lambda d: f"{d['total_cores']} ({d['lanes']})"),
    ("Memory", memory_name),
    ("L2 per chiplet", lambda d: f"{fmt_bytes(d['l2_bytes'])}, {d['l2_banks']} banks, "
                                 f"{d['l2_latency']}-cycle"),
    ("L2 memory ports", lambda d: str(d["l2_ports_total"]) if d["clusters"] == 1
                                  else f"{d['l2_ports_total']} ({d['l2_mem_ports']} per chiplet)"),
    ("L3", lambda d: (f"{d['l3_partitions']} × " if d["l3_partitions"] > 1 else "")
                     + f"{fmt_bytes(d['l3_partition_bytes'])}, {d['l3_banks']} banks"
                     + (" each" if d["l3_partitions"] > 1 else "")
                     + f", {d['l3_latency']}-cycle"),
    ("DRAM", lambda d: f"{d['dram_total_channels']} channels, "
                       f"{fmt_gbs(d['dram_total_gbs'])}" if d["dram_total_gbs"] else "?"),
]
# A configuration: a build plus its link and system settings.
CONFIG_SHOWN = [
    ("Data link", link_text),
    ("L2 to memory, per chiplet", path_text),
    ("Slow chiplet", lambda d: link_text(d, slow=True)),
    ("Control link", lambda d: f"{d['kmu_link_latency']} cycle"
                               f"{'s' if d['kmu_link_latency'] != 1 else ''} "
                               f"({fmt_ns(d['kmu_latency_ns'])})"),
    ("Kernel boundary", boundary_text),
]
COMMON = [
    ("Clock", lambda d: f"{d['clock_mhz']} MHz ({fmt_ns(d['ns_per_cycle'])} per cycle); "
                        f"1 B/cycle = {d['clock_mhz'] / 1000:g} GB/s"),
    ("Core", lambda d: f"{d['warps']} warps × {d['threads']} threads (lanes), "
                       f"issue width {d['issue_width']}"),
    ("L1 per core", lambda d: f"{fmt_bytes(d['dcache_bytes'])} data ({d['dcache_ways']}-way, "
                              f"{d['dcache_banks']} banks), {fmt_bytes(d['icache_bytes'])} "
                              f"instruction; {d['l1_mem_ports']} ports to the L2"),
    ("Memory block", lambda d: f"{d['block_bytes']} B, the unit of every L2, L3 and link "
                               f"transfer; L2 lines {d['l2_line_bytes']} B and L3 lines "
                               f"{d['l3_line_bytes']} B, in {d['block_bytes']} B sectors"),
    ("Total L2", lambda d: fmt_bytes(d["l2_bytes"] * d["clusters"])),
    ("L2", lambda d: f"{d['l2_ways']}-way, "
                     f"{'write-back' if d['l2_writeback'] else 'write-through'}, "
                     f"{d['l2_mshr']} miss buffers per bank, {d['l2_mem_ports']} memory ports"),
    ("Total L3", lambda d: fmt_bytes(d["l3_total_bytes"])),
    ("L3", lambda d: f"{d['l3_ways']}-way, "
                     f"{'write-back' if d['l3_writeback'] else 'write-through'}, "
                     f"{d['l3_mshr']} miss buffers per bank, "
                     f"{d['l3_mem_ports']} ports to its DRAM"),
    ("DRAM per memory", lambda d: f"{d['dram_type']} at {d['dram_data_rate']} MT/s, "
                                  f"{d['dram_channels']} channels × "
                                  f"{fmt_gbs(d['dram_channel_gbs'])}; "
                                  f"{d['dram_added_latency']} cycles added latency"),
    ("Link messages", lambda d: f"{d['link_header_bytes']} B header; a read is "
                                f"{d['link_header_bytes']} B out and "
                                f"{d['link_header_bytes'] + d['block_bytes']} B back, a write "
                                f"{d['link_header_bytes'] + d['block_bytes']} B "
                                "whatever it carries"),
    ("Pages", lambda d: f"{fmt_bytes(d['mem_page_bytes'])}; per-chiplet memory reaches another "
                        f"chiplet's page in {d['mem_remote_hops']} link crossings each way; "
                        f"code is fetched locally: {'yes' if d['mem_code_local'] else 'no'}"),
    ("Launch buffer", lambda d: f"{d['kmu_launch_credits']} launches per core"),
]


def vortex_commit(vortex):
    """The short commit of the Vortex tree, read from its HEAD when git cannot
    run there (a worktree made on the host, read in the container)."""
    r = subprocess.run(["git", "-C", str(vortex), "rev-parse", "--short", "HEAD"],
                       capture_output=True, text=True)
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip()
    git = vortex / ".git"
    try:
        gitdir = (vortex / git.read_text().split("gitdir:", 1)[1].strip()
                  if git.is_file() else git)
        head = (gitdir / "HEAD").read_text().strip()
        if head.startswith("ref: "):
            head = (gitdir / head[5:]).read_text().strip()
        return head[:7]
    except (OSError, IndexError):
        return "unknown"


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--vortex", type=Path, default=ROOT / "vortex")
    ap.add_argument("--build", type=Path)
    ap.add_argument("--commit")
    a = ap.parse_args()
    build = a.build or a.vortex / "build"
    commit = a.commit or vortex_commit(a.vortex)

    reads = replay()
    by_flags, run_flags, policy = OrderedDict(), {}, {}
    for fig, s, label in reads:
        row = mf.RUNS[(s, label)]
        f = flags(row["configs"])
        unknown = set(f) - POLICY - PROBED
        if unknown:
            sys.exit(f"{s}/{label}: CONFIGS flag(s) {sorted(unknown)} are neither policy nor "
                     "printed by hardware_probe.cpp; add them to one of the two")
        hw = tuple(sorted((k, v) for k, v in f.items() if k not in POLICY))
        by_flags.setdefault(hw, None)
        run_flags[(fig, s, label)] = hw
        pol = DISPATCH.get(f.get("VX_CFG_CHIPLET_DISPATCH", "0"), "?")
        if f.get("VX_CFG_CHIPLET_DISPATCH") == "3":
            pol += (f" (base {f.get('VX_CFG_REBALANCE_BASE', '?')}, "
                    f"pool {f.get('VX_CFG_REBALANCE_POOL', '?')}%)")
        if row["dispatch_table"]:
            pol += f", table {row['dispatch_table']}"
        policy[(s, label)] = pol

    # Probe each distinct flag set, then group by what the simulator derives:
    # a flag given at its default value is the same hardware as no flag.
    with tempfile.TemporaryDirectory() as tmp:
        probed = {hw: derive(probe(hw, a.vortex, build, Path(tmp))) for hw in by_flags}
    value_key = lambda d: tuple(sorted(d.items()))  # noqa: E731
    configs, derived, run_cfg = OrderedDict(), {}, {}
    for run, hw in run_flags.items():
        k = value_key(probed[hw])
        derived[k] = probed[hw]
        configs.setdefault(k, []).append(run)
        run_cfg[run] = k

    # Ids in figure order, then by size, memory and link.
    def order(k):
        d = derived[k]
        first_fig = min(fig for fig, _, _ in configs[k])
        return (first_fig, d["clusters"] > 1, d["total_cores"], d["clusters"],
                d["chiplet_memory"], d["mem_placement"], -d["link_built"], d["link_latency"],
                d["link_bw"], d["slow_chiplet"], d["slow_link_latency"], -d["slow_link_bw"],
                d["kmu_link_latency"], d["kernel_boundary"], d["local_barrier"])
    ordered = sorted(configs, key=order)
    ids = {k: f"H{i + 1:02d}" for i, k in enumerate(ordered)}
    build_of = lambda d: tuple(d[x] for x in BUILD_KEYS)  # noqa: E731
    builds = list(OrderedDict.fromkeys(build_of(derived[k]) for k in ordered))
    bids = {b: f"B{i + 1:02d}" for i, b in enumerate(builds)}
    build_d = {build_of(derived[k]): derived[k] for k in reversed(ordered)}
    runs_of = lambda k: len({(s, l) for _, s, l in configs[k]})  # noqa: E731
    figs_of = lambda k: sorted({fig for fig, _, _ in configs[k]})  # noqa: E731

    data = HERE / "data"
    keys = list(derived[ordered[0]].keys())
    with open(data / "hardware_configs.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["config", "build", "figures", "runs"] + keys)
        for k in ordered:
            w.writerow([ids[k], bids[build_of(derived[k])], " ".join(figs_of(k)), runs_of(k)]
                       + [derived[k][x] for x in keys])
    with open(data / "hardware_cases.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["figure", "set", "label", "config", "build", "dispatch"])
        for run in reads:
            k = run_cfg[run]
            w.writerow(list(run) + [ids[k], bids[build_of(derived[k])],
                                    policy[(run[1], run[2])]])

    ds = [derived[k] for k in ordered]
    varies = lambda fn: len({fn(d) for d in ds}) > 1  # noqa: E731
    fixed = [(n, fn(ds[0])) for n, fn in COMMON + BUILD_SHOWN + CONFIG_SHOWN if not varies(fn)]
    build_cols = [(n, fn) for n, fn in COMMON + BUILD_SHOWN if varies(fn)]
    config_cols = [(n, fn) for n, fn in CONFIG_SHOWN if varies(fn)]
    n_runs = len({(s, l) for _, s, l in reads})

    lines = [
        "# Hardware parameters of the headline figures",
        "",
        f"Generated by `headline_figures/hardware_params.py` from the Vortex headers at "
        f"`{commit}`, the build the figures' runs used; do not edit by hand. It replays the three "
        f"figures, takes the {n_runs} runs they read, and compiles each run's `CONFIGS` (all but "
        "the dispatch policy) against those headers, so every value is the simulator's own. Runs "
        f"with the same values form one of {len(ordered)} configurations, on {len(builds)} "
        "builds. Times are at the platform clock, and GB/s is bytes per cycle times the clock. "
        "The figures are a scaled design point (`docs/engineering_decisions.md` D8): compare "
        "the values as ratios, not with a real chip.",
        "",
        "Every run, with its configuration and dispatch policy, is in `data/hardware_cases.csv`; "
        "every value of every configuration is in `data/hardware_configs.csv`. To regenerate, "
        "in the container:",
        "",
        "```bash",
        "python3 headline_figures/hardware_params.py --vortex <Vortex tree> --build <its build dir>",
        "```",
        "",
        "## The same in every configuration",
        "",
        "| Parameter | Value |",
        "|---|---|",
    ]
    lines += [f"| {n} | {v} |" for n, v in fixed]
    lines += [
        "",
        "Peak rates assume one block per port per cycle on-die and one transfer per DRAM clock on "
        "each channel. Each of a chiplet's L2 memory ports is one link lane; the link's bandwidth "
        "is split evenly over the lanes, in each direction.",
        "",
        "## Builds: cores and memory",
        "",
        "| Build | " + " | ".join(n for n, _ in build_cols) + " |",
        "|---|" + "---|" * len(build_cols),
    ]
    for b in builds:
        lines.append(f"| {bids[b]} | " + " | ".join(str(fn(build_d[b])) for _, fn in build_cols)
                     + " |")
    lines += [
        "",
        "## Configurations: a build with its links",
        "",
        "| Config | Build | Figures | Runs | " + " | ".join(n for n, _ in config_cols) + " |",
        "|---|---|---|---|" + "---|" * len(config_cols),
    ]
    for k in ordered:
        d = derived[k]
        lines.append(f"| {ids[k]} | {bids[build_of(d)]} | {', '.join(figs_of(k))} | "
                     f"{runs_of(k)} | " + " | ".join(str(fn(d)) for _, fn in config_cols) + " |")
    lines += ["", "## Which runs use which configuration", ""]
    for fig in ("1", "2", "3"):
        lines += [f"**Figure {fig}**", ""]
        by_cfg = defaultdict(lambda: defaultdict(list))
        for f_, s, label in reads:
            if f_ == fig:
                by_cfg[ids[run_cfg[(f_, s, label)]]][s].append(label)
        for cid in sorted(by_cfg):
            parts = [f"`{s}` {', '.join(f'`{l}`' for l in labels)}"
                     if len(labels) <= 4 else f"`{s}` ({len(labels)} runs)"
                     for s, labels in by_cfg[cid].items()]
            lines.append(f"- {cid}: " + "; ".join(parts))
        lines.append("")
    (HERE / "hardware.md").write_text("\n".join(lines))
    print(f"{len(ordered)} configurations on {len(builds)} builds from {n_runs} runs; "
          f"wrote {HERE / 'hardware.md'} and data/hardware_{{configs,cases}}.csv")


if __name__ == "__main__":
    main()

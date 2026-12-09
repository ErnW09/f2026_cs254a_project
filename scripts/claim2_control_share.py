#!/usr/bin/env python3
"""Claim 2: control bytes against data bytes on the die-to-die links.

Usage: scripts/claim2_control_share.py [options] RUN [RUN ...]
  RUN        a run log (.log or a stripped .txt), or a directory of them
  --out CSV  write the per-launch and per-run rows here (default: stdout)
  --runs-only  write only the per-run rows (launch = 'all')
  --credit-bytes N      size of one credit message (default 8)
  --completion-bytes N  size of one completion message (default 8)
  --barrier-bytes N     size of one barrier message (default 8)
  --header-bytes N      data-link header per message (default 8, as the
                        link charges, c2_mode2_link_discussion.md §2.2); used
                        only by --est-wr-real
  --est-wr-real N       when a run has no wr_real_bytes (runs made before the
                        link fix), charge each write its header plus N data
                        bytes (the docs' estimate is 8, §4.2) and atomics in
                        full; without it the real-bytes columns stay empty
                        for such runs
  --table-entry-bytes N charge a dispatch table (VX_CFG_CHIPLET_DISPATCH=4)
                        with the descriptor: N bytes per table entry, added
                        to every format in each launch whose LAUNCH line is
                        'dispatch=table, entries=E, ...' (E x N bytes: each
                        chiplet's KMU receives its own entries). Default 0,
                        no charge. Mode 3 with a table base keeps the table
                        at the central KMU, so nothing crosses for it.

Inputs, per launch (lines printed after each 'LAUNCH: wall_cycles=' line):
  CTRLLINK: cta=, credit=, completion=, barrier=, descriptor=  control-link
            messages that cross a die (D1's counters; all 0 for a one-cluster
            build, BOUNDARY mode=monolithic, whose control share is then 0)
  DATALINK: link=... req_rd=m/b req_wr=m/b req_amo=m/b req_other=m/b
            rsp_rd=m/b [wr_real_bytes=n amo_real_bytes=n ...]  one line per
            built lane pair (the link fix prints wr/amo_real_bytes: each
            write or atomic charged its header plus the bytes its byte mask
            enables)

Control bytes for the three D3 formats (engineering_decisions.md D3):
  (a) stock kmu_req_t, 98 B on every CTA message. A coordinator's CTA message
      carries the whole descriptor, so descriptor messages are charged only
      in a launch with no CTA messages (a static split, where the descriptor
      is the only kernel message): 98 B each, the stock struct.
  (b) 81 B descriptor per chiplet per kernel, then 16 B per CTA message
  (c) 81 B descriptor per chiplet per kernel, then 4 B per CTA message
  For (b) and (c) the descriptor count is CTRLLINK's descriptor count. If
  that is 0 while CTAs crossed, one descriptor per chiplet is charged (the
  chiplet count from the DATALINK header or the run's CONFIGS) and the row's
  desc_src says 'chiplets'.
  Every format adds credit, completion and barrier messages at the sizes
  above (8 B each by default: one 8 B header, the data link's request
  header, with the few payload bits - a lane id or a count - inside it).

Data bytes, under the two write-charging rules (§5 item 3):
  full   every DATALINK byte as the link charges it: req_rd + req_wr +
         req_amo + req_other + rsp_rd bytes (a write is 8 + 64 B)
  real   the same, with writes and atomics charged wr_real_bytes and
         amo_real_bytes (header + byte-mask bytes, as SimX prints them)
         instead of 8 + 64 each
Share = control / (control + data), per launch and summed over the run.
Read-only; standard library only.
"""
import argparse
import csv
import os
import re
import sys

ENC = dict(encoding="utf-8", errors="surrogateescape")
KINDS = ["req_rd", "req_wr", "req_amo", "req_other", "rsp_rd"]
CTRL = ["cta", "credit", "completion", "barrier", "descriptor"]
FORMATS = {"a": (98, 98), "b": (81, 16), "c": (81, 4)}   # (descriptor, per CTA)
COLS = (["run", "launch", "chiplets"] + [f"ctrl_{k}" for k in CTRL]
        + ["desc_charged", "desc_src", "table_entries", "table_bytes",
           "wr_msgs", "wr_real_bytes", "wr_real_src",
           "data_full_bytes", "data_real_bytes"]
        + [f"ctrl_bytes_{f}" for f in FORMATS]
        + [f"share_{f}_{r}" for f in FORMATS for r in ("full", "real")])


def kv(line):
    out = {}
    for tok in line.split():
        for piece in re.split(r",(?=[A-Za-z_]\w*=)", tok.rstrip(",")):
            k, eq, v = piece.partition("=")
            if eq:
                out[k] = v
    return out


def mb(v):
    a = (v or "0/0").split("/")
    return int(a[0] or 0), int(a[1] if len(a) > 1 else 0)


def parse(path):
    """Per-launch dicts of the counters a run printed."""
    launches, chiplets = [], None
    cur = None
    with open(path, **ENC) as f:
        for l in f:
            l = l.rstrip("\n")
            if l.startswith("CONFIGS=") and not l.startswith('CONFIGS="') and chiplets is None:
                m = re.search(r"-DVX_CFG_NUM_CLUSTERS=(\d+)", l)
                chiplets = int(m.group(1)) if m else 1
            elif l.startswith("LAUNCH: wall_cycles="):
                cur = dict(ctrl=None, data=[0] * 5, wr_msgs=0, wr_bytes=0, wr_real=None,
                           amo_bytes=0, amo_real=None, links=0, clusters=None,
                           table_entries=0)
                launches.append(cur)
            elif cur is None:
                continue
            elif l.startswith("LAUNCH: dispatch=table"):
                cur["table_entries"] = int(kv(l).get("entries", 0) or 0)
            elif l.startswith("CTRLLINK:"):
                K = kv(l)
                cur["ctrl"] = {k: int(K.get(k, 0) or 0) for k in CTRL}
            elif l.startswith("DATALINK: clusters="):
                cur["clusters"] = int(kv(l).get("clusters", 0) or 0)
            elif l.startswith("DATALINK: link="):
                K = kv(l)
                cur["links"] += 1
                for i, k in enumerate(KINDS):
                    m, b = mb(K.get(k))
                    cur["data"][i] += b
                    if k == "req_wr":
                        cur["wr_msgs"] += m
                        cur["wr_bytes"] += b
                    elif k == "req_amo":
                        cur["amo_bytes"] += b
                if "wr_real_bytes" in K:
                    cur["wr_real"] = (cur["wr_real"] or 0) + int(K["wr_real_bytes"] or 0)
                if "amo_real_bytes" in K:
                    cur["amo_real"] = (cur["amo_real"] or 0) + int(K["amo_real_bytes"] or 0)
    for L in launches:
        L["chiplets"] = L["clusters"] or chiplets or 1
    return launches


def evaluate(L, a):
    c = L["ctrl"]
    if c is None:
        return None
    full = sum(L["data"])
    wr_real, src = L["wr_real"], "printed"
    amo_real = L["amo_real"]
    if wr_real is None and a.est_wr_real is not None:
        wr_real = L["wr_msgs"] * (a.header_bytes + a.est_wr_real)
        src = f"est {a.header_bytes}+{a.est_wr_real} B/write"
    if wr_real is None:
        real, src = None, ""
    elif amo_real is None:   # estimate, or a format with no atomic count
        real = full - L["wr_bytes"] + wr_real
    else:
        real = full - L["wr_bytes"] - L["amo_bytes"] + wr_real + amo_real
    table_bytes = L["table_entries"] * a.table_entry_bytes
    other = (c["credit"] * a.credit_bytes + c["completion"] * a.completion_bytes
             + c["barrier"] * a.barrier_bytes + table_bytes)
    desc, dsrc = c["descriptor"], "ctrllink"
    if desc == 0 and c["cta"] > 0:
        desc, dsrc = L["chiplets"], "chiplets"
    ctrl = {}
    for f, (db, cb) in FORMATS.items():
        if f == "a":
            # stock: each CTA message is self-contained; a descriptor is sent
            # (as a full kmu_req_t) only where no CTA message crossed
            ctrl[f] = c["cta"] * cb + (c["descriptor"] * db if c["cta"] == 0 else 0) + other
        else:
            ctrl[f] = desc * db + c["cta"] * cb + other

    def share(x, data):
        return "" if data is None or x + data == 0 else f"{100.0 * x / (x + data):.2f}"
    row = dict(chiplets=L["chiplets"], desc_charged=desc, desc_src=dsrc,
               table_entries=L["table_entries"], table_bytes=table_bytes,
               wr_msgs=L["wr_msgs"], wr_real_bytes="" if wr_real is None else wr_real,
               wr_real_src=src, data_full_bytes=full,
               data_real_bytes="" if real is None else real)
    row.update({f"ctrl_{k}": c[k] for k in CTRL})
    for f in FORMATS:
        row[f"ctrl_bytes_{f}"] = ctrl[f]
        row[f"share_{f}_full"] = share(ctrl[f], full)
        row[f"share_{f}_real"] = share(ctrl[f], real)
    row["_raw"] = (ctrl, full, real)
    return row


def files(paths):
    for p in paths:
        if os.path.isdir(p):
            for fn in sorted(os.listdir(p)):
                if fn.endswith((".txt", ".log")) and not fn.startswith("trace_"):
                    yield os.path.join(p, fn)
        else:
            yield p


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("runs", nargs="+")
    ap.add_argument("--out")
    ap.add_argument("--runs-only", action="store_true")
    ap.add_argument("--credit-bytes", type=int, default=8)
    ap.add_argument("--completion-bytes", type=int, default=8)
    ap.add_argument("--barrier-bytes", type=int, default=8)
    ap.add_argument("--header-bytes", type=int, default=8)
    ap.add_argument("--est-wr-real", type=int)
    ap.add_argument("--table-entry-bytes", type=int, default=0)
    a = ap.parse_args()

    out = open(a.out, "w", newline="", **ENC) if a.out else sys.stdout
    w = csv.writer(out, lineterminator="\n")
    w.writerow(COLS)
    skipped = []
    for path in files(a.runs):
        name = os.path.splitext(os.path.relpath(path))[0]
        rows = []
        for i, L in enumerate(parse(path), 1):
            r = evaluate(L, a)
            if r is not None:
                r.update(run=name, launch=i)
                rows.append(r)
        if not rows:
            skipped.append(name)
            continue
        if not a.runs_only:
            for r in rows:
                w.writerow([r.get(c, "") for c in COLS])
        # per run: sum the counts and bytes, recompute the shares
        tot = dict(run=name, launch="all", chiplets=rows[0]["chiplets"],
                   desc_src="/".join(sorted({r["desc_src"] for r in rows})),
                   wr_real_src="/".join(sorted({r["wr_real_src"] for r in rows if r["wr_real_src"]})))
        for c in ([f"ctrl_{k}" for k in CTRL]
                  + ["desc_charged", "table_entries", "table_bytes", "wr_msgs", "data_full_bytes"]):
            tot[c] = sum(r[c] for r in rows)
        reals = [r["data_real_bytes"] for r in rows]
        real = None if "" in reals else sum(reals)
        tot["data_real_bytes"] = "" if real is None else real
        wrr = [r["wr_real_bytes"] for r in rows]
        tot["wr_real_bytes"] = "" if "" in wrr else sum(wrr)
        for f in FORMATS:
            x = sum(r["_raw"][0][f] for r in rows)
            tot[f"ctrl_bytes_{f}"] = x
            full = tot["data_full_bytes"]
            tot[f"share_{f}_full"] = f"{100.0 * x / (x + full):.2f}" if x + full else ""
            tot[f"share_{f}_real"] = ("" if real is None or x + real == 0
                                      else f"{100.0 * x / (x + real):.2f}")
        w.writerow([tot.get(c, "") for c in COLS])
    if a.out:
        out.close()
    if skipped:
        print(f"no CTRLLINK lines (skipped): {' '.join(skipped)}", file=sys.stderr)


if __name__ == "__main__":
    main()

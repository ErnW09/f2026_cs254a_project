#!/usr/bin/env bash
# Summarize logs: label, chain cycles, per-launch, idle %, link reads, CTAs and
# stolen per chiplet (summed over launches), pages per chiplet after last launch.
# Usage: summ.sh <log-dir> label ...
D=$1; shift
printf "%-30s %8s %-20s %6s %6s %-20s %-16s %s\n" label cycles per_launch idle% lnk_rd ctas stolen pages
for l in "$@"; do
  f=$D/$l.log
  [ -f "$f" ] || { echo "$l MISSING"; continue; }
  awk -v label="$l" '
    function kv(line,   f, nf, i, p) { split("", K); nf = split(line, f, /[ ,]+/)
      for (i = 1; i <= nf; i++) if ((p = index(f[i], "=")) > 1) K[substr(f[i], 1, p - 1)] = substr(f[i], p + 1) }
    function addv(arr, s,   a, n, i) { n = split(s, a, ","); for (i = 1; i <= n; i++) arr[i] += a[i]; if (n > nc) nc = n }
    function join(arr,   s, i) { s = ""; for (i = 1; i <= nc; i++) s = s (i > 1 ? "," : "") arr[i] + 0; return s }
    /^LAUNCH: wall_cycles=/ { kv($0); w += K["wall_cycles"]; idle += K["core_idle_cycles"]; cw += K["cores"] * K["wall_cycles"]; pl = pl (pl ? "/" : "") K["wall_cycles"] }
    /^LAUNCH: dispatch=/ { if (match($0, /ctas_per_chiplet=[0-9,]*[0-9]/)) addv(C, substr($0, RSTART + 17, RLENGTH - 17))
      if (match($0, /stolen_per_chiplet=[0-9,]*[0-9]/)) { st = 1; addv(S, substr($0, RSTART + 19, RLENGTH - 19)) } }
    /^DATALINK: link=/ { kv($0); split(K["req_rd"], a, "/"); rd += a[1] }
    /^MEMHOME: chiplet=/ { kv($0); pg[K["chiplet"] + 0] = K["pages"]; np = K["chiplet"] + 1 }
    /^PASSED/ { ok = 1 }
    END { p = ""; for (i = 0; i < np; i++) p = p (i ? "/" : "") pg[i]
      printf "%-30s %8d %-20s %6.2f %6d %-20s %-16s %s%s\n", label, w, pl, 100 * idle / cw, rd, (nc ? join(C) : "-"), (st ? join(S) : "-"), p, (ok ? "" : " NOT-PASSED") }' "$f"
done

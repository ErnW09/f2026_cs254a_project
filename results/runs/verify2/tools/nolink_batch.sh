#!/usr/bin/env bash
# Without a data link a remote request costs nothing extra, so CODE_LOCAL must
# not move a cycle: compare CODE_LOCAL=0 and 1 at 4x4 n=64, interleaved and first touch.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
CM="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_L2_SIZE=262144"
C4="--clusters=4 --cores=4 --l2cache --l3cache --args=-n64"
for p in 0 1; do
  for cl in 0 1; do
    $R nl_p${p}_cl${cl}_d0 "$CM -DVX_CFG_MEM_PLACEMENT=$p -DVX_CFG_MEM_CODE_LOCAL=$cl -DVX_CFG_CHIPLET_DISPATCH=0" --app=sgemm_chain $C4
  done
done
echo NOLINK_BATCH_DONE

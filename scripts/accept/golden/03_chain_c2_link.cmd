cd $BUILD && VORTEX_CP_POLL_TIMEOUT_S=300 CONFIGS='-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=2 --l2cache --l3cache

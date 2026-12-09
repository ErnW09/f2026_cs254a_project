cd $BUILD && VORTEX_CP_POLL_TIMEOUT_S=300 CONFIGS='-DVX_CFG_L2_SIZE=262144' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args='-n64'

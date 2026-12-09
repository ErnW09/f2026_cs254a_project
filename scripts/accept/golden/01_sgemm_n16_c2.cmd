cd $BUILD && VORTEX_CP_POLL_TIMEOUT_S=300 CONFIGS='' ./ci/blackbox.sh --driver=simx --app=sgemm --clusters=2 --l2cache --l3cache --args='-n16'

/* Glossary entries for the hardware-hierarchy page (page id: hierarchy). Owner: page B. */
window.VX.glossary.add('hierarchy', [
  {
    id: 'gbar', term: 'Global barrier unit', aka: ['GbarUnit', 'gbar'], category: 'hierarchy', page: 'hierarchy',
    short: 'The processor-level unit that completes barriers spanning clusters. Each cluster counts its cores\' arrivals and forwards them up; the unit resumes every cluster once the count is met. It exists only when there is more than one cluster.',
    long: 'With one cluster there is no `GbarUnit`: the cluster resumes its own cores itself. Each cluster also keeps one arrival mask per global barrier (`NUM_BARRIERS`).',
    cuda: 'Loosely, `grid.sync()` in CUDA cooperative groups.',
    simx: ['sim/simx/gbar_unit.h:26', 'sim/simx/processor.cpp:71|created only if clusters > 1', 'sim/simx/cluster.cpp:455|single-cluster path'],
    rtl: ['hw/rtl/Vortex.sv:436'],
    related: ['processor', 'cluster'],
  },
  {
    id: 'global-core-id', term: 'Global core id', aka: ['KMU lane index'], category: 'hierarchy', page: 'hierarchy',
    short: 'A core\'s index across the whole device: ((cluster × NUM_SOCKETS) + socket) × SOCKET_SIZE + core. It is also the index of the KMU launch lane that feeds the core. The number inside an object\'s name is local to its parent instead.',
    long: 'The cluster gives each socket a global id, the socket gives each core a global id, and the processor wires KMU lane `i` to the core whose id is `i`. So `cluster1-socket0-core0` is not core 0.',
    simx: ['sim/simx/cluster.cpp:61', 'sim/simx/socket.cpp:327', 'sim/simx/processor.cpp:95'],
    related: ['kmu', 'socket', 'num-sockets'],
  },
  {
    id: 'num-sockets', term: 'NUM_SOCKETS', category: 'hierarchy', page: 'hierarchy',
    short: 'Sockets per cluster: `up(NUM_CORES / SOCKET_SIZE)`. A derived constant in SimX, not a toml knob. `NUM_CORES` must be a multiple of `SOCKET_SIZE` or SimX fails a `static_assert`.',
    simx: ['sim/simx/constants.h:88', 'sim/simx/constants.h:89|static_assert'],
    rtl: ['hw/rtl/VX_gpu_pkg.sv:146'],
    related: ['socket', 'cluster', 'socket-size'],
  },
  {
    id: 'socket-size', term: 'SOCKET_SIZE', category: 'config', page: 'hierarchy',
    short: 'The knob (default 1) giving the cores per socket, which is the number of cores that share the L1 caches. Cores per cluster = `NUM_SOCKETS` × `SOCKET_SIZE`.',
    refs: ['VX_config.toml:6'],
    simx: ['sim/simx/socket.cpp:326|cores per socket'],
    related: ['socket', 'num-sockets'],
  },
  {
    id: 'cluster-dim-hw', term: 'Hardware cluster vs. CTA cluster', aka: ['cluster_dim'], category: 'hierarchy', page: 'hierarchy',
    short: 'Two unrelated uses of "cluster". The hardware cluster is a group of sockets sharing an L2 (`NUM_CLUSTERS`). A CTA cluster is a group of CTAs in one launch (`cluster_dim`) whose members the KMU keeps on the same core.',
    long: 'This page is about the first. The second is part of the grid walk on the launch page.',
    simx: ['sim/simx/cluster.h:44|hardware cluster', 'sim/simx/kmu/kmu.h:34|CTA cluster_dim', 'sim/simx/kmu/kmu.cpp:135|locked cluster stays on one core'],
    related: ['cluster', 'kmu'],
  },
  {
    id: 'passthrough', term: 'Pass-through level', aka: ['bypass cache', 'pass-through'], category: 'hierarchy', page: 'hierarchy',
    short: 'A disabled cache level is still created, with `Cache::Config.bypass` set, and forwards requests to the next level unchanged. An L1 `CacheCluster` with zero units builds one bypass cache.',
    simx: ['sim/simx/cluster.cpp:87|L2 bypass flag', 'sim/simx/processor.cpp:129|L3 bypass flag', 'sim/simx/mem/cache_cluster.cpp:31-34|zero-unit case'],
    refs: ['docs/designs/cache_subsystem.md:71-74'],
    related: ['cluster', 'socket'],
  },
]);

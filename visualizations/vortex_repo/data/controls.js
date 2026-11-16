/* Data for the "Config, build & run" page (id: controls). Owner: G.

   RULE SET for the blackbox.sh command builder (js/pages/controls.js builds the command from these;
   every rule is read from ci/blackbox.sh, line numbers are that file's):
   B1  Flags are parsed in argument order; a repeated flag overwrites, but the -D flags accumulate.   :70-97
   B2  CONFIGS starts as the caller's environment CONFIGS ("$CONFIGS"), then add_option appends each
       -D to it, space separated, in the order the flags were given.                                     :41-47, :61
   B3  --clusters/--cores/--warps/--threads append -DVX_CFG_NUM_*=N; --l2cache/--l3cache append
       -DVX_CFG_L2_ENABLE / -DVX_CFG_L3_ENABLE (no value: presence means on).                           :76-81
   B4  --perf=N appends -DPERF_ENABLE and remembers N as PERF_CLASS, exported as VORTEX_PROFILING.        :82, :210
   B5  --debug=N sets DEBUG=N for both make invocations and sends the run's output to the log file.      :83, :133, :155, :170
   B6  --profile=NAME exports PROFILE (config.mk folds the profile into CONFIGS). --args=S becomes
       OPTS="S" on the run step only.                                                                    :73, :167
   B7  Unless the driver is gpu, the script first builds sw/runtime/stub, then the driver
       (make ... runtime-<driver>), then runs the app (make ... run-<driver>). Option order on each
       make line: DEBUG, SCOPE, VCD, SAIF, TARGET, VORTEX_RT_LIB, [OPTS on run only], CONFIGS.            :131-171, :214, :234-235
   B8  --driver=gpu skips all builds and runs only run_app.                                              :201-204
   B9  --vcd / --saif with --driver=simx is an error (exit 1) before anything is built.                  :190-198
   B10 --nohup builds the stub into a temp dir and runs a per-invocation copy of the app directory.      :216-232
   Not modelled: the app's own Makefile logic (what common.mk does with CONFIGS) is only described, not
   simulated; the page says so wherever it matters. */
(function () {
  'use strict';
  const D = (window.VX.data.controls = {});

  // ---------------------------------------------------------------- config pipeline diagram
  D.stages = {
    toml: {
      title: 'VX_config.toml', layer: 'config',
      body: 'The hardware build configuration: about 264 public knobs (`VX_CFG_*`, `VX_DBG_*`) in per-subsystem sections, plus lowercase private helpers and the `[toolchain]` predicates. Software has to work for any value of these, so they are visible only to the simulators and the RTL. Keys carry their full prefix in the file: the generator has no naming logic.',
      refs: ['VX_config.toml:4', 'docs/designs/build_configuration_system.md:47', 'ci/check_config_boundary.sh:19'],
    },
    types: {
      title: 'VX_types.toml', layer: 'config',
      body: 'The ISA/ABI contract: CSR and DCR addresses, the device memory map, the page-table format, perf-counter classes. Hardware and software both include it, so a value change breaks compiled kernels. `configure` generates it with `--resolved`, so it contains constants rather than `#ifndef`-guarded defaults.',
      refs: ['VX_types.toml:1', 'configure:268', 'docs/designs/build_configuration_system.md:48'],
    },
    profile: {
      title: 'profiles/<name>.json', layer: 'config',
      body: 'A named machine (an A100, an RTX 5080, `tinygpu`, ...) layered between the toml defaults and your flags. It is selected by `configure --profile=<name>` or `blackbox.sh --profile=<name>`, and is checked against the toml by the generator (every key must be a public knob, values are literals, `sources` is required).',
      refs: ['profiles/tinygpu.json:1', 'ci/gen_config.py:548', 'configure:187'],
    },
    gen: {
      title: 'ci/gen_config.py', layer: 'config',
      body: 'One Python script, three output modes. It reads one toml (a tiny hand-written parser), applies `-D` overrides, and either emits `#ifndef`-guarded headers (unresolved), evaluates every expression and emits constants (resolved), or prints a resolved `-D` list (cflags). The three share the same expression source, which is what keeps a header build and a `-D` build on the same values.',
      refs: ['ci/gen_config.py:66', 'ci/gen_config.py:442', 'ci/gen_config.py:1772', 'ci/gen_config.py:1693'],
    },
    configure: {
      title: 'configure, header pass', layer: 'config',
      body: 'Run once per build directory (and again after any toml edit). It loops over every `*.toml` at the repo root and writes `build/hw/<name>.vh` and `build/sw/<name>.h`. A header is regenerated only when it is older than its toml, than `.config.stamp`, or than `gen_config.py`: this mtime guard is why a forgotten re-`configure` leaves a stale header behind.',
      refs: ['configure:247-273', 'configure:256', 'configure:225-230'],
    },
    make: {
      title: 'Makefile, per-build pass', layer: 'config',
      body: 'Every Makefile that compiles against the hardware shape calls the generator again, in cflags mode, with the current `CONFIGS`: `XCONFIGS` is the fully resolved `-D` list. This happens on every build, so it can never be stale. SimX uses it only to pick source files (the per-extension lists); the actual values reach SimX through the header.',
      refs: ['tests/regression/common.mk:30', 'sim/simx/Makefile:32', 'sim/simx/Makefile:45'],
    },
    configs: {
      title: 'CONFIGS, PROFILE', layer: 'config',
      body: 'Your per-build overrides: the `CONFIGS` environment variable, plus whatever `blackbox.sh` flags add to it. `PROFILE` makes `config.mk` fold the profile in first, so an explicit `-D` always wins over the profile, and the profile wins over the toml.',
      refs: ['ci/blackbox.sh:61', 'ci/blackbox.sh:76-82', 'config.mk.in:72'],
    },
    hdr: {
      title: 'VX_config.h / VX_config.vh', layer: 'config',
      body: 'Unresolved: every default is `#ifndef X` / `#define X 4` / `#endif`, so a `-DX=8` on the compiler command line wins, and every derived key is emitted as a macro expression over the keys it depends on, so it follows. One build tree can therefore serve many configurations.',
      refs: ['ci/gen_config.py:1296-1308', 'ci/gen_config.py:1325', 'sim/simx/types.h:28'],
    },
    thdr: {
      title: 'VX_types.h / VX_types.vh', layer: 'config',
      body: 'Resolved: plain constants, nothing to override. The stack and local-memory bases depend on `VX_CFG_NUM_THREADS`, so they stay macro expressions over it (an `[[extern]]`).',
      refs: ['ci/gen_config.py:1587', 'ci/gen_config.py:1633'],
    },
    xc: {
      title: 'XCONFIGS', layer: 'config',
      body: 'The resolved `-D` list for the current `CONFIGS`: every public knob as `-DNAME=value`, booleans as `-DNAME` plus `-DNAME_ENABLED=0/1`, enums as `-DNAME=v -DNAME_v`. Kernels and tests compile with `CONFIGS` and `XCONFIGS` together, which is how device code sees the hardware shape without including `VX_config.h`.',
      refs: ['ci/gen_config.py:1658', 'tests/regression/common.mk:96-99', 'tests/regression/common.mk:119-121'],
    },
    simx: {
      title: 'SimX (sim/simx)', layer: 'simx',
      body: 'Includes the generated `VX_config.h` and also gets the raw `CONFIGS` on its compile line. A `CONFIGS` change rewrites a stamp file that every object depends on, so the whole simulator recompiles. SimX is the one place where a stale header really bites, because it reads the header while everything else re-expands the config.',
      refs: ['sim/simx/types.h:28', 'sim/simx/Makefile:27', 'sim/simx/Makefile:189-199', 'sim/simx/Makefile:258-266'],
    },
    runtime: {
      title: 'Runtime (sw/runtime)', layer: 'runtime',
      body: 'Never includes `VX_config.h`: that is checked in CI. It reads the ABI header `VX_types.h` and asks the device for everything else through `vx_device_query`. The runtime Makefile still passes `CONFIGS` on its compile line.',
      refs: ['ci/check_config_boundary.sh:19', 'sw/runtime/simx/Makefile:12', 'docs/designs/build_configuration_system.md:277-278'],
    },
    kern: {
      title: 'Kernels and tests', layer: 'kernel',
      body: 'Compiled with `CONFIGS` and `XCONFIGS`, so device code and the host test binary agree with the simulator about the hardware shape. The app and the driver resolve this independently: if they were built with different `CONFIGS`, nothing diagnoses it.',
      refs: ['tests/regression/common.mk:96-99', 'tests/regression/common.mk:119-121', 'tests/regression/common.mk:179-187'],
    },
    rtl: {
      title: 'RTL (hw/rtl)', layer: 'rtl',
      body: 'Includes `VX_config.vh` and `VX_types.vh` through `VX_define.vh`. Same macros, same defaults; not covered further on this site.',
      refs: ['hw/rtl/VX_define.vh:18'],
    },
  };

  // ---------------------------------------------------------------- one override, traced
  D.walk = {
    cfgLines: [
      { n: 326, t: '#ifndef VX_CFG_NUM_THREADS' },
      { n: 327, t: '#define VX_CFG_NUM_THREADS 4' },
      { n: 328, t: '#endif' },
    ],
    simdLines: [
      { n: 354, t: '#ifndef VX_CFG_SIMD_WIDTH' },
      { n: 355, t: '#define VX_CFG_SIMD_WIDTH VX_CFG_NUM_THREADS' },
    ],
  };

  // ---------------------------------------------------------------- blackbox.sh
  D.drivers = [
    { value: 'simx', label: 'simx (cycle-level SimX)' },
    { value: 'rtlsim', label: 'rtlsim (Verilator on the processor RTL)' },
    { value: 'gpu', label: 'gpu (the machine\'s installed GPU)' },
    { value: 'opae', label: 'opae (FPGA / OPAE simulator)' },
    { value: 'xrt', label: 'xrt (Xilinx XRT)' },
    { value: 'aved', label: 'aved (V80)' },
    { value: 'firesim', label: 'firesim' },
    { value: 'foldsim', label: 'foldsim' },
  ];
  D.targetDrivers = ['xrt', 'aved', 'firesim', 'foldsim'];
  D.perfClasses = [
    { value: '', label: 'off (no --perf)' },
    { value: '1', label: '1: core' }, { value: '3', label: '3: icache' }, { value: '4', label: '4: dcache' },
    { value: '5', label: '5: l2cache' }, { value: '6', label: '6: l3cache' }, { value: '7', label: '7: mem' },
    { value: '11', label: '11: tcu' }, { value: '12', label: '12: raster' }, { value: '13', label: '13: tex' },
    { value: '14', label: '14: om' }, { value: '15', label: '15: rtu' }, { value: '16', label: '16: dxa' },
  ];
  // tests/regression/* directories (listing read in this session); other test trees are searched in order by set_app_path.
  D.regressionApps = ['sgemm', 'demo', 'vecadd', 'basic', 'diverge', 'dotproduct', 'sgemm2', 'sgemm_tcu', 'bfs', 'conv3', 'cta_cluster', 'multikernel', 'occupancy', 'single_cta', 'softmax', 'sort', 'sgemv', 'relu', 'jacobi', 'pathfinder', 'printf', 'lmem_access', 'cache_ways', 'amo', 'madmax', 'mstress'];
  D.appSearchOrder = ['$APP (a directory path)', 'tests/<app>', 'tests/regression/<app>', 'tests/raytracing/<app>', 'tests/graphics/<app>', 'tests/mpi/<app>', 'tests/opencl/<app>', 'tests/hip/<app>'];

  D.flags = [
    { flag: '`--driver=NAME`', effect: 'Selects the backend. `gpu` runs the app on the installed GPU with no build; the others map to `sw/runtime/<name>`.', lines: '{{ci/blackbox.sh:72}} {{ci/blackbox.sh:100-106|set_driver_path}}' },
    { flag: '`--app=NAME`', effect: 'Test directory: the first of `$APP`, `tests/`, `tests/regression/`, `raytracing`, `graphics`, `mpi`, `opencl`, `hip` that exists. Default `sgemm`.', lines: '{{ci/blackbox.sh:75}} {{ci/blackbox.sh:108-129|set_app_path}} {{ci/blackbox.sh:52}}' },
    { flag: '`--args=STR`', effect: 'Passed to the app as `OPTS="STR"` on the run step only (not the driver build).', lines: '{{ci/blackbox.sh:89}} {{ci/blackbox.sh:167}}' },
    { flag: '`--clusters=N`', effect: 'Appends `-DVX_CFG_NUM_CLUSTERS=N` to CONFIGS.', lines: '{{ci/blackbox.sh:76}}' },
    { flag: '`--cores=N`', effect: 'Appends `-DVX_CFG_NUM_CORES=N` (per cluster).', lines: '{{ci/blackbox.sh:77}}' },
    { flag: '`--warps=N`', effect: 'Appends `-DVX_CFG_NUM_WARPS=N`.', lines: '{{ci/blackbox.sh:78}}' },
    { flag: '`--threads=N`', effect: 'Appends `-DVX_CFG_NUM_THREADS=N`.', lines: '{{ci/blackbox.sh:79}}' },
    { flag: '`--l2cache`', effect: 'Appends `-DVX_CFG_L2_ENABLE` (a presence flag, no value).', lines: '{{ci/blackbox.sh:80}}' },
    { flag: '`--l3cache`', effect: 'Appends `-DVX_CFG_L3_ENABLE`.', lines: '{{ci/blackbox.sh:81}}' },
    { flag: '`--profile=NAME`', effect: 'Exports `PROFILE`; `config.mk` folds `profiles/NAME.json` into CONFIGS, with explicit flags winning.', lines: '{{ci/blackbox.sh:73}} {{config.mk.in:72}}' },
    { flag: '`--perf=N`', effect: 'Appends `-DPERF_ENABLE` and exports `VORTEX_PROFILING=N`, which the runtime reads to pick the counter class. No file in `sim/simx` tests `PERF_ENABLE` (grep), so for SimX the export is what matters.', lines: '{{ci/blackbox.sh:82}} {{ci/blackbox.sh:210}} {{sw/runtime/common/perf.cpp:44}}' },
    { flag: '`--debug=N`', effect: 'Passes `DEBUG=N` to both make steps and redirects the run to the log file. SimX\'s Makefile turns that into `-g -O0 -DVX_DBG_DEBUG_LEVEL=N`, so expect a slower simulator.', lines: '{{ci/blackbox.sh:83}} {{ci/blackbox.sh:170}} {{sim/simx/Makefile:130-131}}' },
    { flag: '`--log=FILE`', effect: 'Name of the debug log (default `run.log`). Only used when `--debug` is set.', lines: '{{ci/blackbox.sh:91}} {{ci/blackbox.sh:63}}' },
    { flag: '`--scope`', effect: 'Passes `SCOPE=1` to both make steps (RTL scope capture).', lines: '{{ci/blackbox.sh:84}} {{ci/blackbox.sh:134}}' },
    { flag: '`--vcd`, `--saif`', effect: 'Pass `VCD=1` / `SAIF=1` to both make steps. Rejected with `--driver=simx` before anything builds.', lines: '{{ci/blackbox.sh:85-86}} {{ci/blackbox.sh:190-198}}' },
    { flag: '`--vcd_file`, `--saif_file`', effect: 'Exported as `VCD_FILE` / `SAIF_FILE` (defaults `$PWD/trace.vcd`, `$PWD/trace.saif`).', lines: '{{ci/blackbox.sh:87-88}} {{ci/blackbox.sh:211-212}}' },
    { flag: '`--target=NAME`', effect: 'Passes `TARGET=NAME` to make. Meaningful only for xrt, aved, firesim and foldsim.', lines: '{{ci/blackbox.sh:74}} {{ci/blackbox.sh:30-34|help text}}' },
    { flag: '`--nohup`', effect: 'Builds the stub driver into a temp dir and runs a private copy of the app directory, so concurrent runs do not race on `config.stamp`.', lines: '{{ci/blackbox.sh:92}} {{ci/blackbox.sh:216-232}}' },
    { flag: '`--np=N`', effect: 'Parsed into `NP`, but nothing else in the script reads it (the only other mention is its default).', lines: '{{ci/blackbox.sh:90}} {{ci/blackbox.sh:59}}' },
  ];

  D.blackboxSteps = [
    { t: 'Parse flags', b: 'Defaults first, then each argument in order. An unknown `--flag` prints usage and exits 1.', r: '{{ci/blackbox.sh:68-98|parse_args}}' },
    { t: 'Resolve driver and app paths', b: 'Invalid driver or missing app directory exits here.', r: '{{ci/blackbox.sh:187-188}}' },
    { t: 'Reject VCD / SAIF on simx', b: 'Waveforms need RTL.', r: '{{ci/blackbox.sh:190-198}}' },
    { t: '`gpu` shortcut', b: 'Runs `run_app` and exits: no stub, no driver build, CONFIGS never echoed.', r: '{{ci/blackbox.sh:201-204}}' },
    { t: 'Echo CONFIGS, export run settings', b: '`VORTEX_PROFILING`, `VCD_FILE` and `SAIF_FILE` are exported for the app process.', r: '{{ci/blackbox.sh:206-212}}' },
    { t: 'Build the stub driver', b: 'The dispatching `libvortex.so`; the backend library is built next.', r: '{{ci/blackbox.sh:214}}' },
    { t: '`--nohup` staging', b: 'Temp runtime dir plus a copy of the app dir.', r: '{{ci/blackbox.sh:216-232}}' },
    { t: 'Build the driver', b: '`make -C <app> runtime-<driver>`: the app\'s Makefile builds the backend with the app\'s own resolved CONFIGS. On failure the script exits with make\'s status.', r: '{{ci/blackbox.sh:131-151|build_driver}} {{tests/regression/common.mk:240-241}}' },
    { t: 'Run the app', b: '`make -C <app> run-<driver>`: depends on the app binary and `kernel.vxbin`, rebuilds the backend, then runs `./<app> $(OPTS)` with `VORTEX_DRIVER=<driver>`.', r: '{{ci/blackbox.sh:153-183|run_app}} {{tests/regression/common.mk:243-245}}' },
  ];

  // ---------------------------------------------------------------- presets (verified against project files)
  D.presets = [
    { id: 'default', label: 'Stock: sgemm on one core', state: {} },
    { id: 'topo', label: 'Topology point c2x2 (scripts/specs/topology.txt)', state: { clusters: 2, cores: 2, l2: true, l3: true, args: '-n16', extra: '-DVX_CFG_L2_SIZE=524288' } },
    { id: 'ctrl', label: 'Control-link point L0016_D2_n32 (scripts/specs/ctrl_link.txt)', state: { clusters: 2, cores: 2, l2: true, l3: true, args: '-n32', latency: 16, credits: 2, extra: '-DVX_CFG_L2_SIZE=524288' } },
    { id: 'debug', label: 'Debug trace, one small run', state: { debug: '3', args: '-n8' } },
    { id: 'perf', label: 'Memory counters, 4 cores with L2', state: { cores: 4, l2: true, perf: '7', args: '-n32' } },
    { id: 'rtx', label: 'Profile rtx5080 (a 64-bit profile)', state: { profile: 'rtx5080', args: '-n256' } },
  ];

  // ---------------------------------------------------------------- build directory
  D.buildRows = [
    { src: '`.` (repo root): `Makefile.in`, `config.mk.in`', dst: '`build/Makefile`, `build/config.mk`', how: 'Templates: `sed` fills `@VORTEX_HOME@`, `@XLEN@`, `@TOOLDIR@`, `@PROFILE@` and others; skipped while the output is newer than the template and `.config.stamp`.', refs: ['configure:66-75', 'configure:103-104', 'config.mk.in:70'] },
    { src: '`ci/` (pattern `!ci`, full copy)', dst: '`build/ci/*`', how: 'Every file: `.in` templates are instantiated (`regression.sh.in` becomes `regression.sh`), the rest are `cp -p`, but only when the source is newer. `blackbox.sh` and `gen_config.py` therefore run from the copy.', refs: ['configure:98-101', 'configure:120-122', 'configure:212'] },
    { src: '`ci/testcases/*.yaml`', dst: '`build/ci/testcases/`', how: 'Copied by hand, because the file-level `ci/` copy does not recurse into subdirectories.', refs: ['configure:234-245'] },
    { src: '`hw*`, `sw*`, `sim*`, `tests*` (partial copy)', dst: '`build/hw/`, `build/sw/`, `build/sim/`, `build/tests/`', how: 'Only the build description of each directory: its `Makefile`, every `*.mk` and every `*.in`. Sources stay in the source tree and are reached through `VORTEX_HOME`. Build products (the app binary, `kernel.vxbin`, `config.stamp`, the simulator objects) land under `build/`, which keeps the source tree clean.', refs: ['configure:112-126', 'tests/regression/sgemm/Makefile:6', 'tests/regression/common.mk:168'] },
    { src: '`VX_config.toml`, `VX_types.toml`, `vortex_opae.toml`', dst: '`build/hw/*.vh` and `build/sw/*.h`', how: 'The header pass: one Verilog and one C header per toml, regenerated only when older than the toml, the stamp or the generator.', refs: ['configure:247-273'] },
    { src: '(computed)', dst: '`build/.config.stamp`', how: 'A one-line signature of the configure parameters: XLEN, tool dir, OS, prefix, profile, source and build dirs, and the version pins. Rewritten only when the signature changes, which in turn makes templates and headers regenerate.', refs: ['configure:225-230'] },
  ];

  // ---------------------------------------------------------------- rules and footguns
  D.rules = [
    { title: 'Re-run `../configure` after editing any toml', layer: 'config',
      body: 'The header pass is guarded by mtime, and SimX includes the generated header. A header older than the toml compiles the core against old defaults while the RTL and runtime re-expand the new ones. A stale `VX_config.h` once made SimX run a write-back D-cache while the toml was write-through. Do the same after `git pull` or a Makefile edit.',
      refs: ['AGENTS.md:55-56', 'configure:256'] },
    { title: 'Never patch over a stale header with `-D` in a Makefile', layer: 'config',
      body: 'It hides the stale artifact and fights the config system. The toml is the single source of truth: fix the divergence by re-configuring.',
      refs: ['AGENTS.md:56'] },
    { title: 'One build directory per major variant', layer: 'config',
      body: '`build32/`, `build64/`, an FPGA tree and so on. A profile that names an `xlen` selects it and rejects a conflicting `--xlen`, so a `build32` tree refuses the 64-bit GPU profiles.',
      refs: ['AGENTS.md:53', 'configure:192-203', 'docs/simulation.md:262'] },
    { title: 'Run everything from `build/`', layer: 'test',
      body: 'The generated scripts and Makefiles under `build/` have their paths resolved; the `.in` files in the source tree do not. `blackbox.sh` derives `ROOT_DIR` from its own location, so the copy under `build/ci` is the one that works.',
      refs: ['AGENTS.md:54', 'AGENTS.md:78', 'ci/blackbox.sh:16-17'] },
    { title: '`CONFIGS` has to match on both sides', layer: 'test',
      body: 'AGENTS.md says `blackbox.sh` rebuilds only the driver, so rebuild the app first with the same `CONFIGS`. Reading the Makefiles, the run step also depends on the app binary and `kernel.vxbin`, and those depend on a stamp of the compile flags, so a changed `CONFIGS` should trigger an app rebuild on the next run (read, not tested). Treat the AGENTS rule as the safe path, and note it applies whenever you build the app in a separate step.',
      refs: ['AGENTS.md:79-84', 'tests/regression/common.mk:179-187', 'tests/regression/common.mk:243'] },
    { title: '`make tests` uses the default macros', layer: 'test',
      body: '`make tests` and `make -C tests/regression` build with default macros. For anything else, pass `CONFIGS` and rebuild the specific app. There is no `--rebuild` flag: `blackbox.sh` re-makes the driver on every run.',
      refs: ['AGENTS.md:85-86'] },
    { title: 'A misspelled knob is silently ignored', layer: 'config',
      body: 'The generator does not reject unknown `-D` names, because a flag may be meant for the compiler. `-DL2_ENABLE` changes nothing; the knob is `VX_CFG_L2_ENABLE`. Use the checker in the Key kinds section to test a `CONFIGS` string.',
      refs: ['docs/designs/build_configuration_system.md:171-177', 'ci/gen_config.py:477-482'] },
    { title: '`ccache` can serve stale objects', layer: 'simx',
      body: 'A typical symptom is a `fmt::v8` undefined-reference link error in a sim build. Retry with `CCACHE_DISABLE=1` before digging. SimX\'s Makefile pipes the compiler through ccache whenever it is installed.',
      refs: ['AGENTS.md:57', 'sim/simx/Makefile:172'] },
    { title: 'Keep smoke runs lean', layer: 'test',
      body: 'Do not turn on `--debug` or `--perf` unless the run is for debugging or measurement. `--debug` builds SimX with `-O0`.',
      refs: ['AGENTS.md:87', 'sim/simx/Makefile:130-131'] },
    { title: 'Golden baselines are never hand-edited', layer: 'test',
      body: '`ci/baselines/perf/*.json` and the synthesis baselines are regenerated only by a human running the update command. A red perf gate means real cycles moved. This applies to any baseline you are tempted to nudge.',
      refs: ['AGENTS.md:90-91', 'ci/testcases/core.yaml:17-22'] },
    { title: 'SimX and the RTL move together', layer: 'simx',
      body: 'A change that moves RTL cycles must land with the matching SimX timing-model update, and the reverse. The `model_parity` check enforces it with exact retired-instruction match and a cycle tolerance (default 5%).',
      refs: ['AGENTS.md:94', 'ci/testcases/core.yaml:11-15'] },
  ];

  D.sweep = {
    code: [
      'while read -r label clusters cores n extra; do',
      '  case "$label" in \'\'|\'#\'*) continue ;; esac',
      '  configs="$extra"',
      '  if [[ "$configs" != *VX_CFG_L2_SIZE* ]]; then',
      '    configs="$configs -DVX_CFG_L2_SIZE=$((TOTAL_L2 / clusters))"',
      '  fi',
      '  configs="$(echo $configs)"   # trim',
      '  log="$LOG_DIR/$label.log"',
      '  echo "[$(date +%H:%M:%S)] $label: ${clusters}x${cores}, n=$n, $configs"',
      '  "$PROJECT_DIR/container.sh" exec \\',
      '    "cd vortex/build && VORTEX_CP_POLL_TIMEOUT_S=120 CONFIGS=\'$configs\' ./ci/blackbox.sh --driver=simx --app=sgemm \\',
      '     --clusters=$clusters --cores=$cores --l2cache --l3cache --args=-n$n" \\',
      '    > "$log" 2>&1 < /dev/null || true',
    ].join('\n'),
    start: 29,
  };

  // ---------------------------------------------------------------- verbatim source excerpts (read once from the files; start = first line number)
  D.src = {
    tomlThreads: { path: "VX_config.toml", start: 60, code: "VX_CFG_NUM_THREADS = 4" },
    tomlSimd: { path: "VX_config.toml", start: 72, code: "VX_CFG_SIMD_WIDTH = \"expr: $VX_CFG_NUM_THREADS\"" },
    tomlEnumD: { path: "VX_config.toml", start: 24, code: "VX_CFG_EXT_D_ENABLE = \"expr: $VX_CFG_XLEN_64\"" },
    genParse: { path: "ci/gen_config.py", start: 71, code: "    for raw in content.splitlines():\n      # Strip comments (works for your configs; none have '#' inside strings)\n      line = raw.split(\"#\", 1)[0].strip()\n      if not line:\n        continue\n\n      if line.startswith(\"[[\") and line.endswith(\"]]\"):\n        key = line[2:-2].strip()\n        arr = root.get(key)\n        if arr is None:\n          arr = []\n          root[key] = arr\n        if not isinstance(arr, list):\n          raise ValueError(f\"TOML key {key!r} used as both table and array-of-tables\")\n        tbl: Dict[str, Any] = {}\n        arr.append(tbl)\n        cursor = tbl\n        continue\n\n      if line.startswith(\"[\") and line.endswith(\"]\"):\n        key = line[1:-1].strip()\n        tbl = root.get(key)\n        if tbl is None:\n          tbl = {}\n          root[key] = tbl\n        if not isinstance(tbl, dict):\n          raise ValueError(f\"TOML key {key!r} used as both scalar and table\")\n        cursor = tbl\n        continue" },
    genOverrides: { path: "ci/gen_config.py", start: 453, code: "  for d in defs:\n    if d.name.endswith(\"_DISABLE\"):\n      base = d.name[:-8]\n      en = f\"{base}_ENABLE\"\n      dis = True if d.value is None else _truthy(_scalar(d.value))\n      if dis:\n        overrides[en] = False\n        explicit.add(en)\n      continue\n\n    if d.name in enums:\n      if d.value is None:\n        raise ValueError(f\"Enum override requires value: -D{d.name}=<value> or -D{d.name}_<value>\")\n      set_enum(d.name, _scalar(d.value))\n      continue\n\n    if d.value is None:\n      base = _enum_of_flag(d.name, enums)\n      if base is not None:\n        set_enum(base, _scalar(d.name[len(base) + 1:]))\n        overrides[d.name] = True\n        explicit.add(d.name)\n        continue" },
    genResolve: { path: "ci/gen_config.py", start: 1465, code: "    if key in self.overrides:\n      self.cache[key] = self.overrides[key]\n      return self.cache[key]\n\n    if \"_\" in key:\n      base, suffix = key.rsplit(\"_\", 1)\n      if base in self.enums:\n        cur = self.resolve(base)\n        val = _scalar(suffix)\n        self.cache[key] = (cur == val)\n        return self.cache[key]\n\n    # Auto-derived companion: X_ENABLED = 1 if X_ENABLE else 0. The integer\n    # mirror of every boolean X_ENABLE knob is generated, never hand-authored,\n    # so exprs (e.g. MISA) can reference it without a redundant TOML entry.\n    if key.endswith(\"_ENABLED\") and key not in self.base:\n      enable_key = key[:-1]  # X_ENABLED -> X_ENABLE\n      if enable_key in self.base or enable_key in self.overrides:\n        v = 1 if _truthy(self.resolve(enable_key)) else 0\n        self.cache[key] = v\n        return v" },
    genEmit: { path: "ci/gen_config.py", start: 1286, code: "  # non-expr literal\n  v = _scalar(raw) if isinstance(raw, str) else raw\n  if isinstance(v, bool):\n    if v:\n      lines.append(f\"{d.ifndef()} {key}\")\n      lines.append(f\"{d.define()} {key}\")\n      lines.append(d.endif())\n      lines.append(\"\")\n    return\n\n  lines.append(f\"{d.ifndef()} {key}\")\n  if isinstance(v, int):\n    lit = _format_int_literal(d.kind, key, v, hex_meta)\n    lines.append(f\"{d.define()} {key} {lit}\")\n  elif isinstance(v, str):\n    if re.fullmatch(r\"[A-Za-z_][A-Za-z0-9_]*\", v):\n      lines.append(f\"{d.define()} {key} {v}\")\n    else:\n      lines.append(f\"{d.define()} {key} {_cpp_quote(v)}\")\n  else:\n    lines.append(f\"{d.define()} {key} {v}\")\n  lines.append(d.endif())\n  lines.append(\"\")" },
    genExpr: { path: "ci/gen_config.py", start: 1514, code: "  def _eval(self, expr: str) -> Any:\n    expr2 = _preprocess_expr(expr)\n    scope = EvalScope(self)\n    try:\n      tree = ast.parse(expr2, mode=\"eval\")\n      tree = _IntDivXform().visit(tree)\n      ast.fix_missing_locations(tree)\n      return eval(compile(tree, \"<cfg-expr>\", \"eval\"), {\"__builtins__\": {}}, scope)  # noqa: S307\n    except _Deferred:\n      raise\n    except Exception as e:\n      raise ValueError(f\"Failed to eval expr '{expr}': {e}\") from e" },
    genMerge: { path: "ci/gen_config.py", start: 600, code: "def merge_configs(prof: Profile, cflags: str, enums: Dict[str, EnumSpec]) -> str:\n  explicit = shlex.split(cflags) if cflags else []\n  knobs = [_canonical_define(t, enums) for t in explicit]\n  given = set(knobs)\n  given.discard(None)\n  merged = [t for t in profile_defines(prof) if _canonical_define(t, enums) not in given]\n  # A later flag for a knob replaces an earlier one, as on a compiler command\n  # line: a Makefile appends its own flags after an already merged profile.\n  last = {k: i for i, k in enumerate(knobs) if k is not None}\n  kept = [t for i, (t, k) in enumerate(zip(explicit, knobs)) if k is None or last[k] == i]\n  if len(kept) == len(explicit):\n    # Nothing replaced: the caller's flags pass through verbatim, quoting included.\n    caller = [cflags.strip()] if cflags.strip() else []\n  else:\n    caller = [shlex.join(kept)]\n  return \" \".join(merged + caller)" },
    cfgLoop: { path: "configure", start: 251, code: "gen_header() {\n    local toml=\"$1\"\n    local out=\"$2\"\n    local fmt=\"$3\"\n    local extra=\"$4\"\n    if [ ! -f \"$out\" ] || [ \"$toml\" -nt \"$out\" ] || [ \"$CONFIG_STAMP\" -nt \"$out\" ] || [ \"$SOURCE_DIR/ci/gen_config.py\" -nt \"$out\" ]; then\n        \"$SOURCE_DIR/ci/gen_config.py\" --config \"$toml\" --output \"$out\" --format \"$fmt\" $extra\n    fi\n}\n# gen_config.py reads XLEN from the environment to resolve the XLEN-dependent\n# exprs relocated into VX_types.toml ([memmap]/[vm]).\nexport XLEN\nfor toml in \"$SOURCE_DIR\"/*.toml; do\n    [ -f \"$toml\" ] || continue\n    name=$(basename -- \"$toml\" .toml)\n    extra=\"\"\n    case \"$name\" in\n        VX_types) extra=\"--resolved\" ;;\n        VX_config) [ -n \"$PROFILE\" ] && extra=\"--profile=$PROFILE\" ;;\n    esac\n    gen_header \"$toml\" \"$CURRENT_DIR/hw/$name.vh\" verilog \"$extra\"\n    gen_header \"$toml\" \"$CURRENT_DIR/sw/$name.h\"  cpp     \"$extra\"\ndone" },
    cfgGuard: { path: "configure", start: 256, code: "    if [ ! -f \"$out\" ] || [ \"$toml\" -nt \"$out\" ] || [ \"$CONFIG_STAMP\" -nt \"$out\" ] || [ \"$SOURCE_DIR/ci/gen_config.py\" -nt \"$out\" ]; then\n        \"$SOURCE_DIR/ci/gen_config.py\" --config \"$toml\" --output \"$out\" --format \"$fmt\" $extra\n    fi" },
    cfgCopy: { path: "configure", start: 96, code: "    for pattern in \"${SUBDIRS[@]}\"; do\n        local full_copy=0\n        if [[ \"$pattern\" == !* ]]; then\n            full_copy=1\n            pattern=${pattern:1}\n        fi\n        local source_pattern=\"$source_dir/$pattern\"\n        if [[ \"$pattern\" == \".\" ]]; then\n            source_pattern=$source_dir\n        fi\n        find \"$source_dir\" -type d -path \"$source_pattern\" 2>/dev/null | while read dir; do\n            # Compute the relative path of the directory\n            local rel_path=\"${dir#$source_dir}\"\n            rel_path=\"${rel_path#/}\" # Remove leading slash, if present\n            local full_target_dir=\"$target_dir/$rel_path\"\n\n            # A partially-copied directory gets its build description and\n            # nothing else: the Makefile, every fragment it includes (*.mk --\n            # common.mk, catalog.mk, build.mk, extensions.mk, platforms.mk),\n            # and every template to instantiate. Sources stay in the source\n            # tree and are reached from there. Copying only SOME fragments is\n            # the footgun: an include that resolves in the source tree and\n            # fails in the build tree is invisible until someone runs the\n            # target from build/.\n            if [ $full_copy -eq 1 ]; then\n                copy_and_update \"$dir/*\" \"$full_target_dir\"\n            else\n                copy_and_update \"$dir/Makefile\" \"$full_target_dir\"\n                copy_and_update \"$dir/*.mk\" \"$full_target_dir\"\n                copy_and_update \"$dir/*.in\" \"$full_target_dir\"\n            fi" },
    bbAdd: { path: "ci/blackbox.sh", start: 41, code: "add_option() {\n    if [ -n \"$1\" ]; then\n        echo \"$1 $2\"\n    else\n        echo \"$2\"\n    fi\n}" },
    bbFlags: { path: "ci/blackbox.sh", start: 72, code: "            --driver=*) DRIVER=${i#*=} ;;\n            --profile=*) export PROFILE=${i#*=} ;;\n            --target=*) TARGET=${i#*=} ;;\n            --app=*)    APP=${i#*=} ;;\n            --clusters=*) CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_NUM_CLUSTERS=${i#*=}\") ;;\n            --cores=*)  CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_NUM_CORES=${i#*=}\") ;;\n            --warps=*)  CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_NUM_WARPS=${i#*=}\") ;;\n            --threads=*) CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_NUM_THREADS=${i#*=}\") ;;\n            --l2cache)  CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_L2_ENABLE\") ;;\n            --l3cache)  CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_L3_ENABLE\") ;;\n            --perf=*)   CONFIGS=$(add_option \"$CONFIGS\" \"-DPERF_ENABLE\"); PERF_CLASS=${i#*=} ;;\n            --debug=*)  DEBUG=1; DEBUG_LEVEL=${i#*=} ;;\n            --scope)    SCOPE=1 ;;\n            --vcd)      VCD=1 ;;\n            --saif)     SAIF=1 ;;\n            --vcd_file=*)  VCD_FILE=${i#*=} ;;\n            --saif_file=*) SAIF_FILE=${i#*=} ;;\n            --args=*)   HAS_ARGS=1; ARGS=${i#*=} ;;\n            --np=*)     HAS_NP=1; NP=${i#*=} ;;\n            --log=*)    LOGFILE=${i#*=} ;;\n            --nohup)    TEMPBUILD=1 ;;" },
    bbThreads: { path: "ci/blackbox.sh", start: 79, code: "            --threads=*) CONFIGS=$(add_option \"$CONFIGS\" \"-DVX_CFG_NUM_THREADS=${i#*=}\") ;;" },
    bbRun: { path: "ci/blackbox.sh", start: 153, code: "run_app() {\n    local cmd_opts=\"\"\n    [ $DEBUG -ne 0 ] && cmd_opts=$(add_option \"$cmd_opts\" \"DEBUG=$DEBUG_LEVEL\")\n    # The test target rebuilds the runtime; SCOPE must be propagated here\n    # too, else it relinks libvortex without -DSCOPE and the scope drains\n    # are silently compiled out.\n    [ $SCOPE -eq 1 ] && cmd_opts=$(add_option \"$cmd_opts\" \"SCOPE=1\")\n    # VCD and SAIF must be propagated here too: the test target rebuilds the\n    # model, so without them it is relinked without --trace/--trace-saif and\n    # no waveform or SAIF is written (mirrors the SCOPE note above).\n    [ $VCD -eq 1 ] && cmd_opts=$(add_option \"$cmd_opts\" \"VCD=1\")\n    [ $SAIF -eq 1 ] && cmd_opts=$(add_option \"$cmd_opts\" \"SAIF=1\")\n    [ -n \"$TARGET\" ] && cmd_opts=$(add_option \"$cmd_opts\" \"TARGET=$TARGET\")\n    [ $TEMPBUILD -eq 1 ] && cmd_opts=$(add_option \"$cmd_opts\" \"VORTEX_RT_LIB=\\\"$TEMPDIR\\\"\")\n    [ $HAS_ARGS -eq 1 ] && cmd_opts=$(add_option \"$cmd_opts\" \"OPTS=\\\"$ARGS\\\"\")\n    [ -n \"$CONFIGS\" ] && cmd_opts=$(add_option \"$cmd_opts\" \"CONFIGS=\\\"$CONFIGS\\\"\")\n    cmd_opts=$(add_option \"$cmd_opts\" \"make -C \\\"$APP_PATH\\\" run-$DRIVER\")\n    [ $DEBUG -ne 0 ] && cmd_opts=$(add_option \"$cmd_opts\" \"> $LOGFILE 2>&1\")\n    echo \"Running: $cmd_opts\"\n    eval \"$cmd_opts\"" },
    simxCfg: { path: "sim/simx/Makefile", start: 26, code: "CXXFLAGS += -DVX_CFG_XLEN=$(XLEN) -DVX_CFG_XLEN_$(XLEN)\nCXXFLAGS += $(CONFIGS)" },
    simxStamp: { path: "sim/simx/Makefile", start: 258, code: "# updates the timestamp when flags changed.\n$(CONFIG_FILE): force\n\t@mkdir -p $(@D)\n\t@printf '%s\\n' \"$(CXXFLAGS)\" > $@.tmp\n\t@if ! cmp -s $@.tmp $@; then \\\n\t  mv $@.tmp $@; \\\n\telse \\\n\t  rm $@.tmp; \\\n\tfi" },
    commonStamp: { path: "tests/regression/common.mk", start: 176, code: "# Force rebuild when CONFIGS (defines) change between runs.\n# PID-suffixed tmp + tolerate concurrent invocations across test\n# Makefiles + blackbox.sh-driven runtime builds (mv -f).\n$(CONFIG_STAMP): FORCE\n\t@TMP=$@.tmp.$$$$ ; \\\n\t printf '%s\\n' '$(VX_CFLAGS)' '$(CXXFLAGS)' '$(LDFLAGS)' > $$TMP ; \\\n\t if ! cmp -s $$TMP $@ 2>/dev/null; then \\\n\t   mv -f $$TMP $@ ; \\\n\t else \\\n\t   rm -f $$TMP ; \\\n\t fi\nFORCE:" },
    commonRun: { path: "tests/regression/common.mk", start: 238, code: "# The runtime for one driver, built with the CONFIGS this app resolved, so a\n# caller that builds ahead of the run builds the model the run will use.\nruntime-%:\n\t$(RUNTIME_ARGS) $(MAKE) -C $(VORTEX_RT_SRC)/$* DESTDIR=$(VORTEX_RT_LIB)\n\nrun-simx: $(PROJECT) kernel.vxbin\n\t$(RUNTIME_ARGS) $(MAKE) -C $(VORTEX_RT_SRC)/simx DESTDIR=$(VORTEX_RT_LIB)\n\tLD_LIBRARY_PATH=$(VORTEX_RT_LIB):$(LD_LIBRARY_PATH) VORTEX_DRIVER=simx ./$(PROJECT) $(OPTS)" },
    cfgMk: { path: "config.mk.in", start: 67, code: "# Hardware profile (profiles/<name>.json), folded into CONFIGS once here so every\n# flow that includes config.mk builds the same machine. Explicit -D flags in\n# CONFIGS win over the profile.\nPROFILE ?= @PROFILE@\nifneq ($(strip $(PROFILE)),)\nPROFILE_CONFIGS := $(shell python3 $(VORTEX_HOME)/ci/gen_config.py --config=$(VORTEX_HOME)/VX_config.toml --profile=$(PROFILE) --xlen=$(XLEN) --merge-configs --cflags='$(CONFIGS)')\nifneq ($(.SHELLSTATUS),0)\n$(error invalid hardware profile '$(PROFILE)')\nendif\n# A Makefile that includes this one appends its own -D flags to CONFIGS, and an\n# override would silently drop them. A command-line CONFIGS, or one the\n# including Makefile already overrode, ignores a plain assignment, so those take\n# the override.\nifneq ($(filter command line override,$(origin CONFIGS)),)\noverride CONFIGS := $(PROFILE_CONFIGS)\nelse\nCONFIGS := $(PROFILE_CONFIGS)\nendif\nendif" },
    simxKmu: { path: "sim/simx/processor.cpp", start: 89, code: "  static_assert(VX_CFG_KMU_LINK_LATENCY >= 1, \"the control link needs a registered delay\");\n  constexpr uint32_t ctrl_link_extra = VX_CFG_KMU_LINK_LATENCY - 1;" },
    kmuCredits: { path: "sim/simx/kmu/kmu.h", start: 59, code: "  static constexpr uint32_t LAUNCH_CREDITS = VX_CFG_KMU_LAUNCH_CREDITS;" },
  };
})();

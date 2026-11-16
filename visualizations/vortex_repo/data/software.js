/* Data for the Software stack page (owner: H). Hand-written prose; the four code excerpts
   (@@ markers in the template) were copied verbatim from the vortex tree by a script, so
   line numbers are real. Source tree: vortex @ 532d749.

   RULE SET for the two small simulators on the page (everything else is static)
   --------------------------------------------------------------------------------
   Launch parameters + threadIdx map (js/pages/software.js, "launchPlan")
   L1. T = NUM_THREADS and W = NUM_WARPS come from the device (CP caps window), not from a header
       {{sw/runtime/common/runtime_helpers.cpp:28-32}} {{sw/runtime/common/device.cpp:1238}}.
   L2. Occupancy helper: ndim == 1 -> block = (T*W, 1, 1); otherwise block = (T, W, 1);
       grid[i] = ceil(global[i] / block[i])  {{sw/runtime/common/runtime_helpers.cpp:39-52}}.
   L3. sgemm refuses to run unless size % block[0] == 0 and size % block[1] == 0
       {{tests/regression/sgemm/main.cpp:86-90}}.
   L4. The runtime builds the KMU descriptor: eff_block = block (axes below ndim, else 1);
       block_size = product; warp_step_x = T % b0; warp_step_y = (T / b0) % b1 (ndim >= 2);
       warp_step_z = (T / (b0 * b1)) % b2 (ndim >= 3)  {{sw/runtime/common/queue.cpp:399-410}}.
   L5. It writes 20 KMU DCRs (4 PC/entry, 2 arg, 3 block, 3 grid, lmem, block_size, 3 warp_step,
       3 cluster) and then pulses the launch  {{sw/runtime/common/queue.cpp:452-477}}.
   L6. A CTA has cta_size = ceil(block_size / T) warps  {{sim/simx/cta_dispatcher.cpp:195}}.
   L7. Warp k starts with thread_idx = the value after k advances of the 3-D counter
       {{sim/simx/cta_dispatcher.cpp:339-347}}, and has min(remaining, T) active lanes
       {{sim/simx/cta_dispatcher.cpp:333-337}}.
   L8. Lane t of that warp reads threadIdx via the CSR rule
       x = ti0 + t; y = ti1 + floor(x / b0); z = ti2 + floor(y / b1); then x %= b0, y %= b1
       {{sim/simx/csr_unit.cpp:95-110}}.
   Modeling simplification: the page uses 1-D and 2-D launches only, cluster_dim = 1, and ignores
   the CTA-to-core assignment (that is the KMU; see the launch page).

   Queue and event timeline (js/pages/software.js, "queueSim")
   Q1. One worker per queue takes commands strictly in FIFO order {{sw/runtime/common/queue.cpp:69-78}}.
   Q2. Before a command runs, the worker blocks on every event in its wait list {{sw/runtime/common/queue.cpp:84-87}}.
   Q3. The command then runs on that same worker; its completion event is set to 1 when it returns
       {{sw/runtime/common/queue.cpp:97-110}} {{sw/runtime/common/event.cpp:45}}.
   Q4. All queues of a device append to the one CP ring, so device-side work from different queues
       cannot overlap {{sw/runtime/common/device.cpp:621}}; a worker returns only after its command has
       retired {{sw/runtime/common/device.cpp:739}}.
   Modeling simplifications: each command is one block of abstract time units on the ring; when
   two workers are ready at the same time the lower queue index goes first; real durations are host
   wall-clock and depend on the machine. A "hazard" is flagged when the device work would run out of
   the order the data dependence needs (it is not detected by the runtime). */
window.VX.data.software = {

  // ---------- verbatim sources ----------
  MAIN: { path: 'tests/regression/sgemm/main.cpp', start: 1, code: "// Copyright \u00a9 2019-2023\n//\n// Licensed under the Apache License, Version 2.0 (the \"License\");\n// you may not use this file except in compliance with the License.\n// You may obtain a copy of the License at\n// http://www.apache.org/licenses/LICENSE-2.0\n\n// sgemm \u2014 vortex2.h-native regression test.\n//\n// 3 fire-and-forget uploads (A, B, args) + 1 launch + 1 read gated on\n// launch + 1 trailing wait. The per-queue worker thread serializes\n// everything in FIFO order.\n\n#include <vortex2.h>\n#include \"common.h\"\n\n#include <chrono>\n#include <cmath>\n#include <cstdint>\n#include <cstdio>\n#include <cstdlib>\n#include <iostream>\n#include <unistd.h>\n#include <vector>\n\n#define CHECK(expr) do { \\\n    vx_result_t _r = (expr); \\\n    if (_r != VX_SUCCESS) { \\\n        std::fprintf(stderr, \"FAIL %s:%d: '%s' returned %s\\n\", \\\n                     __FILE__, __LINE__, #expr, vx_result_string(_r)); \\\n        std::exit(1); \\\n    } \\\n} while (0)\n\nnamespace {\nconst char* kernel_file = \"kernel.vxbin\";\nuint32_t    size        = 64;\n\nvoid parse_args(int argc, char** argv) {\n    int c;\n    while ((c = getopt(argc, argv, \"n:k:h\")) != -1) {\n        switch (c) {\n            case 'n': size        = std::atoi(optarg); break;\n            case 'k': kernel_file = optarg;            break;\n            default:\n                std::cout << \"Usage: [-k kernel] [-n size] [-h]\" << std::endl;\n                std::exit(c == 'h' ? 0 : -1);\n        }\n    }\n}\n\nbool float_eq(float a, float b) {\n    union fi { float f; int32_t i; };\n    fi fa{a}, fb{b};\n    return std::abs(fa.i - fb.i) <= 6;\n}\n\nvoid matmul_cpu(TYPE* out, const TYPE* A, const TYPE* B, uint32_t n) {\n    for (uint32_t r = 0; r < n; ++r)\n        for (uint32_t c = 0; c < n; ++c) {\n            TYPE s(0);\n            for (uint32_t e = 0; e < n; ++e) s += A[r*n + e] * B[e*n + c];\n            out[r*n + c] = s;\n        }\n}\n} // namespace\n\nint main(int argc, char** argv) {\n    parse_args(argc, argv);\n    std::srand(50);\n\n    const uint32_t size_sq  = size * size;\n    const uint64_t buf_size = size_sq * sizeof(TYPE);\n    std::cout << \"sgemm vortex2: \" << size << \"x\" << size << std::endl;\n\n    vx_device_h dev = nullptr;\n    CHECK(vx_device_open(0, &dev));\n\n    vx_queue_info_t qi = { sizeof(qi), nullptr, VX_QUEUE_PRIORITY_NORMAL, 0 };\n    vx_queue_h q = nullptr;\n    CHECK(vx_queue_create(dev, &qi, &q));\n\n    const uint32_t global_dim[2] = {size, size};\n    uint32_t grid[2], block[2];\n    CHECK(vx_device_max_occupancy_grid(dev, 2, global_dim, grid, block));\n    if ((size % block[0]) || (size % block[1])) {\n        std::cerr << \"matrix size \" << size << \" must divide block \"\n                  << block[0] << \"x\" << block[1] << std::endl;\n        return -1;\n    }\n\n    vx_buffer_h A_buf=nullptr, B_buf=nullptr, C_buf=nullptr;\n    CHECK(vx_buffer_create(dev, buf_size, VX_MEM_READ,  &A_buf));\n    CHECK(vx_buffer_create(dev, buf_size, VX_MEM_READ,  &B_buf));\n    CHECK(vx_buffer_create(dev, buf_size, VX_MEM_WRITE, &C_buf));\n\n    vx_module_h mod = nullptr;\n    vx_kernel_h kern = nullptr;\n    CHECK(vx_module_load_file(dev, kernel_file, &mod));\n    CHECK(vx_module_get_kernel(mod, \"main\", &kern));\n\n    kernel_arg_t kernel_arg{};\n    kernel_arg.size = size;\n    CHECK(vx_buffer_address(A_buf, &kernel_arg.A_addr));\n    CHECK(vx_buffer_address(B_buf, &kernel_arg.B_addr));\n    CHECK(vx_buffer_address(C_buf, &kernel_arg.C_addr));\n\n    std::vector<TYPE> h_A(size_sq), h_B(size_sq), h_C(size_sq);\n    for (uint32_t i = 0; i < size_sq; ++i) {\n        h_A[i] = static_cast<TYPE>(std::rand()) / RAND_MAX;\n        h_B[i] = static_cast<TYPE>(std::rand()) / RAND_MAX;\n    }\n\n    auto t0 = std::chrono::high_resolution_clock::now();\n\n    CHECK(vx_enqueue_write(q, A_buf, 0, h_A.data(), buf_size, 0,nullptr,nullptr));\n    CHECK(vx_enqueue_write(q, B_buf, 0, h_B.data(), buf_size, 0,nullptr,nullptr));\n\n    vx_launch_info_t li{};\n    li.struct_size = sizeof(li);\n    li.kernel      = kern;\n    li.args_host   = &kernel_arg;\n    li.args_size   = sizeof(kernel_arg);\n    li.ndim        = 2;\n    li.grid_dim[0] = grid[0];  li.grid_dim[1] = grid[1];\n    li.block_dim[0]= block[0]; li.block_dim[1]= block[1];\n\n    vx_event_h launch_ev=nullptr, read_ev=nullptr;\n    CHECK(vx_enqueue_launch(q, &li, 0, nullptr, &launch_ev));\n    CHECK(vx_enqueue_read(q, h_C.data(), C_buf, 0, buf_size,\n                          1, &launch_ev, &read_ev));\n    CHECK(vx_event_wait_value(read_ev, 1, VX_TIMEOUT_INFINITE));\n    auto t1 = std::chrono::high_resolution_clock::now();\n    std::printf(\"Elapsed: %ld ms\\n\",\n        (long)std::chrono::duration_cast<std::chrono::milliseconds>(t1-t0).count());\n\n    int errors = 0;\n    std::vector<TYPE> h_ref(size_sq);\n    matmul_cpu(h_ref.data(), h_A.data(), h_B.data(), size);\n    for (uint32_t i = 0; i < size_sq; ++i) {\n        if (!float_eq(h_C[i], h_ref[i])) {\n            if (errors < 16)\n                std::printf(\"*** [%u] expected=%f actual=%f\\n\", i, h_ref[i], h_C[i]);\n            ++errors;\n        }\n    }\n\n    vx_event_release(read_ev);\n    vx_event_release(launch_ev);\n    vx_buffer_release(C_buf);\n    vx_buffer_release(B_buf);\n    vx_buffer_release(A_buf);\n    vx_kernel_release(kern);\n    vx_module_release(mod);\n    vx_queue_release(q);\n    vx_device_dump_perf(dev, stdout);\n    vx_device_release(dev);\n\n    if (errors) {\n        std::cout << \"Found \" << errors << \" errors!\\nFAILED!\" << std::endl;\n        return errors != 0;\n    }\n    std::cout << \"PASSED!\" << std::endl;\n    return 0;\n}" },
  KERNEL: { path: 'tests/regression/sgemm/kernel.cpp', start: 1, code: "#include <vx_spawn2.h>\n#include \"common.h\"\n\n__kernel void kernel_main(kernel_arg_t* __UNIFORM__ arg) {\n\tauto A = reinterpret_cast<TYPE*>(arg->A_addr);\n\tauto B = reinterpret_cast<TYPE*>(arg->B_addr);\n\tauto C = reinterpret_cast<TYPE*>(arg->C_addr);\n    size_t size = arg->size;\n\n    int col = blockIdx.x * blockDim.x + threadIdx.x;\n    int row = blockIdx.y * blockDim.y + threadIdx.y;\n\n    TYPE sum(0);\n#ifdef VX_CFG_EXT_LDST_WIDE_ENABLE\n    static_assert(__is_same(TYPE, float), \"the wide loads read float words\");\n    const TYPE* a_row = A + row * size;\n    const TYPE* b_col = B + col;\n    size_t e = 0;\n    for (; e + 8 <= size; e += 8) {\n        vx_float4 a0 = vx_flw_q<24>(a_row + e);\n        vx_float4 a1 = vx_flw_q<28, 16>(a_row + e);\n        #pragma unroll\n        for (int k = 0; k < 4; ++k) {\n            sum += a0[k] * *b_col;\n            b_col += size;\n        }\n        #pragma unroll\n        for (int k = 0; k < 4; ++k) {\n            sum += a1[k] * *b_col;\n            b_col += size;\n        }\n    }\n    for (; e < size; ++e) {\n        sum += a_row[e] * *b_col;\n        b_col += size;\n    }\n#else\n    #pragma unroll 8\n    for (size_t e = 0; e < size; ++e) {\n        sum += A[row * size + e] * B[e * size + col];\n    }\n#endif\n\n    C[row * size + col] = sum;\n}" },
  STUB: { path: 'sw/runtime/stub/vortex.cpp', start: 49, code: "vx_result_t dispatcher_get_callbacks(const callbacks_t** out) {\n    if (!out) return VX_ERR_INVALID_VALUE;\n\n    if (g_backend_lib != nullptr) {\n        *out = &g_backend_cb;\n        return VX_SUCCESS;\n    }\n\n    const char* drv = std::getenv(\"VORTEX_DRIVER\");\n    if (drv == nullptr) drv = \"simx\";   // default backend\n    std::string lib = std::string(\"libvortex-\") + drv + \".so\";\n\n    void* h = dlopen(lib.c_str(), RTLD_LAZY);\n    if (h == nullptr) {\n        std::cerr << \"vortex: cannot open backend library '\" << lib\n                  << \"': \" << dlerror() << std::endl;\n        return VX_ERR_DEVICE_LOST;\n    }\n\n    using vx_dev_init_t = int (*)(callbacks_t*);\n    auto init = reinterpret_cast<vx_dev_init_t>(dlsym(h, \"vx_dev_init\"));\n    if (init == nullptr) {\n        std::cerr << \"vortex: backend library '\" << lib\n                  << \"' is missing vx_dev_init: \" << dlerror() << std::endl;\n        dlclose(h);\n        return VX_ERR_DEVICE_LOST;\n    }\n\n    if (init(&g_backend_cb) != 0) {\n        std::cerr << \"vortex: vx_dev_init failed in '\" << lib << \"'\"\n                  << std::endl;\n        dlclose(h);\n        return VX_ERR_DEVICE_LOST;\n    }\n\n    g_backend_lib = h;\n    *out = &g_backend_cb;\n    return VX_SUCCESS;\n}" },
  START_S: { path: 'sw/kernel/src/vx_start.S', start: 94, code: "  # set stack pointer register\n  LOAD_IMMEDIATE64(sp, VX_MEM_STACK_BASE_ADDR)\n  csrr  t0, VX_CSR_MHARTID\n  sll   t1, t0, VX_MEM_STACK_LOG2_SIZE\n  sub   sp, sp, t1\n#ifdef NEED_TLS\n  # set thread pointer register: each hart gets its own TLS image in the\n  # address space after the BSS region. The image spans .tdata + .tbss,\n  # so the per-hart stride is __tls_block_size (= __tbss_offset +\n  # __tbss_size), not __tbss_size alone \u2014 otherwise adjacent harts' TLS\n  # images overlap by __tbss_offset bytes. __tls_block_size is a small\n  # absolute linker symbol; address it with lui+addi rather than `la`,\n  # whose medany PC-relative expansion overflows on RV64.\n  lui   t1, %hi(__tls_block_size)\n  addi  t1, t1, %lo(__tls_block_size)\n  mul   t0, t0, t1\n  la    tp, _end\n  add   tp, tp, t0\n  # initialize TLS for all warps\n  call  __init_tls\n#endif\n#ifdef NEED_INITFINI\n  # run global initialization functions\n  call  __libc_init_array\n#endif\n  # Per-CTA dispatch window: the scheduler re-enters here for each new CTA on\n  # this warp slot by rewinding PC over this exact 5-instruction (20-byte)\n  # block. Read the kernel entry and kargs pointer from their CSRs (both\n  # re-supplied per CTA by the KMU), then call.\n  csrr  s11, VX_CSR_CTA_ENTRY\n  csrr  a0, VX_CSR_MSCRATCH\n  # temporarily disable RVC to force a 4-byte call \u2014 the only compressible\n  # instruction in the window; the csrr/wsync/tmc are always 4 bytes.\n  .option push\n  .option norvc\n  jalr  ra, s11\n  .option pop\n  # drain all pending instruction this warp issued before retiring warp\n  .insn r RISCV_CUSTOM0, 7, 0, x0, x0, x0  # wsync\n  # shutdown warp.\n  .insn r RISCV_CUSTOM0, 0, 0, x0, x0, x0  # tmc x0" },

  // ---------- sgemm walkthrough: one entry per group of lines ----------
  // fields: lines [a,b], title, tag (pill), layer, creates, trace (rich list), device (what reaches the device), body, refs, link
  walk: {
    main: [
      { id: 'inc', lines: [14, 15], title: 'Includes', tag: 'header', layer: 'app',
        body: '`<vortex2.h>` is the whole public host API. It is deliberately self-contained: it includes only standard C headers, never `VX_config.h`, so hardware parameters must be queried at run time ({{sw/runtime/include/vortex2.h:33-36|header comment}}). `common.h` is the test\'s own header, shared with `kernel.cpp`: it defines `TYPE` (float by default) and the `kernel_arg_t` struct that carries the buffer addresses ({{tests/regression/sgemm/common.h:8-13}}).',
        refs: ['tests/regression/sgemm/common.h:4-6'] },
      { id: 'check', lines: [26, 33], title: 'CHECK macro', tag: 'error handling', layer: 'app',
        body: 'Every `vx_*` call returns a `vx_result_t`, with `VX_SUCCESS` = 0 ({{sw/runtime/include/vortex2.h:139|enum}}). `vx_result_string` turns the code into its name ({{sw/runtime/common/result.cpp:10}}). Errors inside a queue are asynchronous: the first failure is remembered and later commands are skipped until `vx_queue_finish` reports it ({{sw/runtime/common/queue.cpp:100-103|async_error_}}). This test does not call `vx_queue_finish`; it waits on an event instead.',
        link: ['#/software/driver', 'A wrong `VORTEX_DRIVER` fails here, at `vx_device_open`'] },
      { id: 'defaults', lines: [35, 50], title: 'Defaults and arguments', tag: 'host only', layer: 'app',
        body: '`kernel.vxbin` is the file the test Makefile builds from `kernel.cpp`: `kernel.vxbin: kernel.elf` runs `vxbin.py` ({{tests/regression/common.mk:192-193}}). See [Kernel binaries](#/software/vxbin). `-n` sets the matrix size (default 64) and `-k` names another binary.' },
      { id: 'setup', lines: [68, 74], title: 'Sizes (host only)', tag: 'host only', layer: 'app',
        body: 'The fixed seed (`srand(50)`) makes runs repeatable. For the default `size = 64` each matrix is 64 x 64 x 4 B = 16 KiB. Nothing in these lines touches the runtime.' },
      { id: 'open', lines: [76, 77], title: 'vx_device_open', tag: 'device', layer: 'runtime',
        creates: 'a `vx::Device` (refcount 1) that owns the CP ring, the device-memory allocator and the capability cache.',
        trace: [
          '`vx_device_open` is a C wrapper in {{sw/runtime/common/device.cpp:1426}}; it calls `Device::open` {{sw/runtime/common/device.cpp:227}}. Only index 0 exists: one device per backend ({{sw/runtime/common/device.cpp:229}}).',
          '`Device::open` calls `dispatcher_get_callbacks` ({{sw/runtime/common/device.cpp:232}}), which is where `$VORTEX_DRIVER` is read and `libvortex-simx.so` is `dlopen`ed ([details](#/software/driver)).',
          '`cb->dev_open` ({{sw/runtime/common/device.cpp:236}}) runs the backend. In the simx backend this does `new vx_device()`, whose members are a `RAM`, a SimX `Processor` and a `CommandProcessor` ({{sw/runtime/simx/vortex.cpp:46-54}}, {{sw/runtime/simx/vortex.cpp:222-225|members}}).',
          '`cp_init` ({{sw/runtime/common/device.cpp:274}}) sets up the command ring: three CP-visible host allocations ({{sw/runtime/common/device.cpp:307}}) and nine register writes that program queue 0 and enable the CP ({{sw/runtime/common/device.cpp:332-340}}).',
          'It reads `CP_DEV_CAPS` to learn whether the device has an MMU and supports draw and QMD launches ({{sw/runtime/common/device.cpp:364}}), asks for the core count ({{sw/runtime/common/device.cpp:386}}), zeroes the printf ring through the CP ({{sw/runtime/common/device.cpp:426}}) and pre-allocates 32 args slots ({{sw/runtime/common/device.cpp:492-496}}).',
        ],
        device: 'Register accesses only, plus a couple of `CMD_MEM_WRITE`s. In SimX each register write is `CommandProcessor::mmio_write` followed by a bounded burst of CP ticks ({{sw/runtime/simx/vortex.cpp:75-79}}). No kernel runs and no SimX cycles are spent.',
        link: ['#/practice', 'What a SimX run does and prints'] },
      { id: 'queue', lines: [79, 81], title: 'vx_queue_create', tag: 'queue', layer: 'runtime',
        creates: 'a `vx::Queue` and one `std::thread` that runs its worker loop.',
        trace: [
          '{{sw/runtime/common/queue.cpp:1305|vx_queue_create}} validates `struct_size` (a too-small struct is `VX_ERR_INVALID_INFO`, {{sw/runtime/common/queue.cpp:55}}) and calls `Queue::create` {{sw/runtime/common/queue.cpp:47}}.',
          'The constructor retains the device, registers the queue and starts the worker thread ({{sw/runtime/common/queue.cpp:22-29}}).',
          'The worker sleeps on a condition variable until a command arrives, then runs commands one at a time in FIFO order ({{sw/runtime/common/queue.cpp:69-78}}).',
        ],
        device: 'Nothing. Creating a queue sends no CP command. The queue is a host-side object; the device has one CP ring that every queue shares ([object model](#/software/objects)).' },
      { id: 'occ', lines: [83, 90], title: 'vx_device_max_occupancy_grid', tag: 'helper', layer: 'runtime',
        creates: 'nothing. It is a pure helper in `runtime_helpers.cpp` that calls only public API.',
        trace: [
          'It asks the device for `NUM_THREADS` and `NUM_WARPS` with `vx_device_query` ({{sw/runtime/common/runtime_helpers.cpp:28-32}}). The first query reads the capability words from the CP register file and caches them ({{sw/runtime/common/device.cpp:1238|Device::query_caps}}, {{sw/runtime/common/device.cpp:1248|load_caps}}).',
          'For two dimensions it picks `block = (NUM_THREADS, NUM_WARPS)`: one block fills one core. For one dimension the warp count is folded onto axis 0 ({{sw/runtime/common/runtime_helpers.cpp:39-48}}). `grid[i] = ceil(global[i] / block[i])` ({{sw/runtime/common/runtime_helpers.cpp:49-52}}).',
          'Back in `main`, sgemm rejects sizes that do not divide the block; the kernel has no bounds check ({{tests/regression/sgemm/main.cpp:86-90}}).',
        ],
        device: 'Register reads on the first query only. With the default 4 warps x 4 threads, `size = 64` gives `block = 4 x 4` and `grid = 16 x 16` = 256 CTAs.',
        link: ['#/software/device', 'Try other sizes in the launch-parameter calculator'] },
      { id: 'bufs', lines: [92, 95], title: 'vx_buffer_create (x3)', tag: 'buffer', layer: 'runtime',
        creates: 'a `vx::Buffer` that records a device address, size and flags, and holds a reference on the device.',
        trace: [
          '{{sw/runtime/common/buffer.cpp:133|vx_buffer_create}} calls `Buffer::create` {{sw/runtime/common/buffer.cpp:33}}, which calls `Device::mem_alloc` {{sw/runtime/common/device.cpp:1116}}.',
          '`mem_alloc` rounds the size up to a cache line (a page when virtual memory is on, {{sw/runtime/common/device.cpp:1132}}) and takes an address from `global_mem_`, a `MemoryAllocator` that lives in the host process ({{sw/runtime/common/device.cpp:1143}}).',
          '`VX_MEM_READ` and `VX_MEM_WRITE` are not enforced: `Buffer::access` says permissions are not tracked ({{sw/runtime/common/buffer.cpp:52-56}}). They only become page-table permissions when virtual memory is enabled ({{sw/runtime/common/vm.cpp:30-35}}); it is off by default ({{VX_config.toml:22}}).',
        ],
        device: 'Nothing. The allocator is pure bookkeeping in the host process, so the memory is not zeroed or even touched. The data arrives later, through the queue.' },
      { id: 'module', lines: [97, 100], title: 'vx_module_load_file, vx_module_get_kernel', tag: 'module', layer: 'runtime',
        creates: 'a `vx::Module` that owns a reserved image buffer and a name-to-PC table, then a `vx::Kernel` that holds one PC and a reference on its module.',
        trace: [
          '`vx_module_load_file` reads the whole file ({{sw/runtime/common/module.cpp:55-68}}) and calls `Module::load_bytes` {{sw/runtime/common/module.cpp:70}}.',
          'It reads the 16-byte header, `min_vma` and `max_vma` ({{sw/runtime/common/module.cpp:75-78}}), then looks at the last 8 bytes for the `VXSYMTAB` magic ({{sw/runtime/common/module.cpp:82-111}}).',
          'It reserves exactly `[min_vma, max_vma)` on the device with `Buffer::reserve` ({{sw/runtime/common/module.cpp:119}}): the image has to live at the address it was linked for. Then it writes the image to the device with `dev_write` and zero-fills the BSS ({{sw/runtime/common/module.cpp:134-139}}). This call is synchronous; no queue is needed.',
          '`vx_module_get_kernel("main")` finds the name in the table and creates a `Kernel` with that PC ({{sw/runtime/common/module.cpp:176-199}}). The kernel source defines `kernel_main`; `vxbin.py` exports it under the name `main` ({{sw/kernel/scripts/vxbin.py:86-87}}).',
        ],
        device: 'The image is written to device memory by `CMD_MEM_WRITE` through the CP DMA (staged through CP-visible host memory, {{sw/runtime/common/device.cpp:1033}}). In SimX that is a `memcpy` into the simulator\'s RAM.',
        link: ['#/software/vxbin', 'The `.vxbin` layout'] },
      { id: 'args', lines: [102, 106], title: 'kernel_arg_t and vx_buffer_address', tag: 'arguments', layer: 'runtime',
        creates: 'nothing on the device. `kernel_arg` is a plain host struct.',
        trace: [
          '`vx_buffer_address` ({{sw/runtime/common/buffer.cpp:170}}) returns the buffer\'s device address, the same number the allocator handed out.',
          'The addresses are stored as `uint64_t` ({{tests/regression/sgemm/common.h:10-12}}) so the same struct works for 32-bit and 64-bit devices. The kernel casts them straight back to pointers ([kernel.cpp](#/software/sgemm), lines 5-7). This is the [[uva|raw-pointer argument]] model: no argument buffer object, no per-argument setter.',
        ],
        device: 'Nothing yet. The struct is copied into the launch command at line 129 and staged on the device then.' },
      { id: 'hostdata', lines: [108, 112], title: 'Host input data', tag: 'host only', layer: 'app',
        body: 'Fills `h_A` and `h_B` with random floats on the host. The data is not on the device yet.' },
      { id: 'write', lines: [114, 117], title: 'vx_enqueue_write (x2)', tag: 'queue', layer: 'runtime',
        creates: 'a `Command` in the queue FIFO and its completion event (dropped here because `out_event` is null).',
        trace: [
          '{{sw/runtime/common/queue.cpp:1397|vx_enqueue_write}} calls `Queue::enqueue_write` {{sw/runtime/common/queue.cpp:195}}. It checks the range, retains the destination buffer, and wraps the work in a lambda ({{sw/runtime/common/queue.cpp:203-218}}).',
          '`Queue::enqueue` ({{sw/runtime/common/queue.cpp:121}}) retains the wait events, allocates the completion event with counter 0, pushes the command and wakes the worker. The caller gets control back immediately.',
          'On the worker thread the lambda calls `cp_submit_mem_write` ({{sw/runtime/common/queue.cpp:212}}, {{sw/runtime/common/device.cpp:1033}}): allocate a CP-visible staging buffer (at most 64 MiB per chunk), `memcpy` the host data into it, then append one `CMD_MEM_WRITE` whose operands are the device destination and the staging address ({{sw/runtime/common/device.cpp:1010-1025}}).',
          '`cp_submit_cl_` ({{sw/runtime/common/device.cpp:689}}) writes that 64-byte command into the ring, writes `Q_TAIL` (the doorbell) and polls `Q_SEQNUM` until the CP has retired it ({{sw/runtime/common/device.cpp:718-724}}, {{sw/runtime/common/device.cpp:739}}).',
        ],
        device: 'One `CMD_MEM_WRITE` per upload. In SimX the CP model executes it with its `dram_write` hook, which is a `memcpy` into `RAM` ({{sw/runtime/simx/vortex.cpp:163-176}}).',
        body: '**Pitfall:** the runtime does not copy the host data at enqueue time. The lambda reads `host` when the worker runs it ({{sw/runtime/common/queue.cpp:206-215}}), so `h_A` and `h_B` must stay alive until the event completes. The launch is different: it copies its args blob up front ({{sw/runtime/common/queue.cpp:300-307}}). The file header comment says "3 uploads (A, B, args)"; today only A and B are uploads from the app, and the runtime stages the args itself.' },
      { id: 'li', lines: [119, 126], title: 'vx_launch_info_t', tag: 'launch', layer: 'runtime',
        creates: 'nothing; it is a plain struct on the host stack.',
        body: '`struct_size` lets the API grow without breaking old callers. `kernel` is the handle from `vx_module_get_kernel`. `args_host` and `args_size` give the host blob that the runtime will copy ({{sw/runtime/include/vortex2.h:184-207|struct}}). `ndim`, `grid_dim` and `block_dim` describe the grid. `lmem_size` and `cluster_dim` are left at 0: a zero cluster dimension is treated as 1 ({{sw/runtime/common/queue.cpp:326-328}}).' },
      { id: 'launch', lines: [128, 129], title: 'vx_enqueue_launch', tag: 'launch', layer: 'control',
        creates: 'a launch `Command` and the event `launch_ev`.',
        trace: [
          '{{sw/runtime/common/queue.cpp:1342|vx_enqueue_launch}} calls `Queue::enqueue_launch` {{sw/runtime/common/queue.cpp:281}}. On the caller thread it checks `struct_size`, `ndim`, that the grid divides the cluster dimension, that the block fits `NUM_WARPS x NUM_THREADS`, and that local memory fits ({{sw/runtime/common/queue.cpp:285-368}}). It retains the kernel and copies the args blob.',
          'On the worker it computes `block_size` and the three `warp_step` values ({{sw/runtime/common/queue.cpp:399-410}}), borrows a 4 KiB [[args-slot|args slot]] and writes the blob into device memory ({{sw/runtime/common/queue.cpp:418-433}}, {{sw/runtime/common/device.cpp:184}}).',
          'It then submits 20 `CMD_DCR_WRITE`s: startup PC, kernel entry, args pointer, block and grid dimensions, local-memory size, block size, warp steps and cluster dimensions ({{sw/runtime/common/queue.cpp:452-477}}). Each write is its own ring command with its own doorbell and poll ({{sw/runtime/common/device.cpp:832}}).',
          '`cp_submit_launch` ({{sw/runtime/common/device.cpp:867}}) appends `CMD_LAUNCH` and polls until it retires. The CP retires it only after the device signals done, so the worker is blocked for the whole kernel ({{sw/runtime/common/queue.cpp:481-487}}). Afterwards it drains the kernel\'s printf rings ({{sw/runtime/common/device.cpp:1290|drain_cout}}).',
        ],
        device: 'In SimX the CP turns each `CMD_DCR_WRITE` into `Processor::dcr_write`, which routes KMU addresses to `Kmu::dcr_write` ({{sw/runtime/simx/vortex.cpp:196-202}}, {{sim/simx/processor.cpp:504-509}}). `CMD_LAUNCH` calls `vortex_start`, which runs `Processor::run()` on an `std::async` thread; the CP waits for `busy` to rise and then fall ({{sw/runtime/simx/vortex.cpp:210-216}}, {{sim/common/cmd_processor.cpp:404-420}}).',
        body: 'What the KMU does with those DCRs (grid walk, credits, per-core lanes) is on the [kernel launch page](#/launch). Nothing in this runtime code decides which core gets which CTA.',
        link: ['#/launch', 'Kernel launch, end to end'] },
      { id: 'read', lines: [130, 131], title: 'vx_enqueue_read with a wait list', tag: 'queue', layer: 'runtime',
        creates: 'a read `Command` and the event `read_ev`; the command holds a reference on `launch_ev` until it has waited on it.',
        trace: [
          '{{sw/runtime/common/queue.cpp:1386|vx_enqueue_read}} calls `Queue::enqueue_read` {{sw/runtime/common/queue.cpp:224}}. The wait list is retained by `Queue::enqueue` so the caller may release `launch_ev` right away ({{sw/runtime/common/queue.cpp:125-134}}).',
          'The worker blocks on `launch_ev` before running the read ({{sw/runtime/common/queue.cpp:84-87}}). On this single queue the wait is redundant, because the FIFO already orders the read behind the launch. It becomes necessary when the read is on a different queue ([try it](#/software/objects)).',
          '`cp_submit_mem_read` ({{sw/runtime/common/device.cpp:1063}}) has the CP DMA the buffer into a staging region, then copies it into `h_C`.',
          'Before that read goes into the ring, `cp_ring_append_` inserts a `CMD_CACHE_FLUSH`: the launch left the L1 caches dirty, and the next command that touches device memory pays for the flush ({{sw/runtime/common/device.cpp:576-612}}).',
        ],
        device: 'A `CMD_CACHE_FLUSH` (L1 only if the CP DMA is a client of the last-level cache, otherwise a full flush) and a `CMD_MEM_READ`.' },
      { id: 'wait', lines: [132, 135], title: 'vx_event_wait_value and the timer', tag: 'event', layer: 'runtime',
        trace: [
          '{{sw/runtime/common/event.cpp:121|vx_event_wait_value}} calls `Event::wait_value` {{sw/runtime/common/event.cpp:50}}: a condition-variable wait until `counter >= 1` or the event has an error. A timeout returns `VX_ERR_TIMEOUT`; an error returns the command\'s failure ({{sw/runtime/common/event.cpp:63}}).',
          'The worker sets the counter to 1 in `Event::complete` after the command returns ({{sw/runtime/common/event.cpp:45}}, {{sw/runtime/common/queue.cpp:110}}).',
        ],
        device: 'Nothing. This is a host-side wait.',
        body: '`Elapsed` is host wall-clock time. SimX has no notion of it: simulated cycles are reported by the `PERF:` and `LAUNCH:` lines instead ([SimX in practice](#/practice)).' },
      { id: 'verify', lines: [137, 146], title: 'Verification', tag: 'host only', layer: 'app',
        body: 'A plain CPU matrix multiply and a comparison within 6 ulps ({{tests/regression/sgemm/main.cpp:52-56|float_eq}}). Up to 16 mismatches are printed.' },
      { id: 'rel', lines: [148, 155], title: 'vx_*_release, in reverse order', tag: 'lifetimes', layer: 'runtime',
        trace: [
          'Every handle is refcounted. `release()` deletes the object when the count reaches zero ({{sw/runtime/common/vortex2_internal.h:85-91}}).',
          'A `Buffer` frees its device range in its destructor ({{sw/runtime/common/buffer.cpp:20-31}}). A `Kernel` drops its module ({{sw/runtime/common/module.cpp:211-227}}); the `Module` releases its image buffer ({{sw/runtime/common/module.cpp:48-53}}).',
          'A `Queue` destructor lets the worker finish what is already in the FIFO and then joins it ({{sw/runtime/common/queue.cpp:31-45}}).',
        ],
        device: 'Allocator bookkeeping only; device memory is not cleared.' },
      { id: 'perf', lines: [156, 156], title: 'vx_device_dump_perf', tag: 'counters', layer: 'runtime',
        trace: [
          'Prints the per-core, per-cluster and per-cache MPM counter report ({{sw/runtime/include/vortex2.h:262-265|header comment}}). What is printed depends on `VORTEX_PROFILING`, which is parsed with `atoi` into an MPM class ({{sw/runtime/common/perf.cpp:44-46}}). The implementation is {{sw/runtime/common/perf.cpp:306}}.',
        ],
        link: ['#/practice', 'Performance counters'] },
      { id: 'devrel', lines: [157, 157], title: 'vx_device_release', tag: 'device', layer: 'runtime',
        trace: [
          'The last reference triggers `~Device` ({{sw/runtime/common/device.cpp:153}}): it releases the legacy default queue, frees the args pool, parks the CP by clearing its enable registers and waiting for it to go idle ({{sw/runtime/common/device.cpp:168}}, {{sw/runtime/common/device.cpp:503}}), and frees the ring.',
        ],
        device: 'Two register writes (`Q_CONTROL = 0`, `CP_REG_CTRL = 0`) and status reads until the CP is idle.' },
      { id: 'result', lines: [159, 165], title: 'Result', tag: 'host only', layer: 'app',
        body: 'Prints `PASSED!` and returns 0, or the error count and `FAILED!`. The sweep script greps for `PASSED!` ({{project/scripts/sgemm_sweep.sh:49}}).' },
    ],

    kernel: [
      { id: 'k-inc', lines: [1, 2], title: 'Includes', tag: 'device code', layer: 'kernel',
        body: '`vx_spawn2.h` gives the kernel `threadIdx`, `blockIdx`, `blockDim` and `gridDim`, and defines `__kernel` ({{sw/kernel/include/vx_spawn2.h:24}}). It pulls in `vx_intrinsics.h`. `common.h` is the same file the host includes.' },
      { id: 'k-sig', lines: [4, 4], title: 'The kernel entry', tag: 'ABI', layer: 'kernel',
        body: '`__kernel` expands to `extern "C"` plus `annotate("vortex.kernel")`, `used` and `retain` ({{sw/kernel/include/vx_spawn2.h:24}}). The annotation makes the Vortex LLVM back end emit a `__vx_kentry_<name>` alias that the launch uses; `used` and `retain` keep the function alive because nothing references it statically ({{sw/kernel/include/vx_spawn2.h:20-23|comment}}). That back end is not in this repository.\n\n`vxbin.py` renames `kernel_main` to the public name `main`, which is what `main.cpp` asks for ({{sw/kernel/scripts/vxbin.py:86-87}}).\n\nThe pointer argument arrives in `a0`. `__vx_cta_entry` loads it from the `MSCRATCH` CSR ({{sw/kernel/src/vx_start.S:124}}), which SimX returns from the per-warp `mscratch` field ({{sim/simx/csr_unit.cpp:90}}). That field is the KMU args pointer, which is the args-slot address the host wrote ({{sim/simx/cta_dispatcher.cpp:304}}). `__UNIFORM__` is a clang `annotate("vortex.uniform")` attribute ({{sw/kernel/include/vx_intrinsics.h:25}}); its use is by the Vortex compiler, not this repo.',
        link: ['#/software/device', 'How a warp reaches this function'] },
      { id: 'k-args', lines: [5, 8], title: 'Unpack arguments', tag: 'device code', layer: 'kernel',
        body: 'The three buffer addresses are the numbers the host got from `vx_buffer_address`; the kernel casts them to pointers and dereferences them. All threads read the same `arg` struct. No translation happens in the runtime: the device sees the same address space (see [[uva]]).' },
      { id: 'k-idx', lines: [10, 11], title: 'Global column and row', tag: 'device code', layer: 'kernel',
        body: 'Each of `blockIdx.x`, `blockDim.x`, `threadIdx.x` (and `.y`) is a conversion operator that executes one `csrr` of a CTA CSR ({{sw/kernel/include/vx_spawn2.h:30|threadIdx}}, {{sw/kernel/include/vx_spawn2.h:50|blockIdx}}, {{sw/kernel/include/vx_spawn2.h:73|blockDim}}). `csr_read_nv` is a non-volatile read, so the compiler may hoist or merge them ({{sw/kernel/include/vx_intrinsics.h:45-52}}). The values come from the per-warp CTA CSRs that the dispatcher filled in ({{sim/simx/csr_unit.cpp:95-120}}).',
        link: ['#/software/device', 'The threadIdx map'] },
      { id: 'k-sum', lines: [13, 13], title: 'Accumulator', tag: 'device code', layer: 'kernel',
        body: 'Each thread computes one element of C, so `sum` lives in that thread\'s own register.' },
      { id: 'k-wide', lines: [14, 36], title: 'Wide-load variant (not the default)', tag: 'config', layer: 'config',
        body: 'This branch is compiled only when `VX_CFG_EXT_LDST_WIDE_ENABLE` is defined. It defaults to false ({{VX_config.toml:51}}). The test makefile adds the resolved config as `-DVX_CFG_*` flags to the kernel build ({{tests/regression/common.mk:99|XCONFIGS}}), so you get this branch by rebuilding with the knob on. It loads A in 128-bit pieces with the `vx_flw_q` intrinsic; the default build never executes it.' },
      { id: 'k-loop', lines: [37, 42], title: 'Default inner loop', tag: 'device code', layer: 'kernel',
        body: 'With the shape the occupancy helper picks, one warp covers one row of the block: the lanes differ in `threadIdx.x` (so `col`) and share `row`. So `A[row * size + e]` is the same address in every lane, and `B[e * size + col]` is consecutive across lanes. Whether the hardware merges those accesses is on the [memory page](#/memory). `#pragma unroll 8` is a compiler hint.' },
      { id: 'k-store', lines: [44, 45], title: 'Store and return', tag: 'device code', layer: 'kernel',
        body: 'One store per thread. When `kernel_main` returns, `__vx_cta_entry` executes `wsync` and `tmc 0`, which drains the warp\'s instructions and shuts it down ({{sw/kernel/src/vx_start.S:131-134}}). There is no explicit "kernel done" call.' },
    ],
  },

  // ---------- the stack diagram: what each box is ----------
  stack: {
    'app-regress': { layer: 'app', title: 'Regression tests: host programs', page: ['#/software/sgemm', 'Walk through sgemm'],
      body: 'One directory per test under `tests/regression/`. Each holds a host `main.cpp`, a `kernel.cpp` and a Makefile. By a grep in this session, 69 of the 88 `main.cpp` files include `<vortex2.h>` and 18 still include `<vortex.h>`. Every Makefile that names a kernel library names `vortex2` (81 of 81).',
      refs: ['tests/regression/sgemm/main.cpp:68', 'tests/regression/common.mk:243-245|run-simx'] },
    'app-ocl': { layer: 'app', title: 'OpenCL programs via PoCL', page: ['#/software/stack', 'Front ends table'],
      body: 'OpenCL C or SPIR-V goes through PoCL, which JIT-compiles it to a `.vxbin`. The Vortex device driver is linked statically into `libpocl.so` and is the only code that issues `vx_*` calls. PoCL itself is an external fork; this repo holds `tests/opencl` and the glue in `tests/opencl/common.mk`.',
      refs: ['docs/designs/opencl_on_vortex.md:3', 'docs/designs/opencl_on_vortex.md:33-41'] },
    'app-hip': { layer: 'app', title: 'HIP programs via chipStar', page: ['#/software/stack', 'Front ends table'],
      body: 'chipStar turns HIP into SPIR-V and hands it to PoCL, so HIP runs on the same path as OpenCL. There is no in-tree HIP runtime shim; the repo holds install scripts and the four-test `tests/hip` suite.',
      refs: ['docs/designs/hip_on_vortex_chipstar.md:3', 'docs/designs/hip_on_vortex_chipstar.md:41'] },
    'app-vk': { layer: 'app', title: 'Vulkan programs via mesa vortexpipe', page: ['#/software/stack', 'Front ends table'],
      body: 'A Mesa Gallium driver in a separate repo. It does not use PoCL: it emits `.vxbin` files itself and drives the device through the Vortex SDK (`libvortex.so` and `vortex2.h`). The graphics kernels it launches are built from this tree\'s `sw/gfx`.',
      refs: ['docs/designs/graphics_software_stack.md:3-8', 'docs/designs/opencl_on_vortex.md:19-22'] },
    'vortex2': { layer: 'runtime', title: 'vortex2.h: the public C API', page: ['#/software/objects', 'Object model'],
      body: 'Six opaque handles and a flat set of `vx_*` functions: device, buffer, queue, event, module, kernel. The header is self-contained and the same for every backend; hardware parameters are discovered with `vx_device_query`. Upper layers (PoCL, chipStar, mesa) are meant to target this API directly.',
      refs: ['sw/runtime/include/vortex2.h:14-24', 'sw/runtime/include/vortex2.h:47-53', 'docs/designs/vortex_runtime_api.md:19-28'] },
    'legacy': { layer: 'runtime', title: 'vortex.h: the legacy synchronous wrapper', page: ['#/software/objects', 'Object model'],
      body: 'Older code calls `vx_dev_open`, `vx_mem_alloc`, `vx_copy_to_dev`, `vx_start` and `vx_ready_wait`. They are implemented in `legacy_runtime.cpp` on top of the vortex2 functions, using a default queue created on first use. `vx_start` programs the KMU DCRs itself and enqueues a launch with `ndim = 0` and no kernel handle (the "escape hatch"). Its grid is one CTA per core, with one warp-width of threads per CTA.',
      refs: ['sw/runtime/include/vortex.h:17', 'sw/runtime/common/legacy_runtime.cpp:158', 'sw/runtime/common/legacy_runtime.cpp:181-188'] },
    'common': { layer: 'runtime', title: 'Common core: backend-agnostic runtime', page: ['#/software/objects', 'Object model'],
      body: 'Everything with logic lives here: the `Device`, `Queue`, `Buffer`, `Module`, `Kernel` and `Event` classes, the device-memory allocator, the capability cache, and the writer for the Command Processor ring. It never calls `dlopen` or reads `VORTEX_DRIVER`; it asks the dispatcher for a `callbacks_t` table and talks to the device only through it ({{sw/runtime/stub/vortex.cpp:26-28|comment}}).',
      refs: ['sw/runtime/common/vortex2_internal.h:203', 'sw/runtime/common/vortex2_internal.h:667', 'sw/runtime/common/vortex2_internal.h:545', 'sw/runtime/common/vortex2_internal.h:603', 'sw/runtime/common/vortex2_internal.h:819'] },
    'stub': { layer: 'runtime', title: 'Stub driver: the dispatcher', page: ['#/software/driver', 'How the backend is chosen'],
      body: '`stub/vortex.cpp` is about 90 lines. On the first `vx_device_open` it reads `$VORTEX_DRIVER` (default `simx`), `dlopen`s `libvortex-<name>.so`, resolves `vx_dev_init` and calls it to fill a `callbacks_t`. `libvortex.so` is the stub plus the common core, linked into one library.',
      refs: ['sw/runtime/stub/vortex.cpp:49', 'sw/runtime/stub/vortex.cpp:57-61', 'sw/runtime/stub/Makefile:38-50|sources'] },
    'be-simx': { layer: 'runtime', title: 'simx backend: SimX inside the host process', page: ['#/practice', 'SimX in practice'],
      body: 'The `vx_device` class owns a `RAM`, a SimX `Processor` and a software `CommandProcessor`. Host memory is a plain `aligned_alloc`, so the CP model reads it with a pointer dereference. A register write ticks the CP for up to 256 cycles; a launch runs `Processor::run()` on an `std::async` thread. It links `libsimx.so`, which is built with your `CONFIGS`, so the SimX configuration is fixed when the backend is built.',
      refs: ['sw/runtime/simx/vortex.cpp:46-54', 'sw/runtime/simx/vortex.cpp:75-79', 'sw/runtime/simx/vortex.cpp:97-107', 'sw/runtime/simx/vortex.cpp:210-216', 'sw/runtime/simx/Makefile:12-17|CONFIGS and libsimx'] },
    'be-rtlsim': { layer: 'runtime', title: 'rtlsim backend', page: ['#/atlas', 'Repo atlas'],
      body: 'Same shape as simx but the device is the Verilated RTL, in process. It also uses the functional C++ `CommandProcessor` as its register-file model.',
      refs: ['sw/runtime/rtlsim/vortex.cpp:15-23'] },
    'be-opae': { layer: 'runtime', title: 'opae backend', page: ['#/atlas', 'Repo atlas'],
      body: 'FPGA through OPAE. Host memory for the ring and DMA staging is a CCI-P shared buffer that the CP\'s host bridge can reach.',
      refs: ['sw/runtime/opae/vortex.cpp:15-23'] },
    'be-xrt': { layer: 'runtime', title: 'xrt backend', page: ['#/atlas', 'Repo atlas'],
      body: 'FPGA through Xilinx XRT. Host memory is a host-only buffer object on hardware and plain process memory under `xrtsim`.',
      refs: ['sw/runtime/xrt/vortex.cpp:15-25'] },
    'be-aved': { layer: 'runtime', title: 'aved backend', page: ['#/atlas', 'Repo atlas'],
      body: 'The V80 card backend. Its host memory must stay coherent with the device\'s view without an explicit sync.',
      refs: ['sw/runtime/aved/vortex.cpp:15-23'] },
    'be-firesim': { layer: 'runtime', title: 'firesim backend', page: ['#/atlas', 'Repo atlas'],
      body: 'The target has no Command Processor, so the regfile comes from the same functional `CommandProcessor` model that rtlsim uses. Its memory hooks go through the simulator transport instead of dereferencing pointers.',
      refs: ['sw/runtime/firesim/vortex.cpp:15-24'] },
    'be-foldsim': { layer: 'runtime', title: 'foldsim backend', page: ['#/atlas', 'Repo atlas'],
      body: 'Also uses the functional `CommandProcessor`. `TARGET=hw` runs the image on a V80 through VRT; `TARGET=avedsim` simulates it in process.',
      refs: ['sw/runtime/foldsim/vortex.cpp:15-25'] },
    'be-gem5': { layer: 'runtime', title: 'gem5 backend', page: ['#/atlas', 'Repo atlas'],
      body: 'The host runtime runs as simulated CPU code inside gem5, while the CP runs natively in the device SimObject. The only memory both can reach is device VRAM, so CP-visible host memory is carved out of a pinned VRAM window. It is selected with a driver name such as `gem5-x86_64`.',
      refs: ['sw/runtime/gem5/vortex.cpp:15-32', 'docs/designs/vortex_gem5_integration.md:395'] },
    'dev-simx': { layer: 'simx', title: 'SimX: the device this site follows', page: ['#/launch', 'Kernel launch'],
      body: 'In the simx backend the device is in your process. The CP model decodes ring commands and calls hooks: DCR write goes to `Processor::dcr_write`, start runs `Processor::run()`, and memory commands touch `RAM` directly. The KMU, the clusters and every SimObject live inside that `Processor`.',
      refs: ['sw/runtime/simx/vortex.cpp:196-216', 'sim/simx/processor.cpp:504-509', 'sim/simx/processor.cpp:656'] },
    'dev-other': { layer: 'rtl', title: 'Other targets', page: ['#/atlas', 'Repo atlas'],
      body: 'Verilated RTL (rtlsim), FPGA cards (opae, xrt, aved), FireSim, foldsim and gem5. All of them run the same runtime and the same `.vxbin`; only the backend library differs.',
      refs: ['docs/designs/opencl_on_vortex.md:36-41'] },
  },

  // ---------- backends table for the driver section ----------
  backends: [
    { name: 'simx', lib: 'libvortex-simx.so', device: 'SimX in the host process', blackbox: true },
    { name: 'rtlsim', lib: 'libvortex-rtlsim.so', device: 'Verilated RTL in the host process', blackbox: true },
    { name: 'opae', lib: 'libvortex-opae.so', device: 'FPGA through OPAE', blackbox: true },
    { name: 'xrt', lib: 'libvortex-xrt.so', device: 'FPGA through XRT (or xrtsim)', blackbox: true },
    { name: 'aved', lib: 'libvortex-aved.so', device: 'V80 card', blackbox: true },
    { name: 'firesim', lib: 'libvortex-firesim.so', device: 'FireSim target', blackbox: true },
    { name: 'foldsim', lib: 'libvortex-foldsim.so', device: 'foldsim (V80 or in-process)', blackbox: true },
    { name: 'gem5-x86_64', lib: 'libvortex-gem5-x86_64.so', device: 'gem5 device SimObject', blackbox: false },
  ],

  env: [
    { name: 'VORTEX_DRIVER', where: 'sw/runtime/stub/vortex.cpp:57', what: 'Backend name. Default `simx`. The library `libvortex-$VORTEX_DRIVER.so` is loaded.' },
    { name: 'VORTEX_PROFILING', where: 'sw/runtime/common/perf.cpp:44', what: 'Integer MPM class that `vx_device_dump_perf` reports. Unset means 0.' },
    { name: 'VORTEX_CP_TRACE', where: 'sw/runtime/common/device.cpp:636', what: 'Non-zero prints one `[VXCP] seq=N <opcode>` line for every command appended to the ring.' },
    { name: 'VORTEX_CP_POLL_TIMEOUT_S', where: 'sw/runtime/common/device.cpp:742', what: 'Seconds after which the `Q_SEQNUM` poll gives up with `VX_ERR_DEVICE_LOST`. Unset or 0 only warns after 10 s. The sweep script sets it to 120.' },
    { name: 'VORTEX_MEM_SELFTEST', where: 'sw/runtime/common/device.cpp:444', what: 'Non-zero writes and reads back a pattern at several device addresses during open.' },
    { name: 'VORTEX_CP_NO_ALLOC_MIN', where: 'sw/runtime/simx/vortex.cpp:192', what: 'simx only, and only when the CP DMA is a last-level-cache client: size threshold above which CP writes go around the cache.' },
  ],

  // ---------- CP ring commands ----------
  ring: [
    { cmd: 'CMD_MEM_WRITE', op: '0x01', from: 'Buffer upload, module image, args blob, printf ring reset', how: 'Host data is copied to a CP-visible staging buffer, then the CP DMAs it to a device address.', simx: 'dram_write hook: `memcpy` into `RAM`', ref: 'sw/runtime/common/device.cpp:1033' },
    { cmd: 'CMD_MEM_READ', op: '0x02', from: '`vx_enqueue_read`, printf drain after every launch', how: 'The CP DMAs device memory into a staging buffer; the runtime copies it to the host pointer.', simx: 'dram_read hook', ref: 'sw/runtime/common/device.cpp:1063' },
    { cmd: 'CMD_DCR_WRITE', op: '0x04', from: '`vx_enqueue_launch` (20 per launch), `vx_enqueue_dcr_write`', how: 'One address and one 32-bit value per command.', simx: '`vortex_dcr_write` hook to `Processor::dcr_write`; KMU addresses to `Kmu::dcr_write`', ref: 'sw/runtime/common/device.cpp:832' },
    { cmd: 'CMD_LAUNCH', op: '0x06', from: '`vx_enqueue_launch`', how: 'Pulses start, then holds the CP until the device has gone busy and idle again.', simx: '`vortex_start` hook: `Processor::run()` on an async thread', ref: 'sw/runtime/common/device.cpp:867' },
    { cmd: 'CMD_CACHE_FLUSH', op: '0x0A', from: 'Inserted automatically before the next launch or device-memory DMA after a kernel', how: 'L1-only if the CP DMA is a last-level-cache client; otherwise a full flush. Argument: number of cores.', simx: 'per-core flush DCR reads', ref: 'sw/runtime/common/device.cpp:576' },
    { cmd: 'CMD_LAUNCH_QMD / CMD_DRAW', op: '0x0B / 0x0C', from: 'Batched launches (`vx_enqueue_commands`, `vx_enqueue_draw`)', how: 'The CP replays a descriptor from device memory, one ring command instead of ~20 DCR writes. Not used by `vx_enqueue_launch`.', simx: 'same hooks, driven by the CP model', ref: 'sw/runtime/common/device.cpp:927' },
  ],

  // ---------- runtime object model ----------
  objects: [
    { obj: 'Device', handle: 'vx_device_h', cls: 'sw/runtime/common/vortex2_internal.h:203', created: 'vx_device_open', holds: 'CP ring, allocator, caps cache, args pool, platform callbacks', freed: 'last release; all other objects hold a reference on it', dev: 'ring and register setup' },
    { obj: 'Queue', handle: 'vx_queue_h', cls: 'sw/runtime/common/vortex2_internal.h:667', created: 'vx_queue_create', holds: 'command FIFO, one worker thread, first-error state', freed: 'drains the FIFO, joins the worker', dev: 'none until commands run' },
    { obj: 'Buffer', handle: 'vx_buffer_h', cls: 'sw/runtime/common/vortex2_internal.h:545', created: 'vx_buffer_create, vx_buffer_reserve', holds: 'device address, size, flags', freed: 'frees the device range; a queued command holds a reference until it has run', dev: 'none on create; data moves by DMA' },
    { obj: 'Module', handle: 'vx_module_h', cls: 'sw/runtime/common/vortex2_internal.h:603', created: 'vx_module_load_file / _bytes', holds: 'image buffer at `min_vma`, name-to-PC table, kernel cache', freed: 'releases the image buffer', dev: 'image written at load' },
    { obj: 'Kernel', handle: 'vx_kernel_h', cls: 'sw/runtime/common/vortex2_internal.h:643', created: 'vx_module_get_kernel', holds: 'one PC and a reference on the module', freed: 'drops the module; a launch holds a reference until it retires', dev: 'none' },
    { obj: 'Event', handle: 'vx_event_h', cls: 'sw/runtime/common/vortex2_internal.h:819', created: 'any enqueue (out_event), vx_event_create', holds: 'counter, error status, optional profile times', freed: 'plain refcount', dev: 'none (host-side)' },
  ],

  // ---------- device side: where each kernel-visible value comes from ----------
  csrs: [
    { expr: '`threadIdx.x/y/z`', csr: 'VX_CSR_CTA_THREAD_ID_X/Y/Z', kernel: 'sw/kernel/include/vx_spawn2.h:30', simx: 'sim/simx/csr_unit.cpp:95-110', set: 'warp\'s `thread_idx` start plus the lane id (per lane)' },
    { expr: '`blockIdx.x/y/z`', csr: 'VX_CSR_CTA_BLOCK_ID_X/Y/Z', kernel: 'sw/kernel/include/vx_spawn2.h:50', simx: 'sim/simx/csr_unit.cpp:112-114', set: 'from the KMU request via `CtaDispatcher::next_warp` (sim/simx/cta_dispatcher.cpp:314)' },
    { expr: '`blockDim`, `gridDim`', csr: 'VX_CSR_CTA_BLOCK_DIM_*, _GRID_DIM_*', kernel: 'sw/kernel/include/vx_spawn2.h:73', simx: 'sim/simx/csr_unit.cpp:115-120', set: 'the same request; values the host wrote to the KMU DCRs' },
    { expr: '`get_local_group_id()`', csr: 'VX_CSR_CTA_ID', kernel: 'sw/kernel/include/vx_spawn2.h:121', simx: 'sim/simx/csr_unit.cpp:92', set: 'the dispatcher\'s CTA slot' },
    { expr: '`get_num_sub_groups()`', csr: 'VX_CSR_CTA_SIZE', kernel: 'sw/kernel/include/vx_spawn2.h:142', simx: 'sim/simx/csr_unit.cpp:94', set: 'warps per CTA' },
    { expr: '`__local_mem()`', csr: 'VX_CSR_CTA_LMEM_ADDR', kernel: 'sw/kernel/include/vx_spawn2.h:147', simx: 'sim/simx/csr_unit.cpp:122', set: 'this CTA\'s slice of core-local memory' },
    { expr: 'kernel entry PC', csr: 'VX_CSR_CTA_ENTRY', kernel: 'sw/kernel/src/vx_start.S:123', simx: 'sim/simx/csr_unit.cpp:121', set: 'the KERNEL_ENTRY DCR value' },
    { expr: 'kernel args (`a0`)', csr: 'VX_CSR_MSCRATCH', kernel: 'sw/kernel/src/vx_start.S:124', simx: 'sim/simx/csr_unit.cpp:90', set: 'the STARTUP_ARG DCR value' },
    { expr: '`vx_thread_id()`, `vx_warp_id()`, `vx_core_id()`', csr: 'VX_CSR_THREAD_ID, _WARP_ID, _CORE_ID', kernel: 'sw/kernel/include/vx_intrinsics.h:173-185', simx: 'sim/simx/csr_unit.cpp:80-82', set: 'hardware position, not CTA-relative' },
  ],

  // ---------- the stepper over __vx_cta_entry (indexes are line numbers in vx_start.S) ----------
  warpLife: [
    { title: 'The warp starts at the image base', tag: 'KMU', layer: 'control', hl: [], body: 'The KMU sent the CTA with `PC` = the STARTUP_ADDR DCR, which the runtime set to the module\'s `min_vma` ({{sw/runtime/common/queue.cpp:384|program_pc}}, {{sw/runtime/common/queue.cpp:453-454}}). `CtaDispatcher::next_warp` hands the scheduler that PC ({{sim/simx/cta_dispatcher.cpp:302}}). `_start` and `__vx_cta_entry` are the same address when the startup file is built with `KMU_ENABLE`, which the tests do for `KERNEL_LIB = vortex2` ({{tests/regression/common.mk:109}}).',
      refs: ['sw/kernel/src/vx_start.S:67'] },
    { title: 'Stack, thread pointer, constructors', tag: 'prologue', layer: 'kernel', hl: ['94-118'], body: 'Each hart gets its own stack (`sp` = base minus `mhartid << STACK_LOG2_SIZE`), its own TLS image (`tp`) and runs `__libc_init_array`. `NEED_TLS`, `NEED_GP` and `NEED_INITFINI` are decided by looking at the linked ELF ({{tests/regression/common.mk:219-223|vx_start.o rule}}, {{sw/kernel/scripts/kernel_startup.sh:11-21}}). If VM is on, `satp` is programmed first.',
      refs: ['sw/kernel/src/vx_start.S:95', 'sw/kernel/src/vx_start.S:113'] },
    { title: 'Read the entry and the args from CSRs', tag: 'per CTA', layer: 'kernel', hl: ['119-124'], body: 'This 5-instruction window is what the scheduler rewinds the PC over to start the next CTA on the same warp slot ({{sw/kernel/src/vx_start.S:119-122|comment}}). `s11` gets the kernel PC from `VX_CSR_CTA_ENTRY`; `a0` gets the args pointer from `MSCRATCH`. Both are re-supplied by the KMU for every CTA.',
      refs: ['sw/kernel/src/vx_start.S:123', 'sw/kernel/src/vx_start.S:124'] },
    { title: 'Call the kernel', tag: 'call', layer: 'kernel', hl: ['125-130'], body: '`jalr ra, s11` calls `kernel_main` with `a0` set. `.option norvc` forces a 4-byte instruction so the rewind distance is fixed. The kernel runs, reading `blockIdx` and friends from CSRs as it goes.',
      refs: ['sw/kernel/src/vx_start.S:129'] },
    { title: 'Drain and retire the warp', tag: 'epilogue', layer: 'kernel', hl: ['131-134'], body: '`wsync` waits for this warp\'s outstanding instructions; `tmc x0` clears the thread mask, which ends the warp. When the last warp of a CTA retires, its slot is freed ({{sim/simx/cta_dispatcher.cpp:272-278|warp_done}}). Completion is not reported to the KMU; the device is done when everything goes idle ([details](#/launch)).',
      refs: ['sw/kernel/src/vx_start.S:132', 'sw/kernel/src/vx_start.S:134'] },
  ],

  // ---------- the boundary ----------
  boundary: {
    rules: [
      'Files under `sw/kernel/` and `sw/runtime/` must not include or reference anything in `hw/` or `sim/`.',
      'Files under `sim/` and `hw/` must not include or reference `sw/kernel/` or `sw/runtime/`.',
      '`sw/common/` is shared: vortex-internal, never installed, usable from all four.',
    ],
  },
};

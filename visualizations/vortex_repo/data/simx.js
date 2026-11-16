/* SimX engine page data. Owner: F (simx).

   RULE SET for the channel playground and the link comparison (js/pages/simx.js re-implements exactly this).
   Source of truth is the timed kernel, sim/common/simobject.h (commit 532d749); the functional kernel is not modelled.

   R1  Cycle order. Each tick() runs the domain's start-of-cycle work, then every active object's on_tick() in creation order
       (after each one, delta events settle), then ++cycles_, then fires the wheel events due at the new cycle.
       {{sim/common/simobject.h:1306-1316}}  {{sim/common/simobject.h:1331-1341}}
   R2  send(pkt, d) asserts !full() (try_send returns false instead), reserves a slot (pending_count_++), then schedules delivery:
       d = 0 is an immediate (delta) event, d >= 1 goes on the wheel at cycles() + d.
       {{sim/common/simobject.h:765}}  {{sim/common/simobject.h:791-795}}  {{sim/common/simobject.h:842-850}}  {{sim/common/simobject.h:1124-1139}}
   R3  full() is true when queued + pending (+ slots freed this cycle, under registered ready) >= capacity. A packet holds its slot from the
       send, not from the delivery. On a bound (forwarding) channel full()/size() answer for the endpoint at the end of the chain.
       {{sim/common/simobject.h:734-740}}  {{sim/common/simobject.h:884}}
   R4  Delivery. A wheel event for cycle C fires at the end of the tick() that makes cycles_ == C, so a packet sent in cycle t with delay d
       is in the endpoint's queue when cycle t+d starts, and every object that ticks in cycle t+d can see it, whatever its order.
       Delivery decrements pending_count_ and pushes the packet on the queue.
       {{sim/common/simobject.h:1310-1316}}  {{sim/common/simobject.h:574-592}}  {{sim/common/simobject.h:852-868}}
   R5  Delay 0. A delta event is delivered right after the sending object's on_tick() returns, so objects later in creation order see
       the packet in the same cycle and earlier ones see it in the next.
       {{sim/common/simobject.h:1338-1340}}  {{sim/common/simobject.h:1381-1394}}
   R6  Consumer side. empty()/peek() look only at the delivered queue, never at in-flight packets. pop() frees its slot at once, so a
       producer that ticks later in the same cycle sees full() == false, and one that ticked earlier sees true until the next cycle.
       {{sim/common/simobject.h:803-818}}  {{sim/common/simobject.h:894-909}}
   R7  Registered ready (set_registered_ready(true)). A slot freed by a pop in cycle t is still counted by full() during cycle t, so it is
       offered to producers from cycle t+1 whatever the tick order.
       {{sim/common/simobject.h:745}}  {{sim/common/simobject.h:889-893}}  {{sim/common/simobject.h:739}}
   R8  RegSlice(delay). One packet per tick: if In is not empty and a credit is available, Out.send(pkt, delay), spend a credit, pop In.
       Credits start at the downstream endpoint's capacity; each pop on that endpoint returns one credit through a deferred call that
       lands one cycle later, before the slice ticks.
       {{sim/simx/regslice.h:58-68}}  {{sim/simx/regslice.h:74-89}}
   R9  DelayBuffer(latency). In has capacity size_for(latency); every arrival is stamped with its delivery cycle; each tick the head leaves
       through Out.try_send(pkt, 1) once arrival + latency - 1 <= now, so it lands on cycle arrival + latency.
       {{sim/simx/delay_buffer.h:41-43}}  {{sim/simx/delay_buffer.h:48-50}}  {{sim/simx/delay_buffer.h:57-62}}

   SIMPLIFICATIONS (stated on the page): one execution domain (a cross-domain send is re-issued by the target domain with one less delay
   and lands on the same absolute cycle, {{sim/common/simobject.h:749-763}}); tick gating (tick_sleep) is not modelled because it only
   skips ticks that would do nothing; packets are opaque ids; the wheel has 4096 buckets but the playground caps delays at 8; SimEventLink,
   bind converters and tx_callback (other than DelayBuffer's) are not modelled; the functional kernel is not modelled.
   NOT VERIFIED: why a multi-cycle RegSlice hung the launch in 532d749 (see the `links` section).

   Excerpts under `excerpts` are copied verbatim from the vortex tree by a script, so the line numbers are real. */
window.VX.data["simx"] = {
  excerpts: {
    cardinal: { ref: 'docs/designs/simobject.md:39-46', start: 39, code: `// WRONG — a leaf unit climbs Core -> Processor to grab the global Memory
// and read/write its DRAM backing store, bypassing the modeled cache path.
auto* gmem = core_->processor()->memsim();
gmem->write_bytes(&e.data, e.addr, e.size);

// RIGHT — the unit drives its own output channel; the request flows through
// the coalescer/cache/NoC just as the wires do in RTL.
out_req.try_send(MemReq{ .addr = e.addr, .op = MemOp::STORE, ... });` },
    simobject: { ref: 'sim/common/simobject.h:1047-1069', start: 1047, code: `template <typename Impl>
class SimObject : public SimObjectBase {
public:
  using Ptr = std::shared_ptr<Impl>;

  template <typename... Args>
  static Ptr Create(Args&&... args) {
    return SimPlatform::instance().create_object<Impl>(std::forward<Args>(args)...);
  }

protected:
  SimObject(const SimContext& ctx, const std::string& name)
    : SimObjectBase(ctx, name) {}

  // Lifecycle callbacks — must remain protected. Each derivative must declare
  // \`friend class SimObject<Self>\` for override-detection to work.
  void on_tick()  {}
  void on_reset() {}

private:
  Impl* impl() { return static_cast<Impl*>(this); }
  void do_reset() override { impl()->on_reset(); }
  void do_tick()  override { impl()->on_tick();  }` },
    createObject: { ref: 'sim/common/simobject.h:1106-1121', start: 1106, code: `  auto obj = std::make_shared<Impl>(SimContext{}, std::forward<Args>(args)...);
  objects_.push_back(obj);
  // Skip-inactive optimization applies only to direct CRTP derivatives; multi-level
  // chains are conservatively kept active because &Impl::on_tick is inaccessible there.
  if constexpr (has_direct_simobject_base<Impl>::value) {
    if (SimObject<Impl>::template has_own_tick<Impl>()) {
      domain_at(obj->domain_).scan.push_back(obj.get());
    }
    if (SimObject<Impl>::template has_own_reset<Impl>()) {
      active_reset_.push_back(obj.get());
    }
  } else {
    domain_at(obj->domain_).scan.push_back(obj.get());
    active_reset_.push_back(obj.get());
  }
  return obj;` },
    channelFull: { ref: 'sim/common/simobject.h:734-740', start: 734, code: `  bool full() const override {
    if (sink_) {
      return sink_->full();
    }
    assert(!SimPlatform::instance().mt_cross_access(module_));
    return this->occupancy() + this->freed_now() >= storage_.capacity();
  }` },
    channelReserve: { ref: 'sim/common/simobject.h:842-850', start: 842, code: `  void reserve() override {
    if (sink_) {
      sink_->reserve();
    } else {
      ++pending_count_;
      ++SimChannelBase::inflight_count();
      wake_module(module_);
    }
  }` },
    channelRecv: { ref: 'sim/common/simobject.h:852-868', start: 852, code: `  void receive_packet(const Pkt& pkt) {
    if (tx_cb_) {
      tx_cb_(pkt, SimPlatform::instance().cycles());
    }
    if (sink_) {
      if (convert_fn_) {
        convert_fn_(pkt);
      } else {
        auto* sink = static_cast<SimChannel<Pkt>*>(sink_);
        sink->receive_packet(pkt);
      }
      return;
    }
    __assert(pending_count_ > 0, "pending count underflow");
    --pending_count_;
    this->queue_push(pkt);
  }` },
    channelOcc: { ref: 'sim/common/simobject.h:884-884', start: 884, code: `  uint32_t occupancy() const { return this->queue_size() + pending_count_; }` },
    regReady: { ref: 'sim/common/simobject.h:889-893', start: 889, code: `  uint32_t freed_now() const {
    auto& platform = SimPlatform::instance();
    return (reg_ready_ && freed_cycle_ == platform.cycles() && freed_gen_ == platform.reset_gen())
         ? freed_count_ : 0;
  }` },
    eventLink: { ref: 'sim/common/simobject.h:994-1006', start: 994, code: `  void send(const Msg& msg, uint64_t delay = 1) {
    __assert(delay >= 1, "event link delivery requires a registered delay");
    auto* ep = this->endpoint();
    __assert(!!ep->handler_, "event link has no bound handler");
    SimPlatform::instance().cross_call(ep->module_->domain(),
      [ep, msg, delay]() {
        if (delay > 1) {
          ep->send(msg, delay - 1);  // re-issued from the endpoint's own context
        } else {
          ep->handler_(msg);
        }
      });
  }` },
    gbarBind: { ref: 'sim/simx/cluster.cpp:73-74', start: 73, code: `        core->gbar_arrive_out.bind(&simobject_->gbar_arrive_in);
        simobject_->gbar_resume_out.at(i * cores_per_socket_ + c).bind(&core->gbar_resume_in);` },
    schedule: { ref: 'sim/common/simobject.h:1124-1140', start: 1124, code: `template <typename Pkt>
void SimPlatform::schedule(SimChannel<Pkt>* channel, const Pkt& pkt, uint64_t delay) {
  auto& dom = domain_at(channel->endpoint()->module_->domain_);
  if (delay == 0) {
    // Same-cycle delivery is legal only within one domain (or from host
    // context between cycles) — a cross-domain edge must be registered.
    __assert(tl_exec_domain_ == HOST_DOMAIN
        || &dom == &domain_at(tl_exec_domain_), "cross-domain delta send");
    auto evt = new SimChannelEvent<Pkt>(channel, pkt, dom.delta);
    dom.imm.push_back(evt);
    ++dom.delta;
  } else {
    uint64_t fire_cycle = this->cycles() + delay;
    auto evt = new SimChannelEvent<Pkt>(channel, pkt, fire_cycle);
    dom.wheel[fire_cycle & WHEEL_MASK].push_back(evt);
  }
}` },
    idle: { ref: 'sim/common/simobject.h:256-262', start: 256, code: `  // True when the platform holds no undelivered work: no packet sent but not
  // yet consumed, and no deferred cross-domain delivery in flight. This is
  // the only valid quiescence test — host loops must not reassemble it from
  // framework internals.
  bool idle() const {
    return SimChannelBase::inflight_count() == 0 && this->cross_pending() == 0;
  }` },
    regslice: { ref: 'sim/simx/regslice.h:58-90', start: 58, code: `  void on_tick() {
    __assert(credits_ >= 0, "boundary credit underflow");
    if (!In.empty() && credits_ > 0) {
      Out.send(In.peek(), delay_);
      --credits_;
      In.pop();
    }
    if (In.size() == 0) {
      this->tick_sleep();
    }
  }

private:
  // Runs at reset, after bind(): the downstream endpoint and its capacity
  // exist by then. Credits track downstream slots exactly (send consumes,
  // pop returns after one cycle), so Out.send can never overflow the sink.
  void init_credits() {
    SimChannelBase* endpoint = &Out;
    while (endpoint->sink()) {
      endpoint = endpoint->sink();
    }
    // A full credit refill assumes no stale packets hold downstream slots.
    __assert(endpoint->size() == 0, "boundary refill with stale downstream packets");
    credits_ = static_cast<int32_t>(Out.capacity());
    endpoint->pop_callback([this]() {
      // Credit returns to the producing domain with one cycle of latency
      // (a registered ready), delivered by the producer's own thread.
      SimPlatform::instance().cross_call(this->domain(), [this]() {
        ++credits_;
        this->tick_wake();
      });
    });
  }` },
    delaybuf: { ref: 'sim/simx/delay_buffer.h:23-68', start: 23, code: `// Elastic buffer with a fixed latency: a packet that reaches In on cycle t
// leaves through Out to arrive on cycle t + latency, one per cycle at full
// throughput. In holds the packets in flight, so its capacity is the buffer's
// size, and a full buffer back-pressures the producer.
template <typename Type>
class DelayBuffer : public SimObject<DelayBuffer<Type>> {
public:
  using Ptr = std::shared_ptr<DelayBuffer<Type>>;

  SimChannel<Type> In;
  SimChannel<Type> Out;

  DelayBuffer(const SimContext& ctx, const char* name, uint32_t latency)
    : SimObject<DelayBuffer<Type>>(ctx, name)
    , In(this, size_for(latency))
    , Out(this)
    , latency_(latency) {
    __assert(latency >= 1, "a delay buffer needs a latency");
    In.tx_callback([this](const Type&, uint64_t cycle) {
      arrivals_.push_back(cycle);
    });
  }

  // A FIFO for the packets in flight at full throughput plus the one
  // arriving, then a two-entry output stage.
  static uint32_t size_for(uint32_t latency) {
    return ((latency > 1) ? (1u << log2ceil(latency)) : 0) + 2;
  }

protected:
  void on_reset() {
    arrivals_.clear();
  }

  void on_tick() {
    // Sent with a one-cycle delay, so the head leaves a cycle early.
    uint64_t now = SimPlatform::instance().cycles();
    if (!In.empty() && arrivals_.front() + latency_ - 1 <= now && Out.try_send(In.peek(), 1)) {
      In.pop();
      arrivals_.pop_front();
    }
    // Packets still on their way in count too: their send already woke us.
    if (In.size() == 0) {
      this->tick_sleep();
    }
  }` },
    tfifo: { ref: 'sim/simx/types.h:1441-1471', start: 1441, code: `template <typename T>
class TFifo : public SimObject<TFifo<T>> {
public:
  using Ptr = std::shared_ptr<TFifo<T>>;
  using Type = T;

  TFifo(const SimContext& ctx, const char* name, uint32_t delay, uint32_t capacity = 2)
    : SimObject<TFifo<T>>(ctx, name)
    , channel_(this, capacity)
    , delay_(delay) {
  }

  bool empty() const {
    return channel_.empty();
  }

  bool full() const {
    return channel_.full();
  }

  uint32_t size() const {
    return channel_.size();
  }

  bool try_push(const Type& value) {
    return channel_.try_send(value, delay_);
  }

  void push(const Type& value) {
    channel_.send(value, delay_);
  }` },
    domainScope: { ref: 'sim/simx/socket.cpp:44-52', start: 44, code: `  Impl(Socket* simobject)
    : simobject_(simobject)
    , cores_(VX_CFG_SOCKET_SIZE)
    , domain_id_(SimPlatform::instance().alloc_domain())
  {
    // The socket is one execution domain: its cores, L1 cache clusters, and
    // socket-resident engines interact with same-cycle visibility; everything
    // below the socket's memory interface slices is uncore (domain 0).
    SimPlatform::DomainScope domain_scope(domain_id_);` },
    mtBoundary: { ref: 'ci/check_simx_mt_boundary.sh:38-42', start: 38, code: `scan "sim/simx uses deferred-call plumbing (use SimChannel/SimEventLink):" \\
    '\\bcross_call\\b|\\bcross_pending\\b'

scan "sim/simx reads execution-domain internals:" \\
    '->domain\\(\\)|\\bexec_domain\\b'` },
    tickBody: { ref: 'sim/common/simobject.h:1301-1342', start: 1301, code: `  // Serial reference path: tick each domain — its due cross calls, immediate
  // events, then its scan list in creation order (the order fixes the
  // delta-event interleaving within the domain). Domains only interact
  // through registered (latency >= 1) edges, so the domain execution order
  // within a cycle is not observable.
  tl_cycles_ = cycles_;
  for (auto& dom : domains_) {
    this->tick_domain(*dom);
  }
  ++cycles_;
  tl_cycles_ = cycles_;

  // Deliver each domain's registered events due this cycle.
  for (auto& dom : domains_) {
    this->fire_bucket(*dom, cycles_);
  }
  tl_exec_domain_ = HOST_DOMAIN;
  tl_exec_object_ = nullptr;
}

inline void SimPlatform::tick_domain(Domain& dom) {
  tl_exec_domain_ = dom.id;
  tl_exec_object_ = nullptr;
  // Start-of-cycle for this domain: integrate deferred cross-domain work.
  if (this->cross_pending() != 0) {
    this->drain_cross_calls_for(dom.id);
  }
  if (dom.delta != 0) {
    fire_immediate_events(dom);
  }
  for (auto* object : dom.scan) {
    if (!object->tick_active_) {
      continue;
    }
    tl_exec_domain_ = object->domain_;
    tl_exec_object_ = object;
    object->do_tick();
    if (dom.delta != 0) {
      fire_immediate_events(dom);
    }
  }
}` },
    launchBus: { ref: 'sim/simx/processor.cpp:79-122', start: 79, code: `  // Launch bus: a registered, credit-gated lane from the KMU to each core's
  // dispatcher; CTAs cross into the core's domain through the slice, and
  // admission credits return to the KMU through a slice of their own.
  //
  // The lane and the credit return together model the control link to the
  // coordinator, VX_CFG_KMU_LINK_LATENCY cycles each way. The slices keep
  // their 1-cycle registered crossing; any further latency is a DelayBuffer on
  // the uncore side (before the lane slice, after the credit slice), the same
  // way the L2 link is built. At latency 1 no buffer is inserted, so the
  // launch bus is stock Vortex.
  static_assert(VX_CFG_KMU_LINK_LATENCY >= 1, "the control link needs a registered delay");
  constexpr uint32_t ctrl_link_extra = VX_CFG_KMU_LINK_LATENCY - 1;
  constexpr uint32_t cores_per_cluster = NUM_SOCKETS * VX_CFG_SOCKET_SIZE;
  for (uint32_t i = 0; i < total_cores; ++i) {
    snprintf(sname, 100, "kmu-lane%d", i);
    auto slice = RegSlice<kmu_req_t>::Create(sname, 1);
    auto* core = clusters_.at(i / cores_per_cluster)->get_core(i % cores_per_cluster);
    if constexpr (ctrl_link_extra != 0) {
      snprintf(sname, 100, "kmu-link-req%d", i);
      auto link = DelayBuffer<kmu_req_t>::Create(sname, ctrl_link_extra);
      kmu_->bus_out.at(i).bind(&link->In);
      link->Out.bind(&slice->In);
    } else {
      kmu_->bus_out.at(i).bind(&slice->In);
    }
    slice->Out.bind(&core->scheduler().cta_dispatcher()->bus_in);
    snprintf(sname, 100, "kmu-credit%d", i);
    RegSlice<uint8_t>::Ptr cslice;
    {
      // The return slice is owned by the sending core's partition so its
      // output is the registered crossing back into the uncore domain.
      SimPlatform::DomainScope core_scope(core);
      cslice = RegSlice<uint8_t>::Create(sname, 1);
    }
    core->scheduler().cta_dispatcher()->credit_out.bind(&cslice->In);
    if constexpr (ctrl_link_extra != 0) {
      snprintf(sname, 100, "kmu-link-credit%d", i);
      auto link = DelayBuffer<uint8_t>::Create(sname, ctrl_link_extra);
      cslice->Out.bind(&link->In);
      link->Out.bind(&kmu_->credit_in.at(i));
    } else {
      cslice->Out.bind(&kmu_->credit_in.at(i));
    }
  }` },
    myfifo: { ref: 'docs/designs/simobject.md:348-363', start: 348, code: `class MyFifo : public SimObject<MyFifo> {
public:
  SimChannel<Req> Inputs;
  SimChannel<Req> Outputs;

  MyFifo(const SimContext& ctx, const char* name)
    : SimObject<MyFifo>(ctx, name), Inputs(this), Outputs(this) {}

protected:
  void on_tick() {
    if (Inputs.empty() || Outputs.full()) return;
    Outputs.send(Inputs.peek());
    Inputs.pop();
  }
  friend class SimObject<MyFifo>;
};` },
    myunit: { ref: 'docs/designs/simobject.md:97-112', start: 97, code: `class MyUnit : public SimObject<MyUnit> {
public:
  using Ptr = std::shared_ptr<MyUnit>;
  SimChannel<MyPkt> in;
  SimChannel<MyPkt> out;

  MyUnit(const SimContext& ctx, const char* name)
    : SimObject<MyUnit>(ctx, name)
    , in(this), out(this) {}

protected:                  // ← lifecycle hooks MUST be protected
  void on_reset();
  void on_tick();

  friend class SimObject<MyUnit>;  // grant CRTP base access
};` },
    kmuTick: { ref: 'sim/simx/kmu/kmu.cpp:109-124', start: 109, code: `void Kmu::on_tick() {
  // Collect credits returned by dispatcher admissions.
  uint32_t num_cores = bus_out.size();
  for (uint32_t c = 0; c < num_cores; ++c) {
    auto& credits = credit_in.at(c);
    while (!credits.empty()) {
      credits.pop();
      assert(inflight_[c] != 0);
      --inflight_[c];
    }
  }
  if (!running_) {
    this->tick_sleep();
    return;
  }
  // Steering: a locked cluster's remaining members stay with the owning core;` },
    resetPlatform: { ref: 'sim/common/simobject.h:1225-1273', start: 1225, code: `inline void SimPlatform::reset() {
  this->validate_topology();

  // Clear any lingering events from the previous run. Dropping an
  // undelivered event does not unwind its reservation accounting, so
  // callers reset only from quiescence (see idle()).
  for (auto& dom : domains_) {
    for (auto& bucket : dom->wheel) {
      while (!bucket.empty()) {
        auto it = bucket.begin();
        auto evt = &*it;
        bucket.erase(it);
        delete evt;
      }
    }
    while (!dom->imm.empty()) {
      auto it = dom->imm.begin();
      auto evt = &*it;
      dom->imm.erase(it);
      delete evt;
    }
    dom->delta = 0;
  }

  // clear sim objects (only those that override reset())
  for (auto* object : active_reset_) {
    object->do_reset();
  }

  // Re-arm every tick-gated object for the new run.
  for (auto& object : objects_) {
    object->tick_active_ = true;
  }

  // Drop undelivered cross-domain calls from the previous run. The inbox
  // slots themselves are kept: workers index them concurrently once started,
  // so the vector must never shrink after init_mt materialized it.
  for (auto& inbox : cross_inbox_) {
    if (inbox) {
      std::lock_guard<std::mutex> g(inbox->lock);
      inbox->entries.clear();
    }
  }
  cross_pending_ = 0;

  // Reset timing
  cycles_ = 0;
  ++reset_gen_;
}` },
    resetLaunch: { ref: 'sim/common/simobject.h:1209-1223', start: 1209, code: `// A kernel launch resets every object but those built under a
// LaunchKeepScope: the hardware does not reset between a transfer and the
// launch that follows it, so the transfer's line fills may still be in
// flight in the kept memory side when the kernel starts. Their events stay
// scheduled and time keeps counting; the rest of the model is quiescent.
inline void SimPlatform::reset_launch() {
  for (auto* object : active_reset_) {
    if (!object->launch_kept_) {
      object->do_reset();
    }
  }
  for (auto& object : objects_) {
    object->tick_active_ = true;
  }
}` },
    keepScope: { ref: 'sim/common/simobject.h:285-302', start: 285, code: `  // Objects built under a LaunchKeepScope (the last-level cache and the
  // memory below it, when the command processor writes into that cache)
  // carry their state and in-flight work across reset_launch().
  class LaunchKeepScope {
  public:
    explicit LaunchKeepScope(bool keep) {
      auto& p = SimPlatform::instance();
      saved_ = p.build_launch_kept_;
      p.build_launch_kept_ = saved_ || keep;
    }
    ~LaunchKeepScope() {
      SimPlatform::instance().build_launch_kept_ = saved_;
    }
    LaunchKeepScope(const LaunchKeepScope&) = delete;
    LaunchKeepScope& operator=(const LaunchKeepScope&) = delete;
  private:
    bool saved_;
  };` },
    runLoop: { ref: 'sim/simx/processor.cpp:358-384', start: 358, code: `  do {
    SimPlatform::instance().tick();
    bool any_running = false;
    for (auto cluster : clusters_) {
      if (cluster->running()) {
        any_running = true;
      } else {
        exitcode |= cluster->get_exitcode();
      }
    }
#ifdef VX_CFG_VM_ENABLE
    // A walk in flight holds no channel packet while it waits on memory,
    // so quiescence must ask the device walker directly.
    if (dev_ptw_->busy()) {
      any_running = true;
    }
#endif
    // A page fault kills its accesses. Most warps drain on the kill
    // responses, but one on a path that owes no response (an instruction
    // fetch) would stall forever: end the launch as soon as a fault is
    // latched and the fabric is quiet, and let the host read the report.
    bool faulted = this->mmu_fault_pending();
    // Stop only when cores are idle AND the platform holds no undelivered
    // work: cache pipelines wrap a SimChannel inside TFifo, so cache-pipe
    // state (and any in-flight cache→memory writethrough) shows up in
    // idle(), as do launch-lane CTAs and barrier hops between domains.
    done = (!any_running || faulted) && SimPlatform::instance().idle();` },
  },

  rules: [
    { id: 'R1', title: 'Cycle order', text: 'Per tick: start-of-cycle work, then every active object\'s `on_tick()` in creation order (delta events settle after each), then `++cycles_`, then the wheel events due at the new cycle fire.', refs: ['sim/common/simobject.h:1306-1316', 'sim/common/simobject.h:1331-1341'] },
    { id: 'R2', title: 'send', text: '`send` asserts `!full()`; `try_send` returns false instead. It reserves a slot (`pending_count_++`) and schedules delivery: delay 0 is an immediate (delta) event, delay ≥ 1 goes on the wheel at `cycles() + delay`.', refs: ['sim/common/simobject.h:765', 'sim/common/simobject.h:791-795', 'sim/common/simobject.h:842-850', 'sim/common/simobject.h:1124-1139'] },
    { id: 'R3', title: 'Full', text: '`full()` is true when `queue_size + pending_count` (plus slots freed this cycle under registered ready) is at least the capacity. The slot is held from the send, not from the delivery.', refs: ['sim/common/simobject.h:734-740', 'sim/common/simobject.h:884'] },
    { id: 'R4', title: 'Delivery', text: 'A packet sent in cycle `t` with delay `d` is in the queue when cycle `t+d` starts, so every object that ticks in cycle `t+d` can see it, in any order. Delivery moves it from pending to queued.', refs: ['sim/common/simobject.h:1310-1316', 'sim/common/simobject.h:852-868'] },
    { id: 'R5', title: 'Delay 0', text: 'A delta event is delivered right after the sender\'s `on_tick()` returns. Objects later in creation order see it in the same cycle; earlier ones see it next cycle.', refs: ['sim/common/simobject.h:1338-1340', 'sim/common/simobject.h:1381-1394'] },
    { id: 'R6', title: 'Consumer', text: '`empty()`/`peek()` look only at the delivered queue. `pop()` frees its slot immediately, so a producer that ticks later in the same cycle sees `full()` false, and one that ticked earlier does not.', refs: ['sim/common/simobject.h:803-818', 'sim/common/simobject.h:894-909'] },
    { id: 'R7', title: 'Registered ready', text: 'With `set_registered_ready(true)` a slot freed in cycle `t` is still counted during cycle `t` and offered from `t+1`, in any tick order.', refs: ['sim/common/simobject.h:745', 'sim/common/simobject.h:889-893'] },
  ],

  linkRules: [
    { id: 'R8', title: 'RegSlice(delay)', text: 'One packet per tick when it holds a credit: `Out.send(pkt, delay)`, spend a credit, pop `In`. Credits start at the downstream capacity and come back one cycle after each downstream pop.', refs: ['sim/simx/regslice.h:58-68', 'sim/simx/regslice.h:74-89'] },
    { id: 'R9', title: 'DelayBuffer(latency)', text: '`In` holds the packets in flight (capacity `size_for(latency)`). The head leaves through `Out.try_send(pkt, 1)` once `arrival + latency − 1 ≤ now`, so it lands on `arrival + latency`.', refs: ['sim/simx/delay_buffer.h:41-43', 'sim/simx/delay_buffer.h:48-50', 'sim/simx/delay_buffer.h:57-62'] },
  ],

  // ------------------------------------------------------------------ building blocks (tabs)
  blocks: [
    {
      id: 'simobject', label: 'SimObject', title: '`SimObject<Impl>`: a module that ticks',
      body: [
        'A hardware block. Derive from `SimObject<Self>` (CRTP), hold your [[simchannel]]s as plain members, and implement `on_tick()` (once per cycle) and, if you have state to clear, `on_reset()`. Build it only through `Self::Create(args…)`, which forwards to `SimPlatform::create_object` and registers it; the platform keeps the owning `shared_ptr`.',
        '- The hooks must be `protected`: `create_object` has a `static_assert` that rejects public ones. The class also needs `friend class SimObject<Self>`.',
        '- **Auto-skip.** `create_object` compares `&Impl::on_tick` with the base class no-op. An object that does not override it is never put on a scan list, so a pure plumbing object costs nothing per cycle. Do not write an empty `on_tick()`. A multi-level CRTP chain is conservatively kept active.',
        '- **Tick gating.** An object can call `tick_sleep()` from `on_tick()` when it provably has no work. Sending a packet toward one of its endpoint channels calls `wake_module` before the packet arrives ([[tick-sleep]]).',
      ].join('\n'),
      show: ['simobject', 'createObject'],
      refs: ['sim/common/simobject.h:1047', 'sim/common/simobject.h:1100', 'sim/common/simobject.h:84', 'sim/common/simobject.h:848', 'docs/designs/simobject.md:94'],
    },
    {
      id: 'simchannel', label: 'SimChannel', title: '`SimChannel<Pkt>`: a typed wire with storage',
      body: [
        '`SimChannel<Pkt>(owner, capacity = 2)` is the only data path between modules. Latency is the `send` delay and occupancy is the capacity, so a pipelined unit needs no internal stage queue.',
        '- **Endpoint vs forwarding.** An endpoint owns a `RingQueue` and is read with `empty()`, `peek()`, `pop()`. After `bind(&sink)` a channel is *forwarding*: it never stores, the delivery event calls the sink\'s `receive_packet`, and `full()`, `size()` and `capacity()` answer for the endpoint at the end of the chain. `bind` is one-shot, and reading from a forwarding channel asserts.',
        '- **Three binds.** Exact type; an explicit converter lambda; or implicit `Pkt → U` conversion. The converter runs on the upstream side at delivery.',
        '- **`pending_count` vs `queue_size`.** A packet sent with delay > 0 is *in flight* in the event wheel: counted in `pending_count_`, not yet in the queue. `full()` adds the two, so capacity is enforced at send time and a producer cannot oversubscribe a small queue by issuing many delayed packets ([[pending-count]]). The playground below shows it.',
        '- **`tx_callback`.** Fires on the delivery cycle, before the packet is queued or forwarded. `DelayBuffer` uses it to time-stamp arrivals; `ProcessorImpl` uses it to count DRAM reads and writes.',
        '- **Registered ready.** `set_registered_ready(true)` makes a slot freed this cycle visible to producers only next cycle, the way a registered `full` flag behaves ([[registered-ready]]). The LSU, operand collector and SFU inputs turn it on.',
      ].join('\n'),
      show: ['channelFull', 'channelReserve', 'channelRecv'],
      refs: ['sim/common/simobject.h:667', 'sim/common/simobject.h:707-727', 'sim/common/simobject.h:747', 'sim/common/simobject.h:791', 'sim/common/simobject.h:745', 'sim/simx/lsu_unit.cpp:165', 'sim/simx/opc_unit.cpp:36', 'sim/simx/sfu_unit.cpp:78', 'sim/simx/processor.cpp:227-233|tx_callback on DRAM'],
    },
    {
      id: 'simeventlink', label: 'SimEventLink', title: '`SimEventLink<Msg>`: a strobe, not a stream',
      body: [
        'A one-way control-plane link for sporadic strobes: doorbells, barrier arrive and resume, completion kicks ([[simeventlink]]). Both ends are members. The receiver binds a member-function handler to its end, and the sender\'s end is wired to it at elaboration with the same `bind()` idiom channels use.',
        '`send(msg, delay ≥ 1)` cannot fail and cannot be refused. The handler runs in the **receiver\'s** execution context at cycle `C + delay`, with same-cycle deliveries merged in a fixed `(due, src, seq)` order so serial and multi-threaded runs agree. It is the only legal way to trigger behavior in a module of another [[execution-domain]].',
        'SimX uses it for the global barrier: each `Core` has a `gbar_arrive_out` bound to its `Cluster`\'s handler, and a resume link fans back out per core.',
      ].join('\n'),
      table: {
        columns: [{ key: 'a', label: '' }, { key: 'b', label: 'SimEventLink' }, { key: 'c', label: 'SimChannel' }],
        rows: [
          { a: 'Traffic', b: 'sporadic strobe', c: 'stream' },
          { a: 'Refusable?', b: 'no, delivery cannot fail', c: 'yes, `try_send` fails when full' },
          { a: 'Consumer code', b: 'none: the bound handler is invoked', c: 'polls `empty()`/`peek()`/`pop()`' },
          { a: 'Occupancy', b: 'meaningless', c: 'queue depth + delay are the timing model' },
          { a: 'Hardware analog', b: 'a strobe or doorbell wire', c: 'a valid/ready pipe with a FIFO' },
        ],
        cite: 'docs/designs/simobject.md:282-288',
      },
      show: ['eventLink', 'gbarBind'],
      refs: ['sim/common/simobject.h:957', 'sim/common/simobject.h:994', 'sim/simx/cluster.cpp:73-74', 'sim/simx/processor.cpp:74-75'],
    },
    {
      id: 'simplatform', label: 'SimPlatform', title: '`SimPlatform`: the engine',
      body: [
        'A singleton that owns every object, drives the tick loop and holds the event queues ([[simplatform]]).',
        '- **Creation order is tick order.** `create_object` pushes an object on its domain\'s scan list when it overrides `on_tick`. Within a domain, objects tick in that order every cycle, so who is built first matters for same-cycle visibility ([[tick]]).',
        '- **Events.** `schedule` puts a delivery on the per-domain [[timing-wheel]] (4096 buckets, indexed by `cycle & 4095`; an event whose cycle has not come round yet stays in its bucket) or, for delay 0, on the immediate list as a [[delta-event]]. A channel send uses the typed `SimChannelEvent`; `SimPlatform::schedule(func, pkt, delay, domain)` runs an arbitrary callback.',
        '- **Quiescence.** `idle()` is true when no packet is in flight and no cross-domain call is pending. Host loops must use it, not their own predicate: `ProcessorImpl::run` stops when no cluster is running **and** `idle()` ([[sim-idle]]).',
        '- **Two kernels.** `simobject.h` is the timed kernel. Building with `-DSIMX_FUNCTIONAL` swaps in `simobject_functional.h`: every delay becomes one cycle and `full()` is always false, so cycle counts are not physical ([[functional-kernel]]). This page explains the timed kernel.',
      ].join('\n'),
      show: ['schedule', 'idle'],
      refs: ['sim/common/simobject.h:231', 'sim/common/simobject.h:360-361', 'sim/common/simobject.h:367-374', 'sim/common/simobject.h:260', 'sim/simx/processor.cpp:384', 'sim/simx/types.h:38-42', 'docs/designs/simobject.md:494'],
    },
    {
      id: 'regslice', label: 'RegSlice', title: '`RegSlice<T>`: a credit-gated register stage',
      body: [
        'A registered pipeline stage that sits where a channel chain crosses an [[execution-domain]] ([[regslice]]). It owns an `In` and an `Out` channel. Each tick, if `In` has a packet **and** a credit is available, it sends the packet on `Out` with its fixed `delay_`, spends a credit and pops `In`.',
        '- **Credits** are initialised to the downstream endpoint\'s capacity at reset. A pop on that endpoint returns a credit through a deferred call that lands one cycle later, so the stall decision reads only the local counter and never the foreign endpoint\'s `full()`. `Out.send` therefore cannot overflow the sink.',
        '- `delay` must be at least 1. `Out.mark_boundary()` tells the topology check this chain is registered.',
        '- It is owned by the **sending** domain. `Socket` puts one on every memory port (`MemReqSlice` = `RegSlice<MemReq>`), and the launch bus uses them ([[launch-lane]]).',
      ].join('\n'),
      show: ['regslice'],
      refs: ['sim/simx/regslice.h:33', 'sim/simx/types.h:2097-2098', 'sim/simx/socket.cpp:237-238', 'sim/simx/processor.cpp:93-94'],
    },
    {
      id: 'delaybuffer', label: 'DelayBuffer', title: '`DelayBuffer<T>`: latency without losing throughput',
      body: [
        'An elastic buffer with a fixed latency ([[delaybuffer]]). A packet that reaches `In` on cycle `t` leaves through `Out` to arrive on cycle `t + latency`, one per cycle at full throughput.',
        '- `In` is sized `size_for(latency)` = (`2^ceil(log2 latency)` when latency > 1, else 0) + 2, so it can hold every packet in flight at full rate. The latency is stored **inside the buffer**, not in slots of the downstream channel.',
        '- Each arrival is time-stamped by a `tx_callback`; the head moves on when `arrival + latency − 1 ≤ now` and `Out.try_send(pkt, 1)` succeeds. It goes to sleep when `In` is empty.',
        '- Used for the L1 links (`socket.cpp`), the L2 links (`cluster.cpp`) and, since `532d749`, the control link in `processor.cpp`. Its latency knobs are `VX_CFG_L1_LINK_LATENCY`, `VX_CFG_L2_LINK_LATENCY` and `VX_CFG_KMU_LINK_LATENCY`.',
      ].join('\n'),
      show: ['delaybuf'],
      refs: ['sim/simx/delay_buffer.h:28', 'sim/simx/socket.cpp:339', 'sim/simx/cluster.cpp:132', 'sim/simx/processor.cpp:98'],
    },
    {
      id: 'tfifo', label: 'TFifo', title: '`TFifo<T>`: a fixed-delay FIFO for pipeline latches',
      body: [
        'A thin `SimObject` around one channel with a push delay ([[tfifo]]): `try_push` is `channel_.try_send(value, delay_)`, and `empty`, `full`, `size`, `peek`, `pop` forward to the channel. It has no `on_tick`, so it is auto-skipped and costs nothing per cycle.',
        'Use it for a pipeline register between stages that the owner reads directly. The core\'s fetch and decode latches are `TFifo<instr_trace_t*>(…, 1, 2)`, the instruction buffers use `(…, 1, VX_CFG_IBUF_SIZE + 1)`, and each cache bank pipelines requests through one sized by its latency. Because `idle()` counts packets in a `TFifo`\'s channel, a draining cache pipeline keeps the launch alive.',
      ].join('\n'),
      show: ['tfifo'],
      refs: ['sim/simx/types.h:1442', 'sim/simx/core.cpp:125', 'sim/simx/core.cpp:169', 'sim/simx/mem/cache.cpp:805|cache bank pipe_req_'],
    },
    {
      id: 'domains', label: 'Domains', title: 'Execution domains and `SIMX_MT`',
      body: [
        'The platform splits the design into [[execution-domain]]s. Domain 0 is the uncore (memory system, KMU, host-facing blocks). Each `Socket` calls `alloc_domain()` and opens a `DomainScope`, so every object it creates, including its cores, inherits that domain.',
        '- **Parallel runs.** Define `SIMX_MT=<T>` in the build\'s `CONFIGS` and `types.h` resolves it to `SIMX_NUM_WORKERS`; the domains then run on `T` lockstep worker threads. The executor guarantees bit-identical cycles for every `T`: per-domain state has one owner, and cross-domain deliveries merge in `(due, src, seq)` order ([[simx-mt]]).',
        '- **Boundary rule.** A chain that crosses a domain must contain a `RegSlice`. At the first reset, `validate_topology` prints `SIMX-MT: unregistered cross-domain edge` for any that do not and caps execution at one thread.',
        '- **Lint.** `ci/check_simx_mt_boundary.sh` greps `sim/simx` for `cross_call`, `->domain()`, atomics, threads and locks. Model code never carries threading vocabulary; the framework does.',
      ].join('\n'),
      show: ['domainScope', 'mtBoundary'],
      refs: ['sim/common/simobject.h:304', 'sim/common/simobject.h:1171-1207', 'sim/simx/types.h:60', 'sim/simx/socket.cpp:52', 'ci/check_simx_mt_boundary.sh', 'docs/designs/simobject.md:454'],
    },
  ],

  // ------------------------------------------------------------------ one tick (stepper)
  // active ids refer to nodes in the tick diagram; hl are line numbers inside the `tickBody` excerpt (starts at 1301).
  tickSteps: [
    { title: 'The host calls `tick()`', tag: 'host', active: ['host'], hl: [],
      body: '`ProcessorImpl::run` calls `SimPlatform::tick()` in a loop. On the first call the platform decides how many worker threads to use (`init_mt`). With one worker, which is the default, it takes the **serial reference path** shown in the code below. Everything between two `tick()` calls belongs to the host, which may read any module\'s state.',
      refs: ['sim/common/simobject.h:1275', 'sim/simx/processor.cpp:359'] },
    { title: 'Start of cycle: drain deferred calls', tag: 'domain', active: ['drain'], hl: ['1321-1327'],
      body: 'For each [[execution-domain]], `tick_domain` first runs the cross-domain calls that are due, in `(due, src, seq)` order. These are credit returns for `RegSlice`s, `SimEventLink` messages, and sends that cross a domain boundary. A call made in cycle `t` is due at `t+1`, so it is always applied before any object ticks in the next cycle.',
      refs: ['sim/common/simobject.h:1325-1327', 'sim/common/simobject.h:497-529'] },
    { title: 'Settle leftover delta events', tag: 'domain', active: ['imm0'], hl: ['1328-1330'],
      body: 'Any delay-0 event still queued (for instance one sent by the host between ticks) fires now, before the first object runs.',
      refs: ['sim/common/simobject.h:1328-1330', 'sim/common/simobject.h:1381-1394'] },
    { title: 'Tick every active object in creation order', tag: 'objects', active: ['objA', 'objB', 'objN'], hl: ['1331-1337'],
      body: 'The domain\'s scan list holds every object that overrides `on_tick`, in the order `Create` was called. Objects that called `tick_sleep()` are skipped. Inside `on_tick`, an object reads its input channels (`empty`, `peek`, `pop`), checks `full()` on its outputs, and calls `send`. **What it sees depends on its position in the list**: that is [[tick]] order.',
      refs: ['sim/common/simobject.h:1331-1337', 'sim/common/simobject.h:84'] },
    { title: 'After each object: settle delta events', tag: 'objects', active: ['immA', 'immB', 'dA'], hl: ['1338-1340'],
      body: 'A `send(pkt, 0)` made by object A becomes an immediate event. It fires right after A returns, so objects that tick **after** A already see the packet in this cycle (B in the diagram), while objects that ticked before A see it next cycle. Use delay 0 only for genuine combinational paths; the default `delay = 1` is a registered hop.',
      refs: ['sim/common/simobject.h:1338-1340', 'sim/common/simobject.h:1127-1134'] },
    { title: 'Advance the clock', tag: 'clock', active: ['inc'], hl: ['1310-1311'],
      body: '`++cycles_`. From here until the next tick, `cycles()` returns `t+1`. Packets sent with delay `d` are due at `cycles() + d`, counted from the cycle in which the sender ran.',
      refs: ['sim/common/simobject.h:1310-1311', 'sim/common/simobject.h:245-247'] },
    { title: 'Deliver the wheel events for the new cycle', tag: 'delivery', active: ['deliver', 'd1'], hl: ['1314-1316'],
      body: '`fire_bucket` runs every event whose cycle is now due: a channel event calls `receive_packet`, which runs the `tx_callback`, follows the bind chain, decrements `pending_count_` and pushes the packet on the endpoint queue. A `send(pkt, 1)` from cycle `t` lands here, at the end of cycle `t`, and every object sees it when it ticks in cycle `t+1`.',
      refs: ['sim/common/simobject.h:574-592', 'sim/common/simobject.h:852-868'] },
    { title: 'Back in the host: is the launch over?', tag: 'host', active: ['host'], hl: [],
      body: 'The run loop checks whether any cluster is still running and whether `SimPlatform::idle()` holds (no undelivered packet, no pending cross-domain call). Only when both say "done" does the launch end ([[sim-idle]]). The launch page covers what "running" means.',
      refs: ['sim/simx/processor.cpp:384', 'sim/common/simobject.h:260'] },
  ],

  // ------------------------------------------------------------------ object graph details
  graph: {
    launch: {
      kmu: { title: '`Kmu` (`kmu`)', where: 'uncore, domain 0', body: 'One per processor. It owns `bus_out[i]`, one forwarding channel per core, and `credit_in[i]`, one endpoint per core with capacity `LAUNCH_CREDITS`, "room for every outstanding credit, so a long control link never holds a credit back on the core side". It decides a lane is ready with `!bus_out.at(c).full() && inflight_[c] < LAUNCH_CREDITS`, which reads only its own lane and its own counter, never the consumer ([[kmu]], [[launch-credit]]).', refs: ['sim/simx/processor.cpp:52', 'sim/simx/kmu/kmu.h:48', 'sim/simx/kmu/kmu.cpp:24', 'sim/simx/kmu/kmu.cpp:132', 'sim/simx/kmu/kmu.cpp:154'] },
      linkreq: { title: '`kmu-link-req<i>`: `DelayBuffer<kmu_req_t>`', where: 'uncore, domain 0; only built when `VX_CFG_KMU_LINK_LATENCY > 1`', body: 'Latency `VX_CFG_KMU_LINK_LATENCY − 1`, so the extra latency is stored in the buffer. `bus_out[i]` binds to its `In`, and its `Out` binds to the lane slice\'s `In`. At latency 1 it does not exist and `bus_out[i]` binds straight to the slice, which is "stock Vortex".', refs: ['sim/simx/processor.cpp:90', 'sim/simx/processor.cpp:96-101'] },
      lane: { title: '`kmu-lane<i>`: `RegSlice<kmu_req_t>`', where: 'uncore, domain 0 (the sending domain)', body: 'A 1-cycle registered crossing into the core\'s domain. Its credits equal the capacity of the dispatcher\'s `bus_in`, which is `LAUNCH_CREDITS`. It sends with delay 1, so a CTA the KMU pushes in cycle `t` is visible to the dispatcher in cycle `t+1` (at latency 1). It is the object that makes the cross-domain edge legal.', refs: ['sim/simx/processor.cpp:93-94', 'sim/simx/processor.cpp:104'] },
      disp: { title: '`CtaDispatcher` (inside the core\'s `Scheduler`)', where: 'the core\'s socket domain', body: '`bus_in` is an endpoint with capacity `Kmu::LAUNCH_CREDITS`. The dispatcher pops it only on **admission**, and an unadmitted CTA keeps the lane\'s credit. On admission it sends one `uint8_t` on `credit_out` with delay 0 ([[cta-dispatcher]]).', refs: ['sim/simx/cta_dispatcher.cpp:25', 'sim/simx/cta_dispatcher.cpp:191', 'sim/simx/cta_dispatcher.cpp:193', 'sim/simx/processor.cpp:104', 'sim/simx/processor.cpp:113'] },
      cslice: { title: '`kmu-credit<i>`: `RegSlice<uint8_t>`', where: 'the core\'s socket domain', body: 'Created inside `DomainScope core_scope(core)` so the **core\'s** partition owns it, which makes its output the registered crossing back into the uncore. Its credits equal the capacity of `credit_in` (`LAUNCH_CREDITS`).', refs: ['sim/simx/processor.cpp:105-112', 'sim/simx/processor.cpp:113'] },
      linkcred: { title: '`kmu-link-credit<i>`: `DelayBuffer<uint8_t>`', where: 'uncore, domain 0; only built when `VX_CFG_KMU_LINK_LATENCY > 1`', body: 'Sits after the credit slice and before `kmu_->credit_in[i]`, with the same `LATENCY − 1` as the request side, so a credit takes `VX_CFG_KMU_LINK_LATENCY` cycles to come back.', refs: ['sim/simx/processor.cpp:114-118', 'sim/simx/processor.cpp:120'] },
    },
    mem: {
      core: { title: '`Core` (`cluster0-socket0-core0`)', where: 'socket domain', body: 'Names are built with `snprintf("%s-core%d", socket_name, i)`, so a core is `cluster0-socket0-core0`. Every object a socket builds, including its cores, caches and links, is created inside the socket\'s `DomainScope` ([[execution-domain]]).', refs: ['sim/simx/socket.cpp:52', 'sim/simx/socket.cpp:327-329'] },
      l1link: { title: '`…-l1link<core>-req<port>`: `DelayBuffer<MemReq>`', where: 'socket domain; built when `VX_CFG_L1_LINK_LATENCY != 0`', body: 'The link from a core\'s port to the D$, `VX_CFG_L1_LINK_LATENCY` cycles each way; there is a matching `-rsp` buffer. With latency 0 the channels bind directly. The memory page covers what travels on it ([[memreq]]).', refs: ['sim/simx/socket.cpp:334-349'] },
      l1: { title: 'L1 D$ and arbiter', where: 'socket domain', body: '`<socket>-dcache` is a `CacheCluster`. Its memory port reaches the socket boundary through `<socket>-l1_arb<i>` (a `MemArbiter`), or `<socket>-mem_arb0` when texture, ray-tracing or DXA units share the port ([[l1-cache]]).', refs: ['sim/simx/socket.cpp:90-92', 'sim/simx/socket.cpp:301-303', 'sim/simx/socket.cpp:259-260'] },
      breq: { title: '`…-breq<port>`: `MemReqSlice` = `RegSlice<MemReq>`', where: 'socket domain; the response slice `…-brsp<port>` is owned by domain 0', body: 'The registered socket memory interface. Each direction of every socket memory port crosses the domain boundary through a `RegSlice` owned by its producing domain: requests socket-side, responses uncore-side. This is the same cut the launch bus makes.', refs: ['sim/simx/socket.cpp:228-248', 'sim/simx/types.h:2097-2098'] },
      l2link: { title: '`cluster0-l2link-req<port>`: `DelayBuffer<MemReq>`', where: 'uncore, domain 0; built when `VX_CFG_L2_LINK_LATENCY != 0`', body: 'The link from a socket\'s memory port to its L2, built like the control link and the L1 link: a `DelayBuffer` per direction.', refs: ['sim/simx/cluster.cpp:127-143', 'sim/simx/cluster.cpp:193-194'] },
      l2: { title: '`cluster0-l2cache`: `Cache`', where: 'uncore, domain 0', body: 'One per cluster. A disabled L2 is built with the bypass flag and passes traffic through ([[l2-cache]]). When the command processor writes into this cache it is built under `LaunchKeepScope` ([[launch-keep-scope]]).', refs: ['sim/simx/cluster.cpp:80-86', 'sim/simx/cluster.cpp:121-122'] },
      l3: { title: '`l3cache`: `Cache`', where: 'uncore, domain 0', body: 'One per processor. Each cluster\'s memory ports bind straight to it, with no `DelayBuffer`. The data link in the study\'s plan (a latency and bandwidth limit on each chiplet-to-L3 path) would attach here ([[l3-cache]]).', refs: ['sim/simx/processor.cpp:127-128', 'sim/simx/processor.cpp:177-182', 'project/docs/checkin.md:46'] },
      dram: { title: '`dram`: `Memory`', where: 'uncore, domain 0', body: 'The DRAM model. It is bound to the L3 ports, with `tx_callback`s counting reads and writes. Like the L3 it is built under `LaunchKeepScope` when the CP writes into the last-level cache.', refs: ['sim/simx/processor.cpp:60', 'sim/simx/processor.cpp:220-222'] },
    },
  },

  // ------------------------------------------------------------------ reset table
  resetRows: [
    { what: 'Objects with `on_reset()`', full: 'All of them reset', launch: 'All except objects built under a `LaunchKeepScope`', refs: ['sim/common/simobject.h:1249-1252', 'sim/common/simobject.h:1215-1219'] },
    { what: 'Events in the wheel and delta lists', full: 'Dropped', launch: 'Kept: their events stay scheduled', refs: ['sim/common/simobject.h:1230-1247', 'sim/common/simobject.h:1212-1213'] },
    { what: 'Deferred cross-domain calls', full: 'Dropped', launch: 'Kept', refs: ['sim/common/simobject.h:1259-1268'] },
    { what: 'Cycle counter', full: '`cycles_ = 0`, `reset_gen_` bumped', launch: 'Not touched: time keeps counting', refs: ['sim/common/simobject.h:1270-1272', 'sim/common/simobject.h:1213'] },
    { what: 'Tick gating', full: 'Every object re-armed', launch: 'Every object re-armed', refs: ['sim/common/simobject.h:1254-1257', 'sim/common/simobject.h:1220-1222'] },
    { what: 'Topology check', full: 'Runs once, first time', launch: 'No', refs: ['sim/common/simobject.h:1226'] },
  ],
};

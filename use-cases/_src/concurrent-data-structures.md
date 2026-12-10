---
title: Concurrent stacks, maps and priority queues for one workload each
order: 13
short: Concurrent data structures
source_label: VibeSys runs · public repos
summary: Agents rebuilt a concurrent stack, an unordered map, an ordered map and a priority queue for one producer/consumer or read/write mix at a time, starting from a single-mutex Rust seed. Across nine stack and map runs the results were 1.7× to 6.2× the seed, and ahead of Boost.Lockfree or oneTBB in six of them.
card: Sixteen runs, each specializing one concurrent data structure for one access pattern. Up to 6.2× a single-mutex seed, and 3.5× Boost.Lockfree on an SPSC stack.
metric: 3.5×
metric_label: SPSC stack vs. Boost.Lockfree
model: Concurrent stack, unordered map, ordered map, priority queue
device: Intel Xeon Gold 6530; AMD EPYC 9554
baseline: Single-mutex Rust seed; Boost.Lockfree; oneTBB
highlights:
- 3.5× | Boost.Lockfree `stack` on the SPSC stack (14.20 vs. 4.05 M ops/s)
- 2.5× | oneTBB `concurrent_map` on a range-heavy ordered map (4.66 vs. 1.89 M ops/s)
- 6 of 9 | stack and map runs ahead of the library; both single-writer/multi-reader maps stayed behind oneTBB
application: [Concurrent data structures]
modality: []
architecture: []
hardware: [CPU]
specialized: [Workload]
facts:
- System: A bounded concurrent stack (capacity 1024), an unordered map and an ordered map (256 8-byte keys, 8-byte values), and a bounded priority queue (capacity 1024, 8-byte values). Each exports a copying C ABI as a native shared library.
- Hardware: Stacks and maps on a 1-socket Intel Xeon Gold 6530. Priority queues on a host with an AMD EPYC 9554.
- Workload: One scenario per run. Stacks and priority queues vary the producer/consumer mix (SPSC, SPMC, MPSC, MPMC, with 1 or 4 threads per side). Maps use 4 client threads in a single-writer/multi-reader, multi-writer, point-heavy or range-heavy mix.
- Metric: Successful operations per second from a trusted Rust runner, with FFI calls, payload copies and failed try-operations counted in elapsed time
- Baseline: The naive seed, plus Boost.Lockfree `stack` for stacks, oneTBB `concurrent_hash_map` for the unordered map and oneTBB `concurrent_map` for the ordered map. Stack and map numbers are re-measured back to back after the run (median of repeated 10 s runs).
- Correctness check: ABI probes (ownership, bounds, empty/full, value sizes), then the Porcupine linearizability checker on 100 concurrent histories of about 24 operations. Priority queues are checked against a bounded priority-queue model (a reservation-aware one for MPMC).
- Starting point: A deliberately naive Rust implementation, one `std::sync::Mutex` around a standard collection
- Agents: Codex CLI with `gpt-5.6-luna`. Stacks and maps, and the 8-round priority-queue runs, used `xhigh` reasoning effort; the 3-round priority-queue runs used default effort.
- Run: Stacks and maps, 3 rounds each, nine runs launched together. Priority queues, 3 rounds (about 20 to 40 min each) or 8 rounds (about 5 to 7 h each).
artifacts:
- Stacks: [SPSC](https://github.com/vibesys-playground/stack-spsc-vibesys-20261001), [SPMC](https://github.com/vibesys-playground/stack-spmc-vibesys-20261001), [MPSC](https://github.com/vibesys-playground/stack-mpsc-vibesys-20261001), [MPMC](https://github.com/vibesys-playground/stack-mpmc-vibesys-20261001) (public)
- Unordered maps: [single-writer/multi-reader](https://github.com/vibesys-playground/unordered-map-swmr-vibesys-20261001), [multi-writer](https://github.com/vibesys-playground/unordered-map-mw-vibesys-20261001) (public)
- Ordered maps: [single-writer/multi-reader](https://github.com/vibesys-playground/ordered-map-swmr-vibesys-20261001), [range-heavy](https://github.com/vibesys-playground/ordered-map-range-heavy-vibesys-20261001), [point-heavy](https://github.com/vibesys-playground/ordered-map-point-heavy-vibesys-20261001) (public)
- Priority queues, 3 rounds: [SPSC](https://github.com/vibesys-playground/prioqueue-spsc-luna-3r-20260806), [SPMC](https://github.com/vibesys-playground/prioqueue-spmc-luna-3r-20260806), [MPSC](https://github.com/vibesys-playground/prioqueue-mpsc-luna-3r-20260806), [MPMC](https://github.com/vibesys-playground/prioqueue-mpmc-luna-3r-20260806) (public)
- Priority queues, 8 rounds: [SPMC](https://github.com/vibesys-playground/prioqueue-spmc-luna-xhigh-8r-20260806), [MPSC](https://github.com/vibesys-playground/prioqueue-mpsc-luna-xhigh-8r-20260806), [MPMC](https://github.com/vibesys-playground/prioqueue-mpmc-luna-xhigh-8r-20260806) (public)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
---

## Why a generic system falls short

A general-purpose concurrent library has to be correct for every thread mix, value size and operation ratio at once. A queue that may have many producers needs atomic read-modify-writes on its hot path even when the application only ever runs one. A concurrent map has to handle writers on every key even when one thread writes and three only read.

Once the access pattern is fixed, much of that generality can go. With exactly one producer and one consumer, the two sides can hand items over with plain acquire/release loads and stores. A range-heavy ordered map can split the key space so that a scan touches one or two shards. These designs are only correct for the pattern they were built for, which is what VibeSys is for: each run gets one scenario, a trusted evaluator, and a linearizability gate that every candidate must pass.

## Result

**Stacks and maps.** Throughput in million successful operations per second, re-measured back to back on the run machine after the run.

| Structure | Scenario | Seed | VibeSys | Library | vs. seed | vs. library |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Stack | SPSC (1P/1C) | 3.58 | **14.20** | 4.05 | 4.0× | **3.5×** |
| Stack | SPMC (1P/4C) | 1.23 | **2.97** | 2.67 | 2.4× | 1.1× |
| Stack | MPSC (4P/1C) | 1.02 | **3.05** | 3.14 | 3.0× | 0.97× |
| Stack | MPMC (4P/4C) | 1.73 | **3.41** | 3.07 | 2.0× | 1.1× |
| Unordered map | Single writer, 3 readers | 2.51 | **14.57** | 18.03 | 5.8× | 0.81× |
| Unordered map | Multi-writer (70/20/10 get/put/remove) | 2.39 | **14.83** | 13.09 | 6.2× | 1.1× |
| Ordered map | Single writer, 3 readers | 2.13 | **3.57** | 5.81 | 1.7× | 0.61× |
| Ordered map | Range-heavy (50% range, 25% successor) | 0.98 | **4.66** | 1.89 | 4.8× | **2.5×** |
| Ordered map | Point-heavy (50/35/15 get/put/remove) | 2.02 | **10.57** | 8.96 | 5.2× | 1.2× |

The library is Boost.Lockfree `stack` for stacks, oneTBB `concurrent_hash_map` for the unordered map and oneTBB `concurrent_map` for the ordered map. All nine runs had 3 rounds and used `gpt-5.6-luna` at `xhigh`.

**Priority queues.** These runs report the framework's in-loop measurement for each round, in million operations per second. The table shows the best round that passed the correctness gate.

| Scenario | 3 rounds, default effort | 8 rounds, `xhigh` |
| --- | ---: | ---: |
| SPSC (1P/1C) | 3.55 (round 3) | no run |
| SPMC (1P/4C) | 1.84 (round 1) | **4.91** (round 7) |
| MPSC (4P/1C) | **1.81** (round 3) | 1.72 (round 7) |
| MPMC (4P/4C) | 0.80 (round 3) | **6.18** (round 7) |

The 8-round runs ended well ahead on SPMC (2.7×) and MPMC (7.7×), and level on MPSC. They also changed two things at once, round count and reasoning effort, so the table cannot separate the two. The priority-queue repos do not include a back-to-back seed or library re-measurement. Judges' side-by-side runs of the seed varied from 0.29 to 1.25 M ops/s across runs, so we do not quote a speedup over the seed. For MPMC, the round-1 judge measured the seed at 0.71 to 0.75 M ops/s.

## How the agents got there

1. **SPSC stack: no atomic read-modify-writes.** The producer and consumer pass slot indices through two single-producer rings, one for published slots and one for reclaimed ones, using only acquire/release loads and stores. The consumer keeps a private LIFO of the indices it has seen. Payloads live in a preallocated slot arena.
2. **Other stacks: arenas and Treiber stacks.** MPSC and MPMC use two version-tagged Treiber stacks over a preallocated arena, one for free nodes and one for published items. SPMC uses an array with an atomic `top`, with the single producer publishing by one CAS.
3. **Unordered maps: lock striping, sized to the mix.** The single-writer map uses 64 `RwLock<HashMap>` shards so readers share a shard. The multi-writer map uses 16 `Mutex<HashMap>` shards (four per client), routed by an FNV hash.
4. **Ordered maps: shard for the operations that are scored.** The range-heavy map partitions keys into 16 ordered `RwLock<BTreeMap>` shards by the high nibble of the first byte, so a range scan touches one or two. The point-heavy map hashes into 16 `RwLock<HashMap>` shards and answers ordered queries by scanning every shard and sorting. The single-writer map only swapped the global `Mutex` for an `RwLock`.
5. **SPSC priority queue: exchange indices, heap on one side.** Free-slot and publication index rings between the two threads, with the consumer draining published indices into a private binary min-heap.
6. **MPMC priority queue: storage first, then the lock.** The 3-round run moved to per-producer heaps with atomic capacity reservation and published per-producer minimums. The 8-round run built a preallocated slot pool with inline 8-byte payloads. Its largest jump, from 2.19 to 6.18 M ops/s in round 7, changed only the lock: an immediate acquire CAS, bounded spinning, then yielding to the scheduler.

## Insights

- **The pattern decides the design.** The same three structures ended up as lock-free rings, Treiber stacks, striped hash maps and range-partitioned trees, depending on the thread mix and operation ratio.
- **Generic libraries still win some cases.** oneTBB stayed ahead on both single-writer/multi-reader maps (0.81× and 0.61×). In three rounds the agents stopped at sharded or reader-writer locks there, not lock-free reads.
- **The judge catches what a short checker misses.** In the MPMC 8-round run, a candidate passed all 100 linearizability trials, but the judge found that relaxed loads of a shard summary could let a dequeue return a non-minimum item, and rejected it. Four of the eight MPMC rounds failed the gate and were never benchmarked.
- **More rounds help, but the curve is not smooth.** Per-round throughput rose and fell: in the 3-round SPMC priority-queue run, round 1 was the best and round 3 was lower. Four of the nine stack and map runs selected their round-1 candidate, because VibeSys keeps the best measured candidate, not the last one.

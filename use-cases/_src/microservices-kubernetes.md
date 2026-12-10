---
title: Microservices on Kubernetes with correctness gates and OpenTelemetry
order: 14
short: Microservices on Kubernetes
source_label: VibeSys runs · public repos
summary: Agents optimized the source of two microservice benchmarks, Train Ticket and DeathStarBench Social Network, under a fixed Kubernetes topology, with a semantic correctness gate before every benchmark. With an OpenTelemetry profile required before each round, Train Ticket throughput rose 29.8% over the unchanged source in matched trials.
card: Two microservice benchmarks on Kubernetes, three rounds each, with and without tracing. With OpenTelemetry profiles, Train Ticket throughput rose 29.8% in matched trials.
metric: +29.8%
metric_label: Train Ticket throughput, OTel-guided
model: Train Ticket; DeathStarBench Social Network
device: Local Kubernetes (kind) cluster
baseline: Unchanged upstream source
highlights:
- +29.8% | Train Ticket throughput with OTel-guided rounds (1,282 → 1,665 ops/s, zero failures)
- −2.26% | Social Network read p50 from a one-line Memcached pooling fix (3.72 → 3.64 ms)
- 1:15 to 1:50 | wall time per three-round campaign, 14 to 15 model calls each
application: [Microservices]
modality: []
architecture: []
hardware: [CPU]
specialized: [Workload]
facts:
- System: [Train Ticket](https://github.com/FudanSELab/train-ticket) (Java, MongoDB-backed), with six services evaluated: config, station, train, travel, route and price. [DeathStarBench Social Network](https://github.com/delimitrou/DeathStarBench) (C++ and Thrift, with Memcached and MongoDB).
- Hardware: A local kind Kubernetes cluster on one x86_64 host (256 CPUs, 1.5 TB RAM). Each evaluation builds images and deploys into a fresh namespace.
- Workload: Train Ticket, closed loop at concurrency 128, three trials of 300 s warmup plus 30 s measurement. Social Network, open loop at 300 operations/s (50% user-timeline reads, 40% home-timeline reads, 10% compose plus read-your-write).
- Metric: Train Ticket, logical operations per second with zero failed operations. Social Network, p50 latency of scored read operations.
- Baseline: The unchanged upstream source, deployed with the same manifests, measured in matched trials (three per arm)
- Correctness check: A Kubernetes accuracy gate before every benchmark. Train Ticket ran 34,570 to 48,851 checks over contracts, strict schemas, the seed catalog, referential integrity, randomized CRUD, read-your-write, update and delete visibility, and stale indexes. Social Network ran a 6,000-operation semantic workload covering ordering, pagination, visibility, identity, compose read-your-write and persistence-backed paths.
- Starting point: Upstream source. Manifests, replica counts, resources, tracing and service topology were fixed; only application code or its build could change.
- Agents: Codex CLI with `gpt-5.6-luna` at `xhigh`. In the OTel campaigns, the objective required an OpenTelemetry profile before each round's plan.
- Run: Four three-round campaigns on 2026-09-23, 1h15m to 1h50m of wall time each
artifacts:
- [Train Ticket campaign](https://github.com/vibesys-playground/train-ticket-vibesys-20260923) (public)
- [Train Ticket campaign with OpenTelemetry](https://github.com/vibesys-playground/train-ticket-vibesys-otel-20260923) (public)
- [Social Network campaign](https://github.com/vibesys-playground/social-network-vibesys-20260923) (public)
- [Social Network campaign with OpenTelemetry](https://github.com/vibesys-playground/social-network-vibesys-otel-20260923) (public)
- [Train Ticket read-only monolith](https://github.com/vibesys-playground/train-ticket-monolith-40k-v4-20260720) (public)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
---

## Why a generic system falls short

Microservice benchmarks are already built from general-purpose parts: web frameworks, ORMs, caches, connection pools and logging. Each part is tuned for no workload in particular. The waste sits in the glue: a repository read done twice, a cache write the request waits for, a pooled connection closed after every use, routine logs at INFO.

Finding that waste means reading code across many services, and then proving that a fix keeps the externally visible behavior. Here, every candidate is built, deployed to a fresh Kubernetes namespace and run against a semantic gate before any benchmark. A change that is faster but breaks read-your-write, ordering or a delete is never measured.

## Result

| Campaign | Objective | Unchanged source | Selected | Change |
| --- | --- | ---: | ---: | ---: |
| Train Ticket | throughput (ops/s) | 1,397.50 | 1,433.33 | +2.56% |
| Train Ticket + OTel | throughput (ops/s) | 1,282.16 | **1,664.65** | **+29.8%** |
| Social Network | read p50 (ms) | 3.723 | 3.639 | −2.26% |
| Social Network + OTel | read p50 (ms) | 3.856 | 3.734 | −3.2% (provisional) |

Each row is a median over three matched trials per arm, all with zero failed operations, except the last. For Social Network + OTel, the unchanged source was measured earlier at a different collector setting, so the 3.2% is not a matched result.

The two clear results:

- **Train Ticket + OTel, +29.8%.** The per-trial ranges do not overlap (1,248 to 1,334 vs. 1,615 to 1,706 ops/s).
- **Social Network, −2.26% read p50.** The trial ranges are only narrowly separated. Mean latency fell 16.3% and p99 fell 14.5%.

The plain Train Ticket run's +2.56% falls inside run-to-run noise. Its p50 latency fell 34.7%, but under a closed-loop load, latency and throughput move together. The two Train Ticket baselines differ (1,397 vs. 1,282 ops/s) because the campaigns used different framework revisions and benchmark seeds, so compare within a row, not across rows.

## How the agents got there

1. **Train Ticket: de-duplicate a read, then cache config (OTel).** The first profile captured 2,807 spans. It showed the config service as the dominant path and 96 repository lookups for 48 train reads by ID, so `TrainServiceImpl.retrieve` was reading the same train type twice. The agent kept the first result. The round-3 profile confirmed the fix (42 reads, 42 lookups), and showed config reads were still the largest cost (p95 93 ms). The agent added a bounded, write-coherent cache for config reads: a read/write lock, no negative caching, and list invalidation after every acknowledged create, update and delete. That candidate was selected.
2. **Train Ticket: logging only (no traces).** Without profiles, the selected change demoted 67 routine INFO logs to DEBUG across six services. The duplicate-read fix was tried in round 2, and the official median fell 12% for reasons the run could not attribute, so it was not kept. A config cache was tried in round 3, but the judge rejected the first version: its list snapshot was unbounded, and out-of-order concurrent writes could publish stale data.
3. **Social Network: stop closing pooled connections.** After a successful Memcached multi-get, `PostStorageHandler::ReadPosts` closed the client before returning it to the pool. Deleting that one `memcached_quit` call was the selected change. Two later ideas passed the gate but measured slower. One was moving hydrated posts instead of copying them; its first attempt did not take effect, because the generated Thrift type had no move constructor, and the judge caught it. The other fetched only the missing suffix on the MongoDB fallback path.
4. **Social Network: stop waiting on cache warming (OTel).** Traces showed that user-timeline cache misses fell back to MongoDB and then waited for Memcached writes before replying. The agent moved that warming to a bounded background queue with safe shutdown. The two later rounds were correct but slower.

## Collapsing the services

An earlier series of runs (July 2026, Codex with `gpt-5.5`) changed the topology instead of the code. It asked for Train Ticket's 12 read-only welcome and list routes to be served by a single process, with no gateway, discovery service, database or cache. The reference deployment uses 21 containers and about 9 GiB of memory, and first showed failures at 20,000 requests/s.

The selected Go monolith served **39,993 requests/s** at a 40,000 requests/s offered load, with zero errors in 400,000 requests, p95 5.8 ms and p99 10.1 ms. It used about 8 MiB of memory idle, 37 MiB at peak, and was ready 33 to 43 ms after launch. In the last run, the seed monolith already sustained the rate, but its p99 was 98 ms and it failed the warmup gate. Letting the accept loops handle connections directly, instead of handing them to a worker queue, brought p99 to about 10 ms. A request-line-only parser pushed p99 back up to 35 to 37 ms and was parked. The result covers only this read-only surface, not Train Ticket's write, auth, order or payment APIs. The earlier runs in the series are not public yet.

## Insights

- **Profiles changed what the agents tried.** Without traces, the best Train Ticket change was log demotion. With a profile required each round, the agent found the duplicate read and the config hot path, then used the next profile to confirm the fix had taken effect. This is one pair of runs, on different framework revisions.
- **The gate blocks fast but wrong changes.** A config cache that could serve stale data after concurrent writes was rejected before it was deployed. A move-semantics change that never took effect was stopped before it was benchmarked.
- **Small effects need matched controls.** The plain Train Ticket gain sat inside the baseline's interval. We only report a result as clear when unchanged and selected source run back to back with the same seeds.
- **Topology is another lever, at a cost in scope.** Collapsing the read path into one process doubled the request rate at which the reference deployment started failing, with zero errors. That holds only for a read-only subset of the API, under a different workload from the campaigns above.

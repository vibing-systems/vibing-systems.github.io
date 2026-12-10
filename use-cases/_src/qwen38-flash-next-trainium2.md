---
title: Qwen3.8-Flash-Next on 16 Trainium2 chips, guided by a simulator
order: 10
short: Simulator-guided MoE on Trainium
source_label: SyFI blog · VibeSys on Trainium
summary: Qwen3.8-Flash-Next packs sparse attention, a 512-expert MoE and an MTP draft layer into one model, and nothing serves it on AWS Trainium2. With the ServingStudio simulator picking one bottleneck per round and VibeSys implementing the fix, a simple 16-chip engine became 3.1× faster in 12 rounds.
card: A 512-expert hybrid model across 16 Trainium2 chips. A simulator picked the bottleneck each round, VibeSys fixed it, and throughput rose 3.1×.
metric: 3.1×
metric_label: throughput vs. starting engine
model: Qwen3.8-Flash-Next (BF16)
device: 16× AWS Trainium2 (trn2.48xlarge)
baseline: Simple TorchNeuron engine (403.7 tok/s)
highlights:
- 1,242.9 tok/s | profile A throughput, from 403.7 tok/s
- +70% | in one round, by moving MoE routing bookkeeping onto the device
- 6% | median simulator error against 16 real serving runs
application: [Chat serving]
modality: [Text]
architecture: [Mixture of experts, Hybrid linear attention]
hardware: [AWS Trainium]
specialized: [Hardware, Model architecture]
facts:
- Model: Qwen3.8-Flash-Next, BF16, all 48 layers. Gated DeltaNet linear attention interleaved with gated full attention, plus QSA sparse attention with a learned indexer, a 512-expert MoE, hyper-connections, an n-gram embedding table and an MTP draft layer.
- Hardware: One `trn2.48xlarge`: 16 Trainium2 chips, 64 logical NeuronCores
- Workload: Profile A (headline): DP8/TP4, MTP with one draft token, a burst of 64 requests of 8,192 input and 1,024 output tokens. Profile B: DP4/TP8, 128 requests arriving over 8 s.
- Metric: Profile A output throughput. It varies about ±8% between runs of identical code, because it depends on how many draft tokens the last few requests accept, so most rounds decided on steadier latency metrics (time to first token, time per output token).
- Baseline: The starting engine served as a live HTTP service (round 1, 403.7 tok/s). No open-source system serves this model on Trainium2.
- Correctness check: Every change had to be bit-identical, or stay within the engine's existing BF16 operator tolerance against a CPU FP32 reference, on frozen seam tests. Live behavioral checks ran every round. The seed's exact replay test already failed before any change, so full model accuracy is not established.
- Starting point: An engine seed written for the simulator work, a sharded TorchNeuron port of the model's plain-PyTorch reference with tensor and expert parallelism, attention data parallelism, MTP, a block-table KV cache and `nkilib` kernels
- Agents: Claude Code with Opus 5.5 at effort `max`, for the outer ServingStudio agent and every VibeSys role
- Run: 12 rounds (11 retained, 1 rejected) in 18 VibeSys runs over about four days, roughly $800 in API usage (about $300 in VibeSys runs, the rest in the ServingStudio agent). A 13th round was stopped before its official measurement.
artifacts:
- [Code, per-round handoffs, decisions and agent logs](https://github.com/vibesys-playground/qwen3.8-trainium2-vibesys/tree/main/qwen3.8-flash-next) (public)
- [ServingStudio](https://github.com/SyFI-ServingStudio/ServingStudio) (public), and the [simulator PR adding Flash-Next on Trainium2](https://github.com/SyFI-ServingStudio/ServingStudioSim/pull/107) (public)
- [Blog post: VibeSys on Trainium](/blog/2026-11-04-vibesys-trainium/), the story of both Trainium2 experiments
- [Introducing ServingStudio](https://syfi.cs.washington.edu/blog/2026-09-24-introducing-servingstudio)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
---

## Why a generic system falls short

**Nothing serves this model on Trainium.** vLLM Neuron's recipes do not cover Qwen3.8, and engines written for GPUs do not port: Trainium's compiler needs static shapes, decides memory layouts itself, and runs NKI kernels rather than CUDA.

**Every mechanism needs its own handling.** Flash-Next combines DeltaNet recurrent state, QSA sparse attention with a learned indexer, 512 routed experts, hyper-connections, an n-gram embedding table and an MTP draft layer. Each one brings its own state, routing or kernels.

**Experiments at this scale are slow.** With a 48-layer MoE across 16 chips, warming up a single new kernel can take close to an hour. Running many experiments directly on the hardware is extremely time-consuming. So we first added the model to ServingStudio, a simulator for LLM serving systems: they profiled the seed engine's operators on Trainium2, modeled the architecture and its Trainium2 knobs (parallelism, MoE dispatch, shape buckets, MTP), and aligned the simulator to a median error of 6% over 16 serving runs.

## Result

<div class="hc" data-chart="trn2-flashnext"><img src="/blog/2026-11-04-vibesys-trainium/img/flashnext-trajectory.png" alt="Profile A throughput of the Qwen3.8-Flash-Next engine across 12 rounds, rising from 404 to about 1,243 tokens per second."></div>

<p class="caption">Profile A output throughput in each round's official measurement on one trn2.48xlarge. Profile A varies about ±8% between runs of identical code. Hover to scrub.</p>

Profile A throughput rose from **403.7 to 1,242.9 tok/s (3.1×)** in the official round-12 measurement, and two later re-measurements of the final engine gave 1,245.1 and 1,246.6 tok/s. On profile B, time per output token fell from about 314 ms to 33.3 ms, and time to first token is now 1.99 s at the median.

## How the agents got there

Each round was one Tick, Tock, Probe cycle. In the **Tick**, the ServingStudio agent profiled the current engine, explored what-ifs in the simulator, sometimes ran a quick test on the hardware, and wrote a frozen handoff: one change, why it should help, which files may change, which tests must pass, and which measurement decides. In the **Tock**, a fresh VibeSys run implemented it. In the **Probe**, a protected evaluator measured the candidate against matched runs of the unchanged engine and the agent kept or rejected it by the frozen rule.

1. **Run only the active prefill MoE expert blocks (round 2, +19%).** The simulator predicted 479.0 tok/s; the hardware measured 478.8.
2. **Move MoE routing bookkeeping onto the device (round 3, +70%).** The Tick showed that preparing the routing → block mapping took 16.1 of the 18.1 ms of routed-expert time on the slowest rank. Doing it on the device with `nkilib` kernels kept outputs bit-identical.
3. **Restructure decode MoE (rounds 4–6).** Decode MoE as expert-layout einsums cut time per output token by 20%. Scatter-free decode affinities then failed a bit-identical gate (20 of 28 cases matched) and were rejected; the same change passed under the tolerance gate and cut another 6%.
4. **Exact masked-dense QSA prefill (rounds 7–8).** Computing the sparse prefill attention as exact masked-dense attention, then with a scatter-free selection mask and query chunking, cut profile A time to first token by 15% and then 6%.
5. **Balance and trim prefill work (rounds 9–11).** A balanced static expert placement evened out MoE prefill across ranks (−8% time to first token). Idle data-parallel groups stopped getting routed-expert work (−16% on profile B). A padding choice had run the final prefill chunks at a 16k context bucket; sizing the bucket from the chunk's real end gave −5%.
6. **Decode MoE over the active local experts (round 12).** An NKI kernel for small decode batches cut profile B time per output token by 12%.

## Insights

- **Simulate before spending hardware hours.** Predictions were often close: 479.0 vs. 478.8 tok/s in round 2, and a −5.6% vs. −5.2% time-to-first-token change in round 11.
- **The simulator has blind spots, and quick tests cover them.** It did not model the round-11 padding choice; a short hardware test found it.
- **Pick the deciding metric by its noise.** Profile A throughput swings about ±8% with MTP acceptance on a few tail requests, so most handoffs decided on latency metrics that are stable within about 2%.
- **The gate is a choice.** The same decode change was rejected under a bit-identical gate and kept under a BF16 tolerance gate. Writing the gate into the frozen handoff makes that choice explicit before any code is written.

---
title: Distributed MoE serving on AMD MI300A
order: 2
short: Distributed MoE on AMD
source_label: VibeServe paper · Scenario B
summary: Qwen3.5-397B-A17B on four AMD MI300As, a model stock SGLang cannot serve on this hardware. The generated engine reached 2,242 tok/s of SLO goodput, 2.33× an SGLang baseline that VibeServe first ported and tuned.
card: A 397B hybrid MoE across four MI300As. The engine went from 12.8 to 2,242 tok/s, 2.33× a ported and tuned SGLang.
metric: 2.33×
metric_label: goodput vs. tuned SGLang
model: Qwen3.5-397B-A17B-MXFP4
device: 4× AMD MI300A
baseline: SGLang (ported and tuned)
highlights:
- 2,242 tok/s | peak SLO goodput, from 12.8 tok/s (~175×)
- 2.33× | over SGLang tuned with VibeServe (961 tok/s)
- 105 h | end to end, with rounds running in parallel
application: [Chat serving]
modality: [Text]
architecture: [Mixture of experts, Hybrid linear attention]
hardware: [AMD ROCm]
specialized: [Hardware, Model architecture, Workload]
facts:
- Model: [Qwen3.5-397B-A17B-MXFP4](https://huggingface.co/amd/Qwen3.5-397B-A17B-MXFP4), ~17B active parameters, 512 routed experts in MXFP4, Gated DeltaNet layers interleaved with full attention
- Hardware: One node of 4× AMD MI300A (ROCm, gfx942, unified host and accelerator memory), with tensor and expert parallelism across the four ranks
- Workload: Deterministic multi-turn chat. Sessions ramp from 1 to 192; 3–6 turns each, 80–300 generated tokens per turn, 1–8 s of think time, and the whole conversation resent every turn.
- Metric: Peak goodput, the token throughput of responses that meet p95 TPOT ≤ 250 ms and p95 TTFT ≤ 10 s, best value across the ramp
- Baseline: SGLang v0.5.18 with MTP speculative decoding (k=3). Stock SGLang does not run this model on MI300A, so VibeServe first made it work and then tuned it (+42%).
- Correctness check: At least 1,074 of 1,088 teacher-forced top-1 tokens match the reference, and 5 of 5 greedy reference completions
- Measurement: Same-node paired runs (node-to-node variation is about ±10%), on a 20% held-out set
- Starting point: A simple PyTorch implementation (12.8 tok/s)
- Agents: Claude Code with Opus 5
- Run: 105 h end to end, 392.8 h of agent time (rounds ran in parallel, about 3.7× overlap). 215 Orchestrator, 396 Implementer, 102 Judge and 325 Performance Evaluator calls.
artifacts:
- [Agent-built engine](https://github.com/vibesys-playground/qwen3.5-397b-mi300a-bespoke-vibesys-20260920) (public)
- [SGLang baseline as ported and tuned by VibeServe](https://github.com/vibesys-playground/qwen3.5-397b-mi300a-sglang-vibesys-20260920) (public)
- [Blog post: 2.33× SGLang on 4× MI300A](/blog/2026-10-08-qwen35-mi300a/), the full story of the run
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario B) and Appendix A
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
---

## Why a generic system falls short

**It does not run at all.** SGLang v0.5.18 does not serve this model on MI300A as released. Its MXFP4 expert kernels abort on gfx942, and the other fp4 paths either fail or need gfx950. The shipped GEMM tuning table is keyed to the wrong part, so dense projections fall back to untuned kernels. Loading takes about an hour, rank start-up crashes under a Slurm-restricted cpuset, and lazily built attention kernels stall the first request by about 105 s. VibeServe fixed all of these before there was a baseline to compare with: a Triton fused-MoE kernel brought the server up at about 28 tok/s, and threaded expert loading cut start-up to about 4 minutes. It then tuned SGLang with the same loop (a fused HIP MXFP4 MoE kernel, a skinny GEMM path, the MTP head, tuned GEMM tables), adding another 42%.

**Even tuned, the abstractions get in the way.** The rest of the gap comes from changes SGLang cannot express as configuration or a kernel swap. DeltaNet state, KV pools, captured graphs and expert shards all compete for the same unified memory across four ranks, which needs a memory layout SGLang's interfaces don't expose. Folding the short turn-opening prompt into a decode step that is already scheduled means restructuring the request lifecycle.

## Result

<div class="hc" data-chart="mi300a"><img src="/blog/2026-10-08-qwen35-mi300a/img/trajectory.png" alt="Goodput across the run on four MI300As, rising from 12.8 to 2,242 tokens per second and passing tuned SGLang at 961."></div>

<p class="caption">Best goodput across the load ramp at each round. The dashed line is the tuned SGLang baseline (961 tok/s). Gray dots are individual runs. Hover to scrub.</p>

The engine reached **2,242 tok/s**, **2.33×** the tuned SGLang baseline and about **175×** the PyTorch starting point. Both systems use MTP with k=3. SGLang peaks at 48 concurrent sessions; the generated engine peaks at 96.

## How the agents got there

Most of the climb was general serving-engine engineering, done for this model and machine:

1. **Graphs and kernels.** HIP-level decode and prefill graph capture, fused MoE and attention kernels, chunked DeltaNet recurrence, split-K attention, per-shape GEMM tuning and an overlap scheduler.
2. **Communication.** With the model sharded across four ranks, cross-GPU traffic is a first-order cost. The agents wrote a custom all-reduce, fused the decode all-reduce with the residual add and RMSNorm, widened the MoE kernels and sharded the LM head by vocabulary.
3. **Bigger batches.** Decode graphs up to batch size 128, and wide, unpadded prefill packing.
4. **Workload-specific reuse.** Every turn resends the whole conversation, so the engine reuses both attention KV and DeltaNet state from earlier turns. Folding the ~5-token turn opener into scheduled decode steps added 9.6% on an already-tuned system.
5. **Cache eviction.** A DeltaNet snapshot costs about 47 MiB per conversation point, so the cache holds far fewer conversations than a pure-attention model would. A better eviction policy gave another large jump.
6. **Speculative decoding last.** Using the model's MTP head needed exact DeltaNet recurrence over drafted tokens and safe rollback of recurrent state on rejected drafts, under graph capture.

## Insights

- **The baseline can be the hard part.** On hardware the ecosystem skips, "compare against SGLang" first means porting SGLang. The same agent loop did that work, and we report against the tuned result, not the broken stock one.
- **Hybrid models change the cache economics.** At ~47 MiB per DeltaNet snapshot, eviction policy matters far more than it does for attention-only models.
- **Parallel rounds pay off on long runs.** The orchestrator dispatched several rounds at once: 392.8 h of agent work fit into 105 h. Performance evaluation took the largest share of time, because booting a 397B engine is slow and jobs wait on a shared cluster.
- **Measure in pairs.** With about ±10% variation between nodes, gains were accepted only from same-node paired runs.

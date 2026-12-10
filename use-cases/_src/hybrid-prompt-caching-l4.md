---
title: Prompt caching for a hybrid model on an L4
order: 4
short: Hybrid-model prompt caching
source_label: VibeServe paper · Scenario D
summary: Olmo-Hybrid-7B mixes Gated DeltaNet and attention layers, which makes prefix caching awkward. For a RAG-style workload with a 32k-token shared prefix, the generated system cached exactly the right state and reached 3.45× vLLM's throughput on a 24 GB L4.
card: Snapshots DeltaNet state once, exactly at the 32k-token shared prefix, so requests stop recomputing it. 3.45× vLLM on an L4.
metric: 3.45×
metric_label: throughput vs. vLLM
model: Olmo-Hybrid-7B
device: 1× NVIDIA L4
baseline: vLLM with prefix caching
highlights:
- 3.45× | throughput over vLLM with prefix caching on
- 12.4× | from prefix caching alone, in an A/B test
- 12.54 h | 15 iterations
application: [RAG, Long context]
modality: [Text]
architecture: [Hybrid linear attention]
hardware: [NVIDIA CUDA]
specialized: [Model architecture, Workload]
facts:
- Model: [Olmo-Hybrid-7B](https://huggingface.co/allenai/Olmo-Hybrid-7B), Gated DeltaNet layers interleaved with self-attention
- Hardware: 1× NVIDIA L4 (24 GB)
- Workload: RAG-style. Every request shares a 32k-token prefix, adds a 128-token suffix of its own, and generates 128 tokens. Concurrency 20.
- Metric: Token-generation throughput
- Baseline: vLLM with `--dtype bfloat16 --max-model-len 36864 --gpu-memory-utilization 0.92 --enable-prefix-caching`, plus its DeltaNet prefix-caching setting (`mamba_cache_mode`)
- Starting point: Empty repository (a second run started from vLLM v0.26.0)
- Agents: Codex CLI
- Run: 15 iterations, 12.54 h. 47 Orchestrator, 33 Implementer, 33 Judge and 23 Performance Evaluator calls.
artifacts:
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario D), §4.3 and Appendix B (seeded run, Table 3)
- [VibeServe introduction post](/blog/2026-05-12-introducing-vibeserve/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
- The generated engine for this scenario is not public yet.
---

## Why a generic system falls short

Attention layers keep a KV cache that grows with every token, so a shared prefix can be cached token by token and read by many requests. A DeltaNet layer instead keeps one fixed-size state that summarizes everything so far and is updated in place. To reuse a prefix, the system has to snapshot that state at the prefix boundary, alongside the attention KV blocks.

vLLM does expose a DeltaNet prefix-caching setting, and the baseline turns it on. Neither of its two policies fits this workload:

- **`all`** snapshots the state every 80 tokens. Over a 32k-token prefix that is hundreds of snapshots that are never reused, and they swamp a 24 GB GPU.
- **`align`** snapshots only at the end of each prefill. Every request ends with its own 128 tokens, so that snapshot is never shared.

What this workload needs is one snapshot exactly at the 32k-token split between shared and unique text. A generic two-policy design cannot express that. A bespoke system can, because it knows the workload up front. Without it, vLLM recomputes the 32k-token prefix for every request.

## Result

![Throughput speedup over vLLM per iteration, plateauing at 3.45×.](/blog/2026-05-12-introducing-vibeserve/img/exp/olmo_hybrid_prompt_cache.png)

<p class="caption">Throughput relative to vLLM per iteration on the 32k-shared-prefix workload.</p>

The generated system plateaued at **3.45×** vLLM's throughput.

## How the agents got there

1. **Six rounds of failed accuracy gates.** Building the dual cache (attention KV blocks plus a DeltaNet snapshot at the prefix boundary) is easy to get subtly wrong, and the Judge rejected the first six attempts.
2. **Batched decode on shared state.** Continuous batched decoding against the shared prefix state brought the first big gain.
3. **CUDA graphs.** Capturing the decode step took it to the plateau.

The Accuracy Judge took 30.1% of agent time here, more than in any other scenario, because the cache machinery needed careful review.

## Starting from vLLM instead

A second run started from vLLM v0.26.0, which already supports Olmo-Hybrid. The agents fixed a weight-loading bug in vLLM's fused conv1d loader, configured the V1 engine, replaced a per-request global lock with vLLM's own continuous batching, and added the workload-specific prefix cache. It matched the from-scratch result by round 4, roughly twice as fast in wall-clock time. A controlled A/B test in that run isolated the cache: turning it on raised throughput from 6.04 to 74.98 tok/s (**12.4×**).

## Insights

- **Knowing the workload changes the cache design.** One snapshot at a known boundary beats a policy that has to guess for every workload.
- **Correctness is the bottleneck for stateful caches.** Most of the early rounds went to getting cache invariants right. A wrong cache silently corrupts outputs, so the independent Judge earns its cost here.
- **Seeding helps when the seed fits.** vLLM already had the model and most of the engine, so starting from it halved the time to the same result.

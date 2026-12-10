---
title: Streaming speech recognition with Moonshine
order: 5
short: Streaming ASR
source_label: VibeServe paper · Scenario E
summary: Moonshine's sliding-window encoder only needs to encode the newest audio, but vLLM's encoder path re-encodes every time. A system with a per-stream encoder cache cut time to first token by 1.69× for 32 live streams on an L4.
card: Gives each audio stream its own encoder cache, so new audio is encoded once. 1.69× faster first tokens than a vLLM plugin.
metric: 1.69×
metric_label: TTFT vs. vLLM plugin
model: Moonshine Streaming medium
device: 1× NVIDIA L4
baseline: vLLM + Moonshine plugin
highlights:
- 1.69× | faster time to first token than the vLLM plugin
- 32 | concurrent audio streams
- 8.71 h | 16 iterations
application: [Speech recognition]
modality: [Audio]
architecture: [Encoder–decoder]
hardware: [NVIDIA CUDA]
specialized: [Model architecture, Workload]
facts:
- Model: [Moonshine Streaming medium](https://huggingface.co/UsefulSensors/moonshine-streaming-medium), an encoder–decoder ASR model whose encoder uses sliding-window attention
- Hardware: 1× NVIDIA L4
- Workload: 32 concurrent streaming clients, each sending a 2-second audio chunk every 2 seconds
- Metric: Time to first token (TTFT) per chunk
- Baseline: vLLM with Moonshine ported in as an out-of-tree model plugin
- Starting point: Empty repository (a second run started from vLLM v0.26.0)
- Agents: Codex CLI
- Run: 16 iterations, 8.71 h. 49 Orchestrator, 46 Implementer, 45 Judge and 24 Performance Evaluator calls.
artifacts:
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario E) and Appendix B (seeded run, Table 4)
- [VibeServe introduction post](/blog/2026-05-12-introducing-vibeserve/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
- The generated engine for this scenario is not public yet.
---

## Why a generic system falls short

Whisper-style encoders attend over the whole clip, so every new chunk means re-encoding the utterance from the start. Moonshine's encoder uses sliding-window attention instead: frames already encoded stay valid as audio arrives, and only the new tail needs encoding. Taking advantage of that needs three things:

1. a per-stream encoder cache aligned with the sliding window,
2. eviction that follows the window's stride, and
3. a scheduler that batches per-chunk encoder work with per-token decoder work across many streams.

vLLM can run Moonshine through a plugin, but its encoder path is built for one-shot encoding. Caching encoder state per stream would mean changing the scheduler, the request lifecycle and how encoder state interacts with the KV cache, which a plugin cannot do. So every chunk repeats work.

## Result

![TTFT speedup over the vLLM plugin per iteration, reaching 1.69×.](/blog/2026-05-12-introducing-vibeserve/img/exp/moonshine.png)

<p class="caption">TTFT speedup over the vLLM-Moonshine plugin at 32 concurrent streams, per iteration.</p>

The generated system reached **1.69×** faster TTFT than the plugin baseline.

## How the agents got there

1. **A working system that was slower (0.84×).** The first working version aligned the per-stream encoder cache with Moonshine's sliding window, but still trailed the baseline.
2. **CUDA graphs.** Graph capture brought it past the baseline.
3. **A paged cache for encoder state.** Managing per-stream encoder state with a paged KV cache reached 1.69×, which held to the end.

## Starting from vLLM instead

A second run started from vLLM v0.26.0, but vLLM had no Moonshine model, so the agents built the encoder–decoder path outside it. In that run, p50 TTFT fell from 7,076.6 ms (one stream) to 268.4 ms (four concurrent streams). The biggest drop (5,902 ms to 430 ms) came from serving streams concurrently with bounded per-session admission and a queue-and-drain micro-batcher, not from model changes. Profiling showed the decoder, about 464 ms per chunk, dominates the encoder at about 19 ms.

## Insights

- **The model's design is only half the win.** Sliding-window attention makes incremental encoding possible; the serving system has to manage per-stream state to actually get it.
- **Scheduling can matter more than kernels.** In the seeded run, admission control and micro-batching moved latency more than any model-level change.
- **Agents route around abstractions that don't fit.** When the seed codebase lacked support, the agents built outside it rather than make risky invasive edits.

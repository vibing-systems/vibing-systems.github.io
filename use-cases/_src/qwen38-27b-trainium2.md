---
title: Qwen3.8-27B from scratch on one AWS Trainium2 chip
order: 9
short: Hybrid LLM on Trainium
source_label: SyFI blog · VibeSys on Trainium
summary: No open-source serving system runs the hybrid Qwen3.8-27B on AWS Trainium2. Agents wrote an engine for one Trainium2 chip from an empty repository and raised its throughput from 195 to 861 tok/s over 37 rounds.
card: A new hybrid model on hardware the serving ecosystem skips. Agents built the engine from scratch and took it from 195 to 861 tok/s.
metric: 4.4×
metric_label: throughput vs. first working engine
model: Qwen3.8-27B (BF16)
device: 1× AWS Trainium2 (trn2.3xlarge)
baseline: First working engine (no other system runs this model here)
highlights:
- 860.7 tok/s | final engine, from 194.8 tok/s for the first working one
- 336 → 76 s | wall time of the benchmark
- 53 h, $230 | for all 37 rounds, in API usage
application: [Chat serving]
modality: [Text]
architecture: [Hybrid linear attention]
hardware: [AWS Trainium]
specialized: [Hardware, Model architecture]
facts:
- Model: [Qwen3.8-27B](https://huggingface.co/Qwen/Qwen3.8-27B), BF16, text only. 64 layers: 48 Gated DeltaNet linear-attention layers with a fixed-size recurrent state per sequence, and 16 gated full-attention layers. About 54 GB of weights.
- Hardware: One `trn2.3xlarge`: one Trainium2 chip, 4 logical NeuronCores, 96 GiB of HBM. The weights do not fit on one core, so the model is sharded across all four.
- Workload: 64 concurrent requests, each with 1k prompt tokens and 1k generated tokens
- Metric: Output throughput, generated tokens divided by the benchmark's end-to-end wall time, prefill included
- Baseline: None available. vLLM Neuron's model recipes do not cover Qwen3.8, and existing engines and model libraries (vLLM Neuron, NxD Inference) were off limits. We report against the agents' first working engine.
- Correctness check: Greedy outputs and teacher-forced logprobs compared against Hugging Face Transformers on 12 prompts, including 4k-token and cache-resume cases, every round. A candidate had to beat the current best by more than a 2% noise bar.
- Starting point: An empty repository, with the Transformers implementation as the reference to port from. The first working engine came 50 minutes in.
- Agents: VibeSys, with every agent on Claude Opus 5.5
- Run: 37 rounds in about 53 h, about $230 in API usage. VibeSys ran it as two processes: rounds 1–7, then rounds 8–37 restarted from the best code and a written summary of what part 1 learned.
artifacts:
- [Code, per-round evidence and agent logs](https://github.com/vibesys-playground/qwen3.8-trainium2-vibesys/tree/main/qwen3.8-27b) (public)
- [Blog post: VibeSys on Trainium](/blog/2026-11-04-vibesys-trainium/), the story of both Trainium2 experiments
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
---

## Why a generic system falls short

**Nothing runs it.** On Trainium the recommended serving path is vLLM Neuron, and its model recipes cover Llama 3, gpt-oss, dense Qwen3-32B and a few other Qwen3 variants. Qwen3.8 is not among them.

**Porting an engine from GPUs does not work either.** Trainium's compiler needs static shapes and decides memory layouts itself. NeuronCores are programmed through NKI, not CUDA. Code written for GPUs has to be rethought, not translated.

**The model adds its own state.** Qwen3.8-27B interleaves Gated DeltaNet layers, which keep a recurrent state per sequence, with gated full attention. At the benchmark's peak, that state is about 10 GiB in FP32 next to about 8 GiB of attention KV cache. How that state is laid out and updated decides much of the speed.

## Result

<div class="hc" data-chart="trn2-27b"><img src="/blog/2026-11-04-vibesys-trainium/img/qwen27b-trajectory.png" alt="Throughput of the agent-built Qwen3.8-27B engine across 37 rounds, rising from 195 to 861 tokens per second."></div>

<p class="caption">Best accepted throughput after each round on one trn2.3xlarge. Gray dots are individual measurements. Hover to scrub.</p>

The first working engine served **194.8 tok/s**. It reached 425.4 tok/s by round 3, and the final engine (round 37) serves **860.7 tok/s**. The benchmark's wall time fell from 336 s to 76 s. A decode step for 64 sequences now takes 56 ms, down from 111 ms after round 3. The final engine is about 2,400 lines of Python, including three NKI kernels.

## How the agents got there

1. **Work with the compiler's state updates (224 → 425 tok/s, round 3).** An indexed copy of one slot's DeltaNet state was slower than a dense masked `where` over all 64 slots (57 vs. 19 ms per prefill layer group). A one-pass decode recurrence cut a decode layer group from 10.4 to 6.7 ms.
2. **Stop moving the DeltaNet state (425 → 584 tok/s, rounds 10–13).** Decode moved about 1.1 GB of FP32 state per layer group, almost four times the minimum. A dense prefill inverse, double-buffered state and a single-pass NKI decode kernel fixed this. The kernel was written by following the compiler's instruction stream, and its output is bit-identical.
3. **Stop re-laying out memory (584 → 778 tok/s, rounds 14–16).** Compiled decode attention spent about 1.0 ms transposing the KV cache before 0.25 ms of real work. A hand-written NKI attention kernel gave +27%. Pipelining decode with a non-blocking copy and an event wait, instead of `.cpu()`, saved another 4 ms per step.
4. **Trim prefill (778 → 861 tok/s, rounds 23–37).** Smaller changes added 0.3–5% each: bit-exact slot writes, decode inputs kept on the device, split MLP projections and all-reduces, and an NKI GEMM for the DeltaNet input projection.

## Insights

- **Read what the compiler does.** On Trainium the compiler picks layouts and lowers state updates itself. The largest wins came from finding where its output did extra work, such as transposing the KV cache on every decode step.
- **The accuracy gate earns its cost.** An earlier, faster NKI decode kernel flipped a near-tie token, and the gate rejected it. The reworked kernel is bit-identical and became the round-13 jump.
- **A restart with notes can break a plateau.** Rounds 4–9 brought no gain. Part 2 restarted from the best code, a written summary of what had been learned, and the kernel part 1 had left off. Accepted gains resumed in round 10.
- **A from-scratch engine can be cheap.** The whole run, on hardware with thin open-source support, took about 53 h and $230 in API usage.

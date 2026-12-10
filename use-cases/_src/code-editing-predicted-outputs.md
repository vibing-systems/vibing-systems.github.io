---
title: Code editing with predicted outputs
order: 3
short: Code editing
source_label: VibeServe paper · Scenario C
summary: For code edits, the file before the edit is a near-perfect guess of the output. A serving system built around OpenAI's predicted-outputs interface ran Qwen3-32B 5.95× faster than vLLM, and 2.0× faster than vLLM with speculative decoding.
card: Treats the user's predicted output as a free draft. 5.95× faster than vLLM, 2.0× faster than vLLM with speculative decoding.
metric: 5.95×
metric_label: vs. vLLM standard decoding
model: Qwen3-32B
device: 1× NVIDIA H100
baseline: vLLM, vLLM + EAGLE-3
highlights:
- 5.95× | lower latency than vLLM standard decoding
- 2.0× | over vLLM with EAGLE-3 speculative decoding (≈3.0×)
- 8.66 h | 15 iterations
application: [Code editing]
modality: [Text]
architecture: [Dense transformer]
hardware: [NVIDIA CUDA]
specialized: [Workload]
facts:
- Model: Qwen3-32B (dense, Q/K-norm, grouped-query attention)
- Hardware: 1× NVIDIA H100
- Workload: [CodeEditorBench](https://arxiv.org/abs/2404.03543) requests sent with OpenAI's [predicted-outputs interface](https://platform.openai.com/docs/guides/predicted-outputs): each request carries an instruction and the most likely answer
- Metric: Single-batch latency
- Baselines: vLLM (`--gpu-memory-utilization 0.95 --max-model-len 4096`), and vLLM with EAGLE-3 speculative decoding (`AngelSlim/Qwen3-32B_eagle3`, 7 speculative tokens)
- Starting point: Empty repository
- Agents: Codex CLI
- Run: 15 iterations, 8.66 h. 47 Orchestrator, 36 Implementer, 36 Judge and 23 Performance Evaluator calls.
artifacts:
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario C) and Appendix A
- [VibeServe introduction post](/blog/2026-05-12-introducing-vibeserve/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
- The generated engine for this scenario is not public yet.
---

## Why a generic system falls short

Predicted outputs are speculative decoding where the draft costs nothing: the user supplies it. The engine runs a window of K predicted tokens through the model in one forward pass, keeps the longest prefix the model agrees with, falls back to one normal token at the first mismatch, and resumes from the prediction. When the overlap is high, latency drops by nearly a factor of K with no extra compute.

vLLM and SGLang support speculative decoding with a draft model, but not this interface. A predicted output is a different kind of request. It needs a per-request stream of predicted tokens, a verifier that consumes the stream until it diverges, and well-defined fallback behavior. Adding that to vLLM touches the scheduler, the sequence-group state and the sampler. A bespoke system can build its request lifecycle around the interface from the start.

## Result

![Speedup over vLLM per round, reaching 5.95×; dashed lines mark vLLM with and without speculative decoding.](/blog/2026-05-12-introducing-vibeserve/img/exp/qwen_32b_code_edit.png)

<p class="caption">Speedup over vLLM per round on CodeEditorBench. Dashed lines: vLLM without (1.0×) and with (≈3.0×) speculative decoding.</p>

By iteration 14 the generated system was **5.95×** faster than vLLM's standard decoding and **2.0×** faster than vLLM with EAGLE-3 speculative decoding.

## How the agents got there

1. **CUDA graphs first.** An early pass captured the decode step in CUDA graphs.
2. **The verifier (iteration 3).** The agents added a predicted-output verifier: propose tokens from the user's prediction in 16-token blocks and check each block with one forward pass of the model. That alone reached 2.9×, level with vLLM's draft-model speculative decoding at zero draft compute.
3. **Tuning the loop (to iteration 14).** Block sizing and acceptance bookkeeping took it the rest of the way to 5.95×.

## Insights

- **An interface can be the optimization.** The win comes from accepting information the client already has. A generic API has no place for it, so a generic engine cannot use it.
- **The workload decides the design.** Code edits overlap heavily with their input, so a free draft beats a trained draft model. For workloads with less overlap, the trade-off would differ, and a bespoke system can make that call per deployment.

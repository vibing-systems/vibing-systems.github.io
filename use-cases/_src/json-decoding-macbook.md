---
title: Constrained JSON decoding on a MacBook
order: 6
short: Local JSON decoding
source_label: VibeServe paper · Scenario F
summary: Schema-constrained JSON generation with Llama-3.1-8B on a MacBook Pro. Combining XGrammar constrained decoding, speculative decoding with a 1B draft and an MLX prefill fix cut p50 latency from 22.1 s to 8.6 s.
card: Constrained decoding, a small draft model and an MLX prefill fix on Apple Silicon. 22.1 s down to 8.6 s per JSON response.
metric: 2.6×
metric_label: vs. mlx_lm autoregressive
model: Llama-3.1-8B-Instruct (8-bit MLX)
device: MacBook Pro (M3 Pro)
baseline: mlx_lm
highlights:
- 22.1 → 8.6 s | p50 latency per JSON response
- 2.6× | over the mlx_lm baseline
- 3.0 h | 7 iterations
application: [Structured output]
modality: [Text]
architecture: [Dense transformer]
hardware: [Apple Silicon (MLX)]
specialized: [Hardware, Workload]
facts:
- Model: Llama-3.1-8B-Instruct, 8-bit MLX quantization
- Hardware: MacBook Pro, Apple M3 Pro, 36 GB unified memory, macOS 26.5
- Workload: [JSONSchemaBench](https://arxiv.org/abs/2501.10868), about 9,558 real-world JSON schemas in 10 splits by domain and complexity (function calling, APIs, Kubernetes, JSON Schema Store and five GitHub tiers from Trivial to Ultra). Prompts are about 1,300 tokens.
- Metric: Single-stream p50 end-to-end latency at temperature 0
- Baseline: mlx_lm with `--temp 0 --max-tokens 512 --decode-concurrency 1 --prompt-concurrency 1 --prompt-cache-size 0 --prefill-step-size 512`
- Agents: Codex CLI
- Run: 7 iterations, 3.0 h. 11 Orchestrator, 13 Implementer, 13 Judge and 7 Performance Evaluator calls.
artifacts:
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario F) and Appendix A
- [VibeServe introduction post](/blog/2026-05-12-introducing-vibeserve/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
- The generated system for this scenario is not public yet.
---

## Why a generic system falls short

vLLM and SGLang do constrained decoding well, but only on CUDA. mlx_lm runs on Apple Silicon but has neither XGrammar integration nor a speculative-decoding pipeline. Beyond the missing backend, the gains here need deeper integration than a generic structured-output API allows:

- The schema has to be enforced inside the decoder with a per-token XGrammar bitmask and grammar-aware termination.
- That bitmask has to survive speculative decoding's rollback. Draft tokens can be partly accepted, so a constrained decoder that assumes tokens are only ever added drifts out of sync when drafts are rejected.

Apple Silicon also behaves differently from a data-center GPU: unified memory, different bandwidth and kernel-dispatch costs, and no CUDA graphs. Optimizations that pay off on an H100 can be no-ops or regressions here.

## Result

![End-to-end JSON latency per iteration on a MacBook, from 22.1 s to 8.6 s.](/blog/2026-05-12-introducing-vibeserve/img/exp/spec+cons_decoding_mbp.png)

<p class="caption">Speedup over the mlx_lm baseline per iteration on an Apple M3 Pro.</p>

p50 latency fell from **22.1 s to 8.6 s (2.6×)** in seven iterations and three hours.

## How the agents got there

| Step | p50 latency |
|---|---|
| mlx_lm, plain autoregressive decoding | 22.1 s |
| XGrammar constrained decoding, which masks tokens the schema forbids | 16.9 s |
| Speculative decoding with a Llama-3.2-1B-Instruct 4-bit draft against the 8-bit 8B target, K=4 | 9.3 s |
| Raise mlx_lm's `prefill_step_size` from 512 to 2048, so a ~1,300-token prompt prefills in one chunk | 8.6 s |

## What didn't work

- **A bigger draft model.** A 3B 4-bit draft was slower: the 1B's lower cost per step outweighed its lower acceptance rate.
- **Other K values, K/V quantization and `mx.compile`.** None helped.
- **Forced-token jump-forward.** Regressed in this configuration.
- **Two MLX correctness bugs.** The run hit two bugs where the grammar state drifted after rejected drafts, the rollback problem described above.

Some schemas still fail: unbounded `patternProperties`, nested arrays and approximate `oneOf`/`anyOf` unions need schema-aware decoding that off-the-shelf APIs don't expose.

## Insights

- **Tuning is hardware-specific.** The prefill chunk size is an MLX detail; XGrammar settings such as `any_whitespace=False` and compact separators change token counts and therefore latency. Several plausible generic optimizations made things worse.
- **Smaller drafts can win.** On this machine, per-step cost matters more than acceptance rate.
- **Ruling things out is part of the value.** The loop tried and discarded the dead ends, so a person doesn't have to.

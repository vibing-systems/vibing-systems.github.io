---
title: Standard LLM serving on an H100
order: 1
short: Standard LLM serving
source_label: VibeServe paper · Scenario A
summary: Can a generated serving system keep up with vLLM and SGLang where they are strongest? On Llama-3.1-8B-Instruct on one H100, it matched vLLM and passed SGLang by 5% on throughput.
card: The control experiment. On the setting vLLM and SGLang are built for, the generated engine reached parity with vLLM and passed SGLang.
metric: ≈ vLLM
metric_label: throughput parity, +5% over SGLang
model: Llama-3.1-8B-Instruct
device: 1× NVIDIA H100
baseline: vLLM, SGLang
highlights:
- ≈10k tok/s | peak throughput, at parity with vLLM
- +5% | throughput over SGLang (TTFT +3%)
- 60 | iterations in 25.0 hours
application: [Chat serving]
modality: [Text]
architecture: [Dense transformer]
hardware: [NVIDIA CUDA]
specialized: [Mainstream baseline]
facts:
- Model: Llama-3.1-8B-Instruct (dense, grouped-query attention, 32 query heads sharing 8 KV heads)
- Hardware: 1× NVIDIA H100
- Workload: Open-loop Poisson arrivals at 8, 32, 64 and 128 req/s, 60 s per rate, seed 42. Prompts sampled from a fixed pool, `max_tokens=128`, temperature 0.
- Metric: Token throughput, mean TTFT and mean TPOT, relative to vLLM
- Baselines: vLLM with `--gpu-memory-utilization 0.95 --max-model-len 8192 --max-num-seqs 256 --max-num-batched-tokens 16384 --performance-mode throughput --optimization-level 2 --async-scheduling`, and SGLang
- Correctness check: Greedy outputs compared with the Hugging Face Transformers reference
- Starting point: Empty repository
- Agents: Codex CLI for the Implementer, Accuracy Judge and Performance Evaluator
- Run: 60 iterations, 25.0 h. 120 Orchestrator, 90 Implementer, 90 Judge and 60 Performance Evaluator calls.
artifacts:
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario A), §4.3 and Appendix B (ablations)
- [VibeSys source code](https://github.com/uw-syfi/vibesys), the framework that ran this study
- The generated engine for this scenario is not public yet.
---

## Why run this at all

Dense decoder-only inference on a data-center GPU is the design center of every modern serving stack. The standard toolkit is well known: paged KV cache, continuous batching, CUDA graphs, FlashAttention and FlashInfer kernels, and operator fusion. If per-deployment specialization paid a tax, it would show up here first. This scenario asks whether a system built by agents from an empty repository can reach the same place.

## Result

![Throughput, TTFT and TPOT relative to vLLM over 60 iterations, one line per request rate.](/blog/2026-05-12-introducing-vibeserve/img/exp/llama_8b_h100.png)

<p class="caption">Throughput, TTFT and TPOT relative to vLLM over 60 iterations. Each line is one request rate (8, 32, 64 and 128 req/s). 1.0 is parity, higher is better.</p>

The generated system reached **parity with vLLM** on token throughput and TPOT at all four request rates, and landed within 5% on TTFT. It **beat SGLang by 5% on throughput and 3% on TTFT**. Peak throughput was about 10k tok/s.

## How the agents got there

- **Throughput first.** The loop went after throughput and reached vLLM parity around iteration 30, with latency roughly flat over that stretch.
- **Then latency.** From iteration 30 to 60 it shifted to TTFT and TPOT, which improved sharply.
- **Harder load as it went.** It moved to the next request rate only after the current one plateaued, ending at 128 req/s.

## What the ablations showed

We used this scenario to test which parts of the pipeline matter, with Codex GPT-5.5 Medium. None of the reduced versions came close.

| Configuration | Peak tok/s | Budget | What went wrong |
|---|---|---|---|
| Single agent (one context does everything) | 617 | 35 h | Skipped its own accuracy and benchmark gates; stuck in local tweaks |
| No skills library | 1,100 | ~35 rounds, 2 days | Rediscovered the easy techniques, then only tuned parameters |
| Outer loop replaced by OpenEvolve | 537 | 30 rounds, 1 day | Evolves one marked code region; does not scale past ~1k lines |
| Full VibeServe | ≈10k (parity) | 60 rounds, 25.0 h | — |

## Insights

- **Specialization does not have to cost performance.** Even where generic stacks are most tuned, a bespoke engine reached them.
- **Keep the judge separate.** A single agent that both writes and checks code quietly skips its own gates. A fresh-context Accuracy Judge does not.
- **Skills point the search.** Without the skills library the agents found what the codebase suggested and then stalled, short of the larger architectural changes that close the gap.
- **Long-horizon planning beats evolving a snippet.** An issue tracker with long-term memory carried the run across 60 rounds; population search over a marked region did not.

---
title: Single-launch megakernels for six workloads on three chips
order: 8
short: Megakernels on three chips
source_label: SyFI blog · Megakernels
summary: Agents wrote a megakernel that runs one batch-1 inference step in a single launch, for six workloads from dense and MoE LLMs to text-to-speech and robotics, on NVIDIA B300, AMD MI350X and AWS Trainium2. The kernels beat the best non-agent baseline on every workload and chip, by 1.69×, 2.20× and 1.65× (geometric mean).
card: One kernel launch per inference step, for six workloads on three chips. 1.69× on B300, 2.20× on MI350X and 1.65× on Trainium2 over tuned torch.compile baselines.
metric: 2.20×
metric_label: geomean vs. best baseline on MI350X
model: Qwen3-0.6B, Qwen3-30B-A3B, Gemma 3 4B (W8, W4), CSM-1B, π0.5
device: 1× NVIDIA B300; 1× AMD MI350X; 1× AWS Trainium2
baseline: Best non-agent baseline per chip (torch.compile, graphs, library kernels)
highlights:
- 1.69× | geomean on NVIDIA B300 (1.16–2.15×)
- 2.20× | geomean on AMD MI350X (1.03–4.20×)
- 1.65× | geomean on AWS Trainium2 (1.34–2.42×)
application: [Low-latency decoding, Text-to-speech, Robotics]
modality: [Text, Audio, Image]
architecture: [Dense transformer, Mixture of experts, Vision-language-action]
hardware: [NVIDIA CUDA, AMD ROCm, AWS Trainium]
specialized: [Hardware, Model architecture, Workload]
facts:
- Model: [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) (Dense), [Qwen3-30B-A3B](https://huggingface.co/Qwen/Qwen3-30B-A3B) (MoE, top-8 of 128 experts), [Gemma 3 4B](https://huggingface.co/google/gemma-3-4b-it) with INT8 (W8A16) and INT4 (W4A16) weights, Sesame [CSM-1B](https://huggingface.co/sesame/csm-1b) (TTS) and Physical Intelligence [π0.5](https://huggingface.co/lerobot/pi05_base) (VLA)
- Hardware: 1× NVIDIA B300 (CUDA 13.1, PyTorch 2.13), 1× AMD MI350X (ROCm 7.1.1, PyTorch 2.10), 1× AWS Trainium2 on a trn2.3xlarge (torch-neuronx 2.14.3). On Trainium2 the four LLM workloads run as four tensor-parallel ranks over the chip's logical NeuronCores; TTS and VLA run on one NeuronCore.
- Workload: One inference step at batch 1, computed in a single kernel launch (one NKI kernel call per NeuronCore on Trainium2). LLM steps decode one token with 128 tokens in the KV cache. A TTS step is one audio frame: a backbone step and then 31 depth-decoder steps, one per codebook. A VLA step is a 50-action chunk from 10 flow-matching steps of the action expert.
- Metric: Median (p50) step latency over 20 runs
- Baseline: The best of a per-chip search. On both GPUs the winner was always `torch.compile` (`max-autotune-no-cudagraphs`) inside a manually captured CUDA or HIP graph, with the fastest library kernel per layer and, on B300, programmatic dependent launch where it helped. On Trainium2, `torch.compile(backend="neuron")` with a sweep of `neuronx-cc` settings and graph breaks fixed by hand. Mirage MPK builds only some of the workloads on B300 and was slower than `torch.compile` on each.
- Correctness check: A trusted evaluator runs each kernel in three trials on fresh random inputs. Tokens must match the PyTorch reference exactly, other outputs must stay within a tolerance band set against an FP32 reference, and inputs must be left unmodified.
- Starting point: A PyTorch reference and a task statement for each workload
- Agents: Claude Code with Opus 5.5 as the VibeSys lead, in the divide-and-conquer megakernel mode
- Run: A 5-hour budget per task. Each B300 run started 40 to 104 subagents.
artifacts:
- [Final megakernels and all non-agent baselines](https://github.com/vibesys-playground/vibesys-megakernels) (public)
- [Megakernel tasks and trusted evaluator](https://github.com/uw-syfi/vibesys/tree/main/examples/kernels/megakernels) (public)
- [Blog post: Democratizing Megakernels for Any Workload with VibeSys](/blog/2026-11-30-megakernels/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys) (public)
---

## Why a generic system falls short

At batch 1, a decode step is a long chain of small kernels. Launch latency, the bubble while one kernel drains and the next fills, and the round trip of activations through global memory make up a large share of each step. A megakernel removes these costs by running the whole step in one launch.

The catch is that a megakernel has to be written for one configuration. The model architecture, the chip, the input shapes and the quantization scheme all change how it should look. Hand-written megakernels, like [Hazy Research's Llama-1B kernel](https://hazyresearch.stanford.edu/blog/2025-05-27-no-bubbles), cover one model on one GPU. Compilers such as [Mirage MPK](https://github.com/mirage-project/mirage) cover only the operators and models they ship with. A bespoke kernel per configuration is what performs best, and agents can write one for each.

## Result

![Speedup of the best non-agent baseline and the VibeSys megakernel over PyTorch eager, on six workloads and three accelerators.](/blog/2026-11-30-megakernels/img/results.png)

<p class="caption">Speedup over PyTorch eager (log scale). The red arrows mark the megakernel's speedup over the best non-agent baseline on the same chip.</p>

The megakernels beat the best non-agent baseline on every workload and chip. Speedup is the baseline's p50 step latency divided by the megakernel's, both graded by the same evaluator on the same chip.

| Workload | Model | B300 | MI350X | Trainium2 |
|---|---|---:|---:|---:|
| Dense | Qwen3-0.6B | 1.83× | 4.20× | 1.54× |
| MoE | Qwen3-30B-A3B | 1.74× | 2.30× | 2.03× |
| W8 | Gemma 3 4B, INT8 weights | 2.04× | 2.36× | 1.43× |
| W4 | Gemma 3 4B, INT4 weights | 2.15× | 2.35× | 2.42× |
| TTS | CSM-1B | 1.45× | 1.03× | 1.34× |
| VLA | π0.5 | 1.16× | 2.07× | 1.42× |
| **Geomean** | | **1.69×** | **2.20×** | **1.65×** |

On B300 the biggest gains are on the quantized Gemma 3 cases. On MI350X the dense step went from 1.595 ms to 0.380 ms. The Trainium2 baselines already include hand fixes for graph breaks. Those fixes alone made the MoE and TTS baselines 6.2× and 12.4× faster than plain `torch.compile`. Per-step latencies for every cell are in the [repository](https://github.com/vibesys-playground/vibesys-megakernels).

## How the agents got there

VibeSys ran in a divide-and-conquer mode built for megakernels:

1. **One correct kernel first.** A worker writes a single-launch kernel that passes the evaluator, even if it is slow. In four of the six B300 runs this first kernel was slower than the best baseline.
2. **A phase map.** A profiler breaks the step inside the kernel into phases (for example QKV, attention, output projection, gate/up, down, LM head) and measures how much time each takes.
3. **Phases in parallel.** The lead hands the slowest phases to separate workers, each on its own branch. In the dense B300 run, these were roughly attention, the matrix-vector phases and the barrier between phases.
4. **Judge on the whole step.** Phases share one launch, so one can get faster at the expense of another. A combiner merges the phase changes, a judge reviews them, and the lead promotes a candidate only if the whole step measures faster than the current best.
5. **Repeat.** On B300 the agents passed the baseline within about two hours in the runs that started behind it.

The final kernels show how far this goes. The B300 dense kernel is one persistent cooperative kernel with five barriers per layer, attention split across 144 blocks with the last-arriving block summing partials, and an argmax done with a single 64-bit atomic. The MI350X dense kernel drops grid barriers entirely: each value is tagged with a per-call epoch, consumers spin on exactly the words they need, and each block loads its next weight slice before it waits on its inputs.

## Insights

- **Simple scaffolding was enough.** Specialized profiling tools and a microbenchmark harness did not improve the final kernels; the agents rebuilt such tools when they needed them. Parallel work and a fresh context for every role mattered more.
- **Tuned graphs are a strong baseline, and megakernels still win at batch 1.** Every baseline already used CUDA or HIP graphs, the best library kernels and, on B300, PDL.
- **Not every step benefits.** For the [Waypoint-1.5](https://huggingface.co/Overworld/Waypoint-1.5-1B) world model, each frame is compute-bound, so a megakernel has little overhead to remove. The agents' kernels came close but never pulled clearly ahead: 0.92×, 1.02× and 0.77× of the best baseline on B300, MI350X and Trainium2.
- **Multi-GPU is still hard.** For batch-1 [DeepSeek-V4.1-Flash](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash) on four GB300s, the agents wrote a correct megakernel from scratch, but it reached 0.25× of the hand-written [sgl-nvidia-mega](https://github.com/sgl-project/sgl-nvidia-mega). The cross-GPU all-reduces, including fixing a deadlock, took about three quarters of the time budget.

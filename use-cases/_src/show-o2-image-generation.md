---
title: Image generation with Show-o2 on a MacBook and an H100
order: 7
short: Local image generation
source_label: VibeServe paper · Scenario G
summary: Show-o2 mixes an autoregressive language model with a diffusion head, and no serving stack supports it. Agents built one for two targets. On a MacBook it ran 6.27× faster than PyTorch-MPS, within about 7% of the hardware's floor; on an H100 it cut p50 latency by 21.4%.
card: A unified autoregressive and diffusion model no stack supports. 6.27× PyTorch-MPS on a MacBook, near the hardware floor; 21.4% lower latency on an H100.
metric: 6.27×
metric_label: vs. PyTorch-MPS on a MacBook
model: Show-o2 1.5B-HQ
device: MacBook Pro (M3 Pro); 1× H100
baseline: PyTorch reference
highlights:
- 6.27× | on a MacBook (15.54 s), within ~7% of a 14.5 s floor
- −21.4% | p50 latency on an H100 (873 → 687 ms)
- 14.0 h | for both targets
application: [Image generation]
modality: [Image, Text]
architecture: [Unified autoregressive + diffusion]
hardware: [Apple Silicon (MLX), NVIDIA CUDA]
specialized: [Model architecture, Hardware]
facts:
- Model: [Show-o2 1.5B-HQ](https://huggingface.co/showlab/show-o2-1.5B-HQ), a Qwen2.5-1.5B autoregressive body plus a 10-block diffusion head with SigLIP-based image conditioning
- Hardware: MacBook Pro (Apple M3 Pro, 36 GB, macOS 26.5), and 1× NVIDIA H100
- Workload: Text-to-image at 432×432 with 20 sampler steps, fixed prompt and seed
- Metric: MacBook, single-stream warm latency. H100, single-request p50 latency, with client and server in one container over loopback exchanging raw frames, so the number is serving latency rather than network cost.
- Baseline: The Show-o2 PyTorch reference implementation (on MPS for the MacBook; wrapped as a server on the H100)
- Correctness check: Each image must match the baseline's size and reach MAE ≤ 2, PSNR ≥ 35 dB and local luminance SSIM ≥ 0.98 at a fixed prompt, seed, step count and guidance scale
- Starting point: Empty repository (a second H100 run started from vLLM-Omni v0.24.1)
- Agents: Codex CLI
- Run: 14.0 h for both targets. 70 Orchestrator, 53 Implementer, 51 Judge and 34 Performance Evaluator calls.
artifacts:
- [Paper](https://arxiv.org/abs/2605.06068), §4.2 (Scenario G) and Appendices A and B
- [VibeServe introduction post](/blog/2026-05-12-introducing-vibeserve/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
- The generated systems for this scenario are not public yet.
---

## Why a generic system falls short

Each generation step in Show-o2 is part autoregressive decode (the text body, with a prefix KV cache) and part denoising step (the diffusion head, with classifier-free guidance over a conditional and an unconditional branch). That control flow is neither a decoder-only LLM nor a diffusion model. vLLM has no diffusion path, vLLM-Omni does not include this model, and the reference is research-grade PyTorch. Adding Show-o2 to a generic stack would be model-specific work competing with every other model the stack supports. A bespoke system can be wired around exactly this loop.

We allowed approximate outputs, since bitwise matching would rule out quantization, kernel swaps and step skipping. The image-quality gate above decided what counted as correct on both targets.

## Result

<figure>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px">
<img src="/blog/2026-05-12-introducing-vibeserve/img/exp/show_o2_mbp.png" alt="Speedup over PyTorch-MPS per iteration on a MacBook, reaching 6.27× against a 6.7× ceiling.">
<img src="/blog/2026-05-12-introducing-vibeserve/img/exp/show_o2_h100.png" alt="p50 latency per iteration on an H100, falling from 873 ms to 687 ms.">
</div>
<figcaption>Left: speedup over PyTorch-MPS on the MacBook; the dotted line is the fp16 kernel-peak ceiling (6.7×). Right: p50 latency on the H100 (lower is better).</figcaption>
</figure>

On the **MacBook**, latency reached **15.54 s, 6.27×** faster than PyTorch-MPS and within about 7% of a 14.5 s floor, computed by replacing every per-step component with its fp16 kernel-perfect time. On the **H100**, p50 latency fell from **873 ms to 687 ms (21.4%)** over 20 iterations.

## How the agents got there

**MacBook**

1. **Port to MLX (2.4×).** The agents rewrote the Qwen2.5-1.5B body and the diffusion head in MLX, and removed a redundant SigLIP pass over the noisy latents on every step.
2. **Cache across steps (3.5×).** Prefix KV caches on the body and the head, plus trimming prefill to the active image span. The body then ran at about 92% of the fp16 compute peak.
3. **CFG stride (6.27×).** Run the unconditional guidance branch on only one of every 16 steps and reuse its cached output on the rest.

**H100**

Gains came early: CUDA-graph replay and prewarming, trimming inactive diffusion tokens, restricting AdaLN to the active image span, and trimming the Qwen tail. Later rounds mostly mapped the limits.

## What didn't work

- **Quantizing the body.** It is compute-bound, so weight quantization made it slower. Only the bandwidth-bound head kept a quantized path.
- **Aggressive trimming and naive batching** on the H100 failed the image-quality gate.
- **FlashAttention-2, GQA, `torch.compile` and fp16** changed outputs or produced NaNs.
- **Reusing the Qwen prefix** gave nothing: the text prefix is tiny next to the 730-token image span.

## Starting from vLLM-Omni instead

A second H100 run started from vLLM-Omni v0.24.1. The agents built the serving layer around it (FastAPI endpoints, VAE integration) but implemented Show-o2's forward pass outside its abstractions, projecting only the 4,380 active image tokens instead of the full 6,144-token sequence. At 4 diffusion steps, p50 latency went from 509.6 ms to 324.8 ms over 13 rounds; the active-span path was the biggest single gain, and tuning response serialization shaved off about 104 ms more.

## Insights

- **Know where the floor is.** A physics-style floor (14.5 s) told us the MacBook result was within 7% of what the hardware allows.
- **Quantize by bottleneck, not by habit.** The same quantization helped the bandwidth-bound head and hurt the compute-bound body.
- **A quality gate makes approximate optimizations safe.** CFG striding and span trimming change the computation; the image-quality checker decided which changes stayed.
- **Same model, different winning moves.** On the MacBook the big wins were porting and cross-step reuse; on the H100 they were graph capture and trimming.

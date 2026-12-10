---
title: Metal megakernels for speech encoding and diarization on a MacBook
order: 12
short: Metal kernels for ASR
source_label: SyFI blog · Megakernels
summary: Murmur's speech pipeline spends real time in VibeVoice's speech encoder and pyannote's diarization, which are built from convolutions, LSTMs and clustering rather than transformer layers. Agents wrote fused Metal kernels for both on an Apple M4 Max, making the encoder 1.59× and diarization 2.21× faster with identical outputs.
card: Fused Metal kernels for the convolution, LSTM and clustering parts of a speech pipeline. 1.59× faster encoding and 2.21× faster diarization on an M4 Max, outputs unchanged.
metric: 2.21×
metric_label: diarization vs. original Murmur
model: VibeVoice-ASR speech encoder; pyannote 3.1 diarization
device: Apple M4 Max
baseline: Murmur's MLX pipeline
highlights:
- 2.21× | pyannote diarization on a full AMI meeting (10.41 → 4.71 s)
- 1.59× | speech encoder time in transcription (16.1 → 10.1 s)
- 1,058 | speaker turns, all identical to the original
application: [Speech recognition]
modality: [Audio]
architecture: [Convolutional network, Recurrent network]
hardware: [Apple Silicon (MLX)]
specialized: [Hardware, Model architecture]
facts:
- System: [Murmur](https://github.com/uw-syfi/Murmur), a long-context ASR system, running [VibeVoice-ASR](https://huggingface.co/microsoft/VibeVoice-ASR) (8.5B speech LLM, MLX INT4 build) and [pyannote speaker-diarization-3.1](https://huggingface.co/pyannote/speaker-diarization-3.1) (FP32): a segmentation network, a WeSpeaker embedding model and clustering
- Hardware: Apple M4 Max (MLX and Metal)
- Workload: AMI meeting ES2004a (headset audio). Diarization was also timed on ES2004a Array1-01, IS1009a and TS3003a.
- Metric: Encoder time and end-to-end transcription time for a full meeting; diarization wall time from waveform to speaker turns
- Baseline: Murmur's existing MLX path. For the full-meeting encoder number, an intermediate version that already fused the encoder's seven causal taps.
- Correctness check: Encoder embeddings matched the stock encoder on 23 inputs, and a full transcription reproduced all 157 segments (text, timestamps, speakers). Diarization matched all 1,058 labelled turns across four recordings, including speaker IDs and start and end times, with identical DER.
- Run: A two-hour VibeSys campaign for each component
artifacts:
- [Speech encoder pull request](https://github.com/uw-syfi/Murmur/pull/40) (public, merged)
- [Diarization pull request](https://github.com/uw-syfi/Murmur/pull/42) (public, merged)
- [Murmur](https://github.com/uw-syfi/Murmur) (public)
- [Blog post: Democratizing Megakernels for Any Workload with VibeSys](/blog/2026-11-30-megakernels/), "Vibe-megakernels in the wild"
- [Murmur blog post](https://syfi.cs.washington.edu/blog/2026-11-13-murmur/)
- [VibeSys source code](https://github.com/uw-syfi/vibesys) (public)
---

## Why a generic system falls short

Megakernels and fused kernels usually target the transformer layers of mainstream LLMs. Before VibeVoice-ASR decodes, its speech encoders turn raw audio into features, and pyannote labels who speaks when. Those stages are causal convolutions, a residual CNN, a bidirectional LSTM and hierarchical clustering. On a MacBook they run through MLX and Metal. These are long-tail workloads that would benefit from fusion, but where the engineering effort has been the bottleneck.

## Result

![Latency of the VibeVoice speech encoders and of pyannote speaker diarization on one AMI meeting, before and after VibeSys, on an Apple M4 Max.](/blog/2026-11-30-megakernels/img/murmur.png)

<p class="caption">Latency of two Murmur components on AMI meeting ES2004a (headset audio) on an Apple M4 Max, before and after a two-hour VibeSys campaign each.</p>

On a full meeting, mean encoder time fell from **16.11 s to 10.11 s (1.59×)**, and end-to-end transcription from 99.35 s to 93.36 s. Against the stock encoder on three meeting chunks, encoding took 1.008 s instead of 2.099 s.

Diarization got faster on every recording tested:

| Recording | Original | With kernels |
|---|---:|---:|
| ES2004a Mix-Headset | 10.414 s | 4.714 s |
| ES2004a Array1-01 | 10.100 s | 4.732 s |
| IS1009a Mix-Headset | 7.847 s | 3.460 s |
| TS3003a Mix-Headset | 14.230 s | 6.692 s |

On ES2004a, peak live MLX memory also dropped from 2.63 to 2.05 GiB. Both changes are merged into Murmur.

## How the agents got there

**Speech encoder**

1. **One dispatch per residual block.** At 32 to 128 channels, a single Metal dispatch computes both RMS norms, the seven-tap causal depthwise mixer, both residual updates and the two feed-forward projections with GELU. Each threadgroup loads its six-frame left context and keeps intermediates on chip, with weights packed in 8×8 tiles for SIMD-group loads.
2. **Partial fusion for wide blocks.** At 256 to 2,048 channels, the norms and causal mixer are fused and the feed-forward network stays in MLX. The kernel matches the reference reduction order so the embeddings do not change.

**Diarization**

1. **Winograd convolutions for speaker embeddings.** The biggest saving. The WeSpeaker stem reads filterbank features directly and fuses the 3×3 convolution, bias and ReLU, and the residual blocks use Winograd tiles with the output transform fused. This stage went from 8.38 s to 3.93 s on ES2004a.
2. **Batched LSTM.** Both directions of each LSTM layer run in one launch, and each threadgroup advances eight audio windows at once, reusing the recurrent weights across them.
3. **Faster clustering.** A tiled GPU nearest-neighbor reduction for centroid linkage, keeping the original tie-breaking rule so merges come out the same.

## Insights

- **Long-tail components are worth fusing too.** Hand-written kernels rarely target a diarization pipeline on Apple silicon. Here a two-hour agent run per component produced kernels that were merged.
- **Exactness is a useful constraint.** Both kernels match the reference reduction order and tie rules, so the outputs (157 transcript segments, 1,058 speaker turns) stay identical rather than merely close.
- **Find the dominant stage first.** In diarization, speaker embedding extraction was the largest cost, and Winograd convolutions there gave most of the gain.
- **Same approach inside a real system.** The method behind the [megakernels on B300, MI350X and Trainium2](/use-cases/megakernels-b300-mi350x-trn2/) carried over to a real application, with Murmur's own tests and benchmarks as the check.

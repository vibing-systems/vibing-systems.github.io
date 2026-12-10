---
title: Streaming Qwen3-TTS on one AWS Trainium2 chip
order: 11
short: Streaming TTS on Trainium
source_label: VibeSys run · public repo
summary: Qwen3-TTS turns text into speech with a language model, a code predictor and a streaming codec, and the task came with no Trainium server for it. Agents ported and served it on one Trainium2 chip at 26.5 requests per second of VoxServe SLO goodput, up from 0.022 for the first correct port.
card: A two-stage speech model with no Trainium server. 26.5 req/s of streaming goodput on one chip, each request playing within 200 ms and never stalling.
metric: 26.5 req/s
metric_label: SLO goodput on one Trainium2 chip
model: Qwen3-TTS 12Hz 1.7B CustomVoice
device: 1× AWS Trainium2 (trn2.3xlarge)
baseline: First correct port (0.022 req/s)
highlights:
- 26.54 req/s | goodput, from 0.022 req/s for the first correct port
- ≤ 200 ms | to first audio for each request counted in goodput, with < 10 ms of total stall
- 78 h | 44 plans tried, 164 jobs on the chip
application: [Text-to-speech]
modality: [Audio, Text]
architecture: [Dense transformer, Neural audio codec]
hardware: [AWS Trainium]
specialized: [Hardware, Model architecture, Workload]
facts:
- Model: [Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice) at revision `0c0e305`. A 28-layer Qwen3 talker (hidden 2048) predicts codebook 0 of each 80 ms frame, a 5-layer code predictor fills in codebooks 1–15, and a causal 12.5 Hz codec (an 8-layer transformer with a 72-frame sliding window and a DAC-style conv decoder) turns the 16 codes into 24 kHz audio.
- Hardware: One `trn2.3xlarge`: one Trainium2 chip, 4 logical NeuronCores (LNC=2), 96 GB of HBM, 12 host vCPUs shared with the load generator
- Workload: The main evaluation of VoxServe v2. Texts from the 4,837 LibriTTS test-clean utterances (1–71 words, 18.7 on average), speaker Ryan, English, the checkpoint's sampling defaults. Poisson arrivals at 10, 12, 14, ... req/s in 60 s windows, three arrival seeds.
- Metric: Goodput, the highest rate of requests that meet the SLO across offered rates. A request meets it if it completes, its first audio byte arrives within 200 ms (HTTP and queueing included), and playback stalls for less than 10 ms in total. Rejections count as misses, and a guard fails the run if the server says less per text character than the reference.
- Baseline: No Trainium server existed; the first correct port served 0.022 req/s. For scale, the VoxServe paper reports, on one NVIDIA H100, 47 req/s for VoxServe, 30 for SGLang-Omni, 21 for Nari Labs' engine and 6 for vLLM-Omni.
- Correctness check: Teacher-forced logprobs within mean 0.034 of the FP32 CPU reference (limit 0.08); streamed codec decode at worst 41.5 dB SNR against the reference decode (limit 15 dB); Whisper word error rate 0.014 on 16 sampled LibriTTS texts (reference 0.026). No quantization, pruning or change to the sampling distribution.
- Starting point: No server. The agents ported the model from the reference `qwen-tts` 0.1.1 package.
- Agents: VibeSys, driven by Claude
- Run: About 78 h, 44 plans and 164 hardware jobs. Every promoted step was measured on the chip and reviewed independently.
artifacts:
- [Server code, evaluation and results](https://github.com/vibesys-playground/qwen3tts-trn2-serving) (public)
- [Results and step-by-step history](https://github.com/vibesys-playground/qwen3tts-trn2-serving/blob/main/docs/RESULTS.md)
- [VoxServe paper](https://arxiv.org/abs/2602.00269), which defines the goodput metric and workload
- [VibeSys source code](https://github.com/uw-syfi/vibesys)
---

## Why a generic system falls short

**It is not one model.** Each 80 ms frame needs a talker step for codebook 0, then 15 more codes from a depth transformer, then a codec pass that turns the frame into audio. A plain implementation makes 15 host-to-device round trips per frame just for the code predictor. An LLM engine can batch the talker, but it does not schedule the predictor chain and the codec as one pipeline.

**The SLO is about each listener.** Goodput counts a request only if its audio starts within 200 ms and never runs dry. That makes codec scheduling, first-audio timing and admission control as important as raw speed.

**There was nothing to start from on Trainium.** The task provided no server. Porting the model to TorchNeuron, with static shapes and NKI kernels, was part of the job.

## Result

The server reaches **26.54 req/s** of goodput (26.51 and 26.57 over two full runs), at about 34 req/s of offered load. Repeated measurements of the same code differ by about 5%, so the two samples agree closely. For scale, the VoxServe paper reports 47 req/s for the same model on one H100.

The codec is now the bottleneck. On its own the codec core decodes about 3,400 frames per second, but only about 2,300 under full load, because of contention for the host CPU and Python's GIL rather than the chip.

## How the agents got there

1. **A correct port first (0.022 req/s).** Each frame ran as one fused device graph with exact sampling inside it, one stream at a time.
2. **Batching and a codec core (3.68 → 7.08 req/s).** Three language-model replicas on cores 0–2 with continuous batching, and the streaming codec moved to core 3. The codec scheduler then switched from round-robin to earliest deadline first.
3. **Keep the codec on the chip (8.48 → 11.09 req/s).** Codec state stays on the device, in place and indexed by slot, and the DAC residual stacks run as one fused NKI kernel.
4. **Speculate, then verify (13.02 req/s).** One device graph proposes codes 1–15 for a frame; the host checks each against an exact sample and fixes any miss, so the output distribution is exactly the model's. Batches grew to 64.
5. **Host-side cleanup (17.61 req/s).** A codec delivery thread, a shorter GIL switch interval, `gc.freeze()` after startup, a fused NKI DAC tail, and paged KV rows for streams past 512 positions.
6. **Deadlines and admission (20.02 → 26.54 req/s).** NKI ring attention for the codec, first audio held to 150 ms after arrival so every stream gets the same buffer, the talker launch overlapped with host verification, and a codec-capacity admission gate. That gate was finally replaced by one that rejects a request when accepting it would break deadlines already promised.

## Insights

- **Exact speculation removes round trips without changing the output.** Verifying the device's guesses on the host keeps the sampling distribution exact while cutting most of the per-frame host traffic.
- **Saying no is part of goodput.** Without an admission gate, goodput collapses past saturation. One gate variant scored 25.74 req/s but rejected long texts more often, so it was not promoted. The final gate reads only server state: admitted and rejected requests have the same mean length (104.1 vs. 104.3 characters).
- **Noise sets the bar.** One measurement takes 1–2 hours and varies by about 5%. A later variant measured 28.33 req/s, but that is within noise of 26.54, so it was left as future work.
- **Off the chip is where time goes next.** The remaining gap is host CPU and GIL contention between the codec thread, audio delivery, HTTP and the replicas.

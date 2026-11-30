export interface AnalyzedAudioMetrics {
  durationSec: number;
  sampleRate: number;
  rmsDb: number;
  peakDb: number;
  estimatedPitchHz: number | null;
  peaks: number[];
  wavBlob: Blob;
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function encodePcm16Wav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function mixToMono(audioBuffer: AudioBuffer): Float32Array {
  const length = audioBuffer.length;
  const numChannels = audioBuffer.numberOfChannels;
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / numChannels;
    }
  }
  return mono;
}

async function resampleTo22050Mono(audioBuffer: AudioBuffer): Promise<Float32Array> {
  const targetRate = 22050;
  if (audioBuffer.sampleRate === targetRate && audioBuffer.numberOfChannels === 1) {
    return audioBuffer.getChannelData(0);
  }
  const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * targetRate));
  const offline = new OfflineAudioContext(1, targetLength, targetRate);
  const src = offline.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

function estimateFundamentalPitchHz(samples: Float32Array, sampleRate: number): number | null {
  // Autocorrelation pitch detection on voiced central segment (75Hz - 380Hz human speech range)
  const frameSize = Math.min(4096, samples.length);
  if (frameSize < 1024) return null;

  const start = Math.floor(Math.max(0, (samples.length - frameSize) / 2));
  const frame = samples.subarray(start, start + frameSize);

  let energy = 0;
  for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
  const rms = Math.sqrt(energy / frame.length);
  if (rms < 0.008) return null;

  const minLag = Math.floor(sampleRate / 380);
  const maxLag = Math.min(Math.floor(sampleRate / 70), Math.floor(frame.length / 2));

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < frame.length - lag; i++) {
      const a = frame[i];
      const b = frame[i + lag];
      corr += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const normalized = denom > 0 ? corr / denom : 0;
    if (normalized > bestCorr) {
      bestCorr = normalized;
      bestLag = lag;
    }
  }

  if (bestCorr > 0.35 && bestLag > 0) {
    return Math.round(sampleRate / bestLag);
  }
  return null;
}

export function computeWaveformPeaks(samples: Float32Array, bins = 96): number[] {
  const step = Math.max(1, Math.floor(samples.length / bins));
  const peaks: number[] = [];
  let maxVal = 0.001;
  for (let i = 0; i < bins; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
    }
    if (peak > maxVal) maxVal = peak;
    peaks.push(peak);
  }
  return peaks.map((p) => Math.max(0.06, Math.min(1, p / maxVal)));
}

export async function analyzeAudioBlob(blob: Blob): Promise<AnalyzedAudioMetrics> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const monoOrig = mixToMono(decoded);

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < monoOrig.length; i++) {
      const v = monoOrig[i];
      sumSq += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, monoOrig.length));
    const rmsDb = Math.round(20 * Math.log10(Math.max(1e-5, rms)) * 10) / 10;
    const peakDb = Math.round(20 * Math.log10(Math.max(1e-5, peak)) * 10) / 10;

    const resampled = await resampleTo22050Mono(decoded);
    const wavBlob = encodePcm16Wav(resampled, 22050);
    const estimatedPitchHz = estimateFundamentalPitchHz(resampled, 22050);
    const peaks = computeWaveformPeaks(monoOrig, 96);

    return {
      durationSec: Math.round(decoded.duration * 100) / 100,
      sampleRate: decoded.sampleRate,
      rmsDb,
      peakDb,
      estimatedPitchHz,
      peaks,
      wavBlob,
    };
  } finally {
    await ctx.close();
  }
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

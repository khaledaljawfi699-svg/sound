export type StudioTab = 'dataset' | 'colab' | 'training' | 'synthesis';

export type ColabEngineId = 'xtts_knnvc' | 'xtts_v2' | 'embedding_fast';

export interface AcousticProfile {
  genderAndRegister: string;
  pitchProfile: string;
  speakingPace: string;
  emotionalTone: string;
  recordingQuality: string;
  detectedLanguage: string;
  recommendedBaseVoice: string;
  voiceDesignStyleEn: string;
}

export interface VoiceSample {
  id: string;
  name: string;
  blob: Blob;
  wavBlob: Blob;
  url: string;
  durationSec: number;
  sampleRate: number;
  rmsDb: number;
  peakDb: number;
  estimatedPitchHz: number | null;
  peaks: number[];
  transcript: string;
  analyzing: boolean;
  analyzed: boolean;
  profile?: AcousticProfile;
}

export interface ColabHealthStatus {
  ok: boolean;
  gpu_name: string;
  vram_total_mb: number;
  vram_used_mb: number;
  vram_free_mb: number;
  cuda_version: string;
  torch_version: string;
  engine: string;
  model_loaded: boolean;
  knnvc_loaded: boolean;
  dataset_count: number;
  speaker_latents_ready: boolean;
  training_status: string;
}

export interface TrainingStatus {
  status: 'idle' | 'running' | 'completed' | 'failed';
  mode: string;
  epoch: number;
  total_epochs: number;
  step: number;
  loss: number | null;
  loss_history: Array<{ epoch: number; loss: number }>;
  vram_used_mb: number;
  elapsed_sec: number;
  message: string;
  logs: string[];
  speaker_latents_ready?: boolean;
}

export interface GeneratedClip {
  id: string;
  text: string;
  engineLabel: string;
  engineType: 'colab_xtts' | 'colab_knnvc' | 'gemini_preview';
  language: string;
  audioUrl: string;
  blob: Blob;
  durationSec: number;
  peaks: number[];
  createdAt: string;
}

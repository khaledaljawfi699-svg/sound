import { useEffect, useRef, useState } from 'react';
import { AudioWaveform, Cpu, Sliders, Volume2 } from 'lucide-react';
import type {
  AcousticProfile,
  ColabEngineId,
  ColabHealthStatus,
  GeneratedClip,
  StudioTab,
  TrainingStatus,
  VoiceSample,
} from './types/studio';
import { analyzeAudioBlob } from './utils/audioProcessing';
import { DatasetPanel } from './components/DatasetPanel';
import { ColabBridgePanel } from './components/ColabBridgePanel';
import { TrainingPanel } from './components/TrainingPanel';
import { SynthesisStudioPanel } from './components/SynthesisStudioPanel';

const NAV_ITEMS: Array<{ id: StudioTab; label: string; step: string; icon: typeof AudioWaveform }> = [
  { id: 'dataset', label: 'العينات الصوتية', step: '01', icon: AudioWaveform },
  { id: 'colab', label: 'ربط Colab T4', step: '02', icon: Cpu },
  { id: 'training', label: 'التدريب والضبط', step: '03', icon: Sliders },
  { id: 'synthesis', label: 'استوديو التوليد', step: '04', icon: Volume2 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('dataset');

  // Voice dataset state
  const [samples, setSamples] = useState<VoiceSample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);

  // Colab T4 connection state
  const [engine, setEngine] = useState<ColabEngineId>('xtts_knnvc');
  const [colabUrl, setColabUrl] = useState('');
  const [colabToken, setColabToken] = useState('');
  const [health, setHealth] = useState<ColabHealthStatus | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  // Training state
  const [trainingMode, setTrainingMode] = useState<'finetune' | 'embedding'>('finetune');
  const [epochs, setEpochs] = useState(20);
  const [batchSize, setBatchSize] = useState(2);
  const [learningRate, setLearningRate] = useState(0.00001);
  const [language, setLanguage] = useState('ar');
  const [trainingStatus, setTrainingStatus] = useState<TrainingStatus | null>(null);
  const [uploadingAndStarting, setUploadingAndStarting] = useState(false);
  const [trainError, setTrainError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Synthesis outputs
  const [clips, setClips] = useState<GeneratedClip[]>([]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  const ingestAudioBlob = async (blob: Blob, name: string) => {
    const metrics = await analyzeAudioBlob(blob);
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const url = URL.createObjectURL(metrics.wavBlob);
    const item: VoiceSample = {
      id,
      name,
      blob,
      wavBlob: metrics.wavBlob,
      url,
      durationSec: metrics.durationSec,
      sampleRate: metrics.sampleRate,
      rmsDb: metrics.rmsDb,
      peakDb: metrics.peakDb,
      estimatedPitchHz: metrics.estimatedPitchHz,
      peaks: metrics.peaks,
      transcript: '',
      analyzing: false,
      analyzed: false,
    };
    setSamples((prev) => [...prev, item]);
    setSelectedSampleId(id);
  };

  const handleAddFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      try {
        await ingestAudioBlob(file, file.name);
      } catch {
        // ignore unreadable audio file
      }
    }
  };

  const handleRecordComplete = async (blob: Blob, name: string) => {
    await ingestAudioBlob(blob, name);
  };

  const handleRemoveSample = (id: string) => {
    setSamples((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((s) => s.id !== id);
    });
    if (selectedSampleId === id) {
      setSelectedSampleId(null);
    }
  };

  const handleUpdateTranscript = (id: string, transcript: string) => {
    setSamples((prev) => prev.map((s) => (s.id === id ? { ...s, transcript } : s)));
  };

  const handleAnalyzeSample = async (id: string) => {
    const target = samples.find((s) => s.id === id);
    if (!target) return;

    setSamples((prev) => prev.map((s) => (s.id === id ? { ...s, analyzing: true } : s)));
    try {
      const form = new FormData();
      form.append('audio', target.wavBlob, target.name.replace(/\.[^.]+$/, '') + '.wav');

      const res = await fetch('/api/voice/analyze', {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as {
        transcript?: string;
        profile?: AcousticProfile;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحليل العينة الصوتية.');
      }

      setSamples((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                analyzing: false,
                analyzed: true,
                transcript: s.transcript || data.transcript || '',
                profile: data.profile,
              }
            : s
        )
      );
    } catch (err) {
      setSamples((prev) => prev.map((s) => (s.id === id ? { ...s, analyzing: false } : s)));
      window.console.error(err);
    }
  };

  const handleConnectColab = async () => {
    setConnectError(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/colab/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ colabUrl, colabToken }),
      });
      const data = (await res.json()) as ColabHealthStatus & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر الاتصال بخادم Colab T4.');
      }
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setConnectError(err instanceof Error ? err.message : 'فشل الاتصال بخادم Colab.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectColab = () => {
    setHealth(null);
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const startStatusPolling = () => {
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    pollTimerRef.current = window.setInterval(async () => {
      try {
        const res = await fetch('/api/colab/train-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ colabUrl, colabToken }),
        });
        if (!res.ok) return;
        const statusData = (await res.json()) as TrainingStatus;
        setTrainingStatus(statusData);
        if (statusData.status === 'completed' || statusData.status === 'failed') {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          // Refresh GPU health after training finishes
          handleConnectColab().catch(() => {});
        }
      } catch {
        // transient poll error ignored
      }
    }, 1500);
  };

  const handleStartTraining = async () => {
    setTrainError(null);
    setUploadingAndStarting(true);
    try {
      // Step A: Upload normalized 22.05kHz WAVs + transcripts to Colab T4
      const form = new FormData();
      form.append('colabUrl', colabUrl);
      form.append('colabToken', colabToken);
      form.append('transcripts', JSON.stringify(samples.map((s) => s.transcript)));
      samples.forEach((s, idx) => {
        form.append('files', s.wavBlob, `sample_${idx}.wav`);
      });

      const upRes = await fetch('/api/colab/upload-dataset', {
        method: 'POST',
        body: form,
      });
      const upJson = (await upRes.json()) as { ok?: boolean; error?: string };
      if (!upRes.ok) {
        throw new Error(upJson.error || 'فشل رفع العينات إلى خادم Colab.');
      }

      // Step B: Trigger T4 training
      const trRes = await fetch('/api/colab/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          colabUrl,
          colabToken,
          mode: trainingMode,
          epochs,
          batchSize,
          learningRate,
          language,
        }),
      });
      const trJson = (await trRes.json()) as { ok?: boolean; error?: string };
      if (!trRes.ok) {
        throw new Error(trJson.error || 'تعذر بدء التدريب على T4.');
      }

      startStatusPolling();
    } catch (err) {
      setTrainError(err instanceof Error ? err.message : 'حدث خطأ أثناء بدء التدريب.');
    } finally {
      setUploadingAndStarting(false);
    }
  };

  const appendGeneratedClip = async (
    blob: Blob,
    text: string,
    engineLabel: string,
    engineType: GeneratedClip['engineType'],
    lang: string
  ) => {
    const metrics = await analyzeAudioBlob(blob);
    const clip: GeneratedClip = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      engineLabel,
      engineType,
      language: lang,
      audioUrl: URL.createObjectURL(blob),
      blob,
      durationSec: metrics.durationSec,
      peaks: metrics.peaks,
      createdAt: new Date().toLocaleTimeString('en-GB', { hour12: false }),
    };
    setClips((prev) => [clip, ...prev]);
  };

  const handleSynthesizeColab = async (params: {
    text: string;
    language: string;
    temperature: number;
    speed: number;
    repetitionPenalty: number;
  }) => {
    const res = await fetch('/api/colab/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        colabUrl,
        colabToken,
        ...params,
      }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'فشل التوليد الصوتي في Colab.');
    }
    const wavBlob = await res.blob();
    await appendGeneratedClip(
      wavBlob,
      params.text,
      'Colab T4 · XTTS-v2',
      'colab_xtts',
      params.language
    );
  };

  const handleConvertVoiceColab = async (file: File, topk: number) => {
    const form = new FormData();
    form.append('colabUrl', colabUrl);
    form.append('colabToken', colabToken);
    form.append('topk', String(topk));
    form.append('audio', file, file.name);

    const res = await fetch('/api/colab/convert-voice', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'فشل تحويل النبرة في Colab.');
    }
    const wavBlob = await res.blob();
    await appendGeneratedClip(
      wavBlob,
      `تحويل نبرة: ${file.name}`,
      'Colab T4 · kNN-VC',
      'colab_knnvc',
      'voice'
    );
  };

  const handlePreviewGemini = async (params: {
    text: string;
    stylePrompt: string;
    baseVoice: string;
  }) => {
    const res = await fetch('/api/voice/preview-tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'تعذر توليد المعاينة الفورية.');
    }
    const wavBlob = await res.blob();
    await appendGeneratedClip(
      wavBlob,
      params.text,
      `معاينة Gemini (${params.baseVoice})`,
      'gemini_preview',
      'ar'
    );
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar Navigation */}
      <aside className="w-full lg:w-[260px] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-800 bg-[#0E131D] flex flex-col justify-between">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-slate-800">
            <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
              صدى ستوديو
            </span>
          </div>

          <nav className="p-4 space-y-1.5" aria-label="أقسام الاستوديو">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {item.step}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Clean Real-State Connection Summary */}
        <div className="hidden lg:block p-5 border-t border-slate-800 space-y-2 text-xs">
          <div className="text-slate-500">حالة معالج Colab</div>
          <div className={health?.ok ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
            {health?.ok ? `${health.gpu_name} · متصل` : 'غير مربوط ببطاقة T4'}
          </div>
          {health?.ok && (
            <div className="font-mono tabular-nums text-slate-500">
              VRAM: {health.vram_used_mb} / {health.vram_total_mb} MB
            </div>
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on start, single primary action on end */}
        <header className="h-16 px-6 lg:px-10 border-b border-slate-800 bg-[#0B0F17] flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 text-sm text-slate-400 truncate">
            <span className="text-slate-500">استوديو الاستنساخ</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-100 font-medium truncate">{activeNav.label}</span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab(health?.ok ? 'synthesis' : 'colab')}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {health?.ok ? 'الذهاب لاستوديو التوليد' : 'ربط Colab T4 GPU'}
          </button>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 lg:p-10 max-w-[1280px] w-full mx-auto">
          {activeTab === 'dataset' && (
            <DatasetPanel
              samples={samples}
              selectedSampleId={selectedSampleId}
              onSelectSample={setSelectedSampleId}
              onAddFiles={handleAddFiles}
              onRecordComplete={handleRecordComplete}
              onRemoveSample={handleRemoveSample}
              onUpdateTranscript={handleUpdateTranscript}
              onAnalyzeSample={handleAnalyzeSample}
              onProceedToColab={() => setActiveTab('colab')}
            />
          )}

          {activeTab === 'colab' && (
            <ColabBridgePanel
              engine={engine}
              onChangeEngine={setEngine}
              colabUrl={colabUrl}
              colabToken={colabToken}
              onChangeUrl={setColabUrl}
              onChangeToken={setColabToken}
              health={health}
              connecting={connecting}
              connectError={connectError}
              onConnect={handleConnectColab}
              onDisconnect={handleDisconnectColab}
              onProceedToTraining={() => setActiveTab('training')}
            />
          )}

          {activeTab === 'training' && (
            <TrainingPanel
              samples={samples}
              health={health}
              trainingMode={trainingMode}
              onChangeMode={setTrainingMode}
              epochs={epochs}
              onChangeEpochs={setEpochs}
              batchSize={batchSize}
              onChangeBatchSize={setBatchSize}
              learningRate={learningRate}
              onChangeLearningRate={setLearningRate}
              language={language}
              onChangeLanguage={setLanguage}
              trainingStatus={trainingStatus}
              uploadingAndStarting={uploadingAndStarting}
              trainError={trainError}
              onStartTraining={handleStartTraining}
              onGoToColab={() => setActiveTab('colab')}
              onGoToSynthesis={() => setActiveTab('synthesis')}
            />
          )}

          {activeTab === 'synthesis' && (
            <SynthesisStudioPanel
              samples={samples}
              health={health}
              clips={clips}
              onSynthesizeColab={handleSynthesizeColab}
              onConvertVoiceColab={handleConvertVoiceColab}
              onPreviewGemini={handlePreviewGemini}
              onGoToColab={() => setActiveTab('colab')}
            />
          )}
        </main>
      </div>
    </div>
  );
}

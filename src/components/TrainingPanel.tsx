import React from 'react';
import { Play, AlertTriangle, CheckCircle2, Terminal, Cpu } from 'lucide-react';
import type { ColabHealthStatus, TrainingStatus, VoiceSample } from '../types/studio';

interface TrainingPanelProps {
  samples: VoiceSample[];
  health: ColabHealthStatus | null;
  trainingMode: 'finetune' | 'embedding';
  onChangeMode: (m: 'finetune' | 'embedding') => void;
  epochs: number;
  onChangeEpochs: (v: number) => void;
  batchSize: number;
  onChangeBatchSize: (v: number) => void;
  learningRate: number;
  onChangeLearningRate: (v: number) => void;
  language: string;
  onChangeLanguage: (v: string) => void;
  trainingStatus: TrainingStatus | null;
  uploadingAndStarting: boolean;
  trainError: string | null;
  onStartTraining: () => Promise<void>;
  onGoToColab: () => void;
  onGoToSynthesis: () => void;
}

export const TrainingPanel: React.FC<TrainingPanelProps> = ({
  samples,
  health,
  trainingMode,
  onChangeMode,
  epochs,
  onChangeEpochs,
  batchSize,
  onChangeBatchSize,
  learningRate,
  onChangeLearningRate,
  language,
  onChangeLanguage,
  trainingStatus,
  uploadingAndStarting,
  trainError,
  onStartTraining,
  onGoToColab,
  onGoToSynthesis,
}) => {
  const totalSec = samples.reduce((a, b) => a + b.durationSec, 0);
  const isRunning = trainingStatus?.status === 'running';
  const isCompleted = trainingStatus?.status === 'completed';

  const lossPoints = trainingStatus?.loss_history || [];
  const chartW = 560;
  const chartH = 180;
  const pad = 24;

  const renderLossPath = () => {
    if (lossPoints.length < 2) return '';
    const minLoss = Math.min(...lossPoints.map((p) => p.loss));
    const maxLoss = Math.max(...lossPoints.map((p) => p.loss));
    const range = Math.max(0.0001, maxLoss - minLoss);
    return lossPoints
      .map((pt, i) => {
        const x = pad + (i / (lossPoints.length - 1)) * (chartW - pad * 2);
        const y = chartH - pad - ((pt.loss - minLoss) / range) * (chartH - pad * 2);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-100">
            03. التدريب وضبط البصمة على T4 GPU
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            يرفع التطبيق عيناتك المحوّلة إلى <span className="font-mono text-slate-300">22.05kHz WAV</span> مع نصوصها إلى خادم Colab T4 لتدريب تمثيلات المتحدث ومواءمة الطيف الصوتي.
          </p>
        </div>

        <div className="flex items-center gap-6 text-sm shrink-0">
          <div>
            <div className="text-xs text-slate-500">حالة الخادم</div>
            <div className={`font-medium ${health?.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
              {health?.ok ? health.gpu_name : 'Colab غير متصل'}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-800" />
          <div>
            <div className="text-xs text-slate-500">العينات الجاهزة</div>
            <div className="font-mono tabular-nums text-slate-100 font-semibold">
              {samples.length} ({totalSec.toFixed(1)} ث)
            </div>
          </div>
        </div>
      </div>

      {/* Pre-flight Alerts if samples missing or Colab disconnected */}
      {(!health?.ok || samples.length === 0) && (
        <div className="rounded-xl border border-amber-900/60 bg-amber-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-100 space-y-1">
              <div className="font-semibold">
                {!health?.ok ? 'خادم Google Colab T4 غير مربوط بعد' : 'لم يتم رفع أي عينات صوتية'}
              </div>
              <p className="text-xs text-amber-200/80">
                {!health?.ok
                  ? 'شغّل الدفتر في Google Colab على بطاقة T4 وأدخل رابط النفق ورمز الجلسة لبدء التدريب الفعلي.'
                  : 'أضف عينة صوتية واحدة على الأقل في الخطوة 01 قبل بدء التدريب.'}
              </p>
            </div>
          </div>
          {!health?.ok && (
            <button
              type="button"
              onClick={onGoToColab}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              إعداد ربط Colab T4
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Training Configuration */}
        <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-100 border-b border-slate-800 pb-3">
            إعدادات التدريب (مضبوطة لذاكرة T4 15GB)
          </h2>

          {/* Mode */}
          <div>
            <label className="block text-xs text-slate-400 mb-2">أسلوب التدريب</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0F17] border border-slate-800">
              <button
                type="button"
                onClick={() => onChangeMode('finetune')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  trainingMode === 'finetune'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                تدريب وضبط دقيق (Fine-Tune)
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('embedding')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  trainingMode === 'embedding'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                استخراج البصمة السريع
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              {trainingMode === 'finetune'
                ? 'يجري حلقات تحسين متدرج لتمثيلات المتحدث ومطابقة الطيف الصوتي (Mel-Spectrogram) على T4.'
                : 'يستخرج متجه البصمة الصوتية (Speaker Latent) في ثوانٍ للاستنساخ السريع.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">اللغة المستهدفة</label>
              <select
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value)}
                className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="ar">العربية (ar)</option>
                <option value="en">الإنجليزية (en)</option>
                <option value="fr">الفرنسية (fr)</option>
                <option value="es">الإسبانية (es)</option>
                <option value="tr">التركية (tr)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">حجم الدفعة (Batch Size)</label>
              <select
                value={batchSize}
                onChange={(e) => onChangeBatchSize(Number(e.target.value))}
                disabled={trainingMode === 'embedding'}
                className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-2 text-sm font-mono text-slate-100 disabled:opacity-50 focus:border-blue-500 focus:outline-none"
              >
                <option value={2}>2 (آمن لـ T4)</option>
                <option value={4}>4 (متوازن)</option>
                <option value={8}>8 (مكثف)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                عدد الحقب (Epochs): <span className="font-mono text-slate-200">{epochs}</span>
              </label>
              <input
                type="range"
                min={5}
                max={60}
                step={5}
                disabled={trainingMode === 'embedding'}
                value={epochs}
                onChange={(e) => onChangeEpochs(Number(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer disabled:opacity-40"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">معدل التعلم (Learning Rate)</label>
              <select
                value={learningRate}
                onChange={(e) => onChangeLearningRate(Number(e.target.value))}
                disabled={trainingMode === 'embedding'}
                className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-2 text-sm font-mono text-slate-100 disabled:opacity-50 focus:border-blue-500 focus:outline-none"
              >
                <option value={0.000005}>5e-6 (دقيق)</option>
                <option value={0.00001}>1e-5 (قياسي)</option>
                <option value={0.00002}>2e-5 (سريع)</option>
              </select>
            </div>
          </div>

          {trainError && (
            <div className="rounded-lg bg-red-950/40 border border-red-900/60 px-3.5 py-2.5 text-xs text-red-300">
              {trainError}
            </div>
          )}

          <div className="pt-2 space-y-3">
            <button
              type="button"
              disabled={!health?.ok || samples.length === 0 || uploadingAndStarting || isRunning}
              onClick={onStartTraining}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>
                {uploadingAndStarting
                  ? 'جاري رفع العينات وبدء التدريب...'
                  : isRunning
                  ? 'التدريب قيد التشغيل على T4...'
                  : 'رفع العينات وبدء التدريب على T4'}
              </span>
            </button>

            {isCompleted && (
              <button
                type="button"
                onClick={onGoToSynthesis}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>الانتقال إلى استوديو توليد الصوت المستنسخ</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Telemetry & Loss Curve */}
        <div className="xl:col-span-7 space-y-5">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-400" />
                <h2 className="text-base font-semibold text-slate-100">مراقبة التدريب ومنحنى الخطأ (Loss)</h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {trainingStatus?.message || 'في انتظار بدء التدريب'}
              </span>
            </div>

            {/* Tabular Progress Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">الحقبة (Epoch)</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-100 mt-0.5">
                  {trainingStatus ? `${trainingStatus.epoch} / ${trainingStatus.total_epochs}` : '0 / 0'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">قيمة الخسارة (Loss)</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-blue-400 mt-0.5">
                  {trainingStatus?.loss !== null && trainingStatus?.loss !== undefined
                    ? trainingStatus.loss.toFixed(5)
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">ذاكرة T4 المستخدمة</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-100 mt-0.5">
                  {trainingStatus ? `${trainingStatus.vram_used_mb} MB` : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">الزمن المنقضي</div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-100 mt-0.5">
                  {trainingStatus ? `${trainingStatus.elapsed_sec.toFixed(1)} ث` : '0.0 ث'}
                </div>
              </div>
            </div>

            {/* SVG Loss Curve */}
            <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-4" dir="ltr">
              {lossPoints.length >= 2 ? (
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-[180px] overflow-visible"
                >
                  <line
                    x1={pad}
                    y1={chartH - pad}
                    x2={chartW - pad}
                    y2={chartH - pad}
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                  <line
                    x1={pad}
                    y1={pad}
                    x2={pad}
                    y2={chartH - pad}
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                  <path
                    d={renderLossPath()}
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <div className="h-[140px] flex items-center justify-center text-xs text-slate-500">
                  سيتم رسم منحنى تناقص الخسارة (Training Loss Curve) تلقائياً فور بدء التدريب على T4
                </div>
              )}
            </div>

            {/* Colab Worker Logs */}
            <div className="rounded-lg bg-[#0B0F17] border border-slate-800 overflow-hidden">
              <div className="px-4 py-2 border-b border-slate-800 flex items-center gap-2 text-xs text-slate-400">
                <Terminal className="w-3.5 h-3.5" />
                <span>سجل خادم Colab المباشر</span>
              </div>
              <div
                dir="ltr"
                className="p-4 font-mono text-xs text-slate-300 max-h-[160px] overflow-y-auto space-y-1"
              >
                {trainingStatus?.logs?.length ? (
                  trainingStatus.logs.map((line, i) => <div key={i}>{line}</div>)
                ) : (
                  <div className="text-slate-600">No training logs received yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import { Volume2, Download, Upload, Wand2, ArrowLeftRight } from 'lucide-react';
import type { ColabHealthStatus, GeneratedClip, VoiceSample } from '../types/studio';
import { WaveformCanvas } from './WaveformCanvas';

interface SynthesisStudioPanelProps {
  samples: VoiceSample[];
  health: ColabHealthStatus | null;
  clips: GeneratedClip[];
  onSynthesizeColab: (params: {
    text: string;
    language: string;
    temperature: number;
    speed: number;
    repetitionPenalty: number;
  }) => Promise<void>;
  onConvertVoiceColab: (file: File, topk: number) => Promise<void>;
  onPreviewGemini: (params: {
    text: string;
    stylePrompt: string;
    baseVoice: string;
  }) => Promise<void>;
  onGoToColab: () => void;
}

const SAMPLE_PROMPTS = [
  'أهلاً بكم في هذه التجربة الصوتية، أصبحت تقنيات الذكاء الاصطناعي قادرة على محاكاة نبرة الصوت بدقة مذهلة.',
  'النجاح لا يأتي صدفة، بل هو ثمرة التخطيط المستمر والعمل الجاد على تطوير المهارات كل يوم.',
  'Hello everyone, this voice clone was trained directly on a Google Colab Tesla T4 GPU.',
];

export const SynthesisStudioPanel: React.FC<SynthesisStudioPanelProps> = ({
  samples,
  health,
  clips,
  onSynthesizeColab,
  onConvertVoiceColab,
  onPreviewGemini,
  onGoToColab,
}) => {
  const primarySample = samples[0] || null;
  const analyzedProfile = samples.find((s) => s.profile)?.profile;

  const [mode, setMode] = useState<'colab_xtts' | 'colab_knnvc' | 'gemini_preview'>(
    health?.ok ? 'colab_xtts' : 'gemini_preview'
  );
  const [text, setText] = useState(SAMPLE_PROMPTS[0]);
  const [language, setLanguage] = useState('ar');
  const [temperature, setTemperature] = useState(0.65);
  const [speed, setSpeed] = useState(1.0);
  const [repetitionPenalty, setRepetitionPenalty] = useState(2.0);

  // Voice-to-voice guide file
  const guideInputRef = useRef<HTMLInputElement | null>(null);
  const [guideFile, setGuideFile] = useState<File | null>(null);
  const [topk, setTopk] = useState(4);

  // Gemini voice design overrides
  const [baseVoice, setBaseVoice] = useState(analyzedProfile?.recommendedBaseVoice || 'Charon');
  const [stylePrompt, setStylePrompt] = useState(
    analyzedProfile?.voiceDesignStyleEn ||
      'Warm, articulate, natural Arabic studio voice with balanced pacing and clear resonance.'
  );

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      if (mode === 'colab_xtts') {
        await onSynthesizeColab({ text, language, temperature, speed, repetitionPenalty });
      } else if (mode === 'colab_knnvc') {
        if (!guideFile) {
          throw new Error('يرجى اختيار مقطع صوتي مرجعي لتحويل نبرته.');
        }
        await onConvertVoiceColab(guideFile, topk);
      } else {
        await onPreviewGemini({
          text,
          stylePrompt: analyzedProfile?.voiceDesignStyleEn || stylePrompt,
          baseVoice: analyzedProfile?.recommendedBaseVoice || baseVoice,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر توليد المقطع الصوتي.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-100">
            04. استوديو توليد ومحاكاة الصوت
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            حوّل أي نص مكتوب أو تسجيل مرجعي إلى الصوت المستنسخ عبر نموذج <span className="font-mono text-slate-300">Colab T4</span> المدرب، أو اختبر محاكاة فورية لنمط الصوت عبر <span className="font-mono text-slate-300">Gemini Voice Design</span>.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setMode('colab_xtts')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'colab_xtts'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            محرك Colab T4 (XTTS-v2)
          </button>
          <button
            type="button"
            onClick={() => setMode('colab_knnvc')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'colab_knnvc'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            تحويل نبرة (Voice-to-Voice)
          </button>
          <button
            type="button"
            onClick={() => setMode('gemini_preview')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'gemini_preview'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            معاينة فورية (Gemini)
          </button>
        </div>
      </div>

      {/* Main Two-Column Synthesis Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Prompt & Parameters */}
        <div className="xl:col-span-6 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
          {(mode === 'colab_xtts' || mode === 'colab_knnvc') && !health?.ok && (
            <div className="rounded-lg bg-amber-950/30 border border-amber-900/60 p-4 flex items-center justify-between gap-4">
              <div className="text-xs text-amber-200 leading-relaxed">
                للتوليد بالبصمة المدربة على <span className="font-mono">T4 GPU</span>، اربط جلسة Google Colab أولاً أو استخدم وضع <span className="font-semibold">معاينة فورية (Gemini)</span>.
              </div>
              <button
                type="button"
                onClick={onGoToColab}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                ربط Colab
              </button>
            </div>
          )}

          {mode === 'colab_knnvc' ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  تحويل نبرة مقطع صوتي إلى صوتك المدرب (kNN-VC)
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  ارفع أي تسجيل (أنت أو شخص آخر) ليقوم نموذج WavLM kNN-VC على بطاقة T4 باستبدال نبرة الصوت مع الحفاظ على الكلمات والأداء.
                </p>
              </div>

              <div
                onClick={() => guideInputRef.current?.click()}
                className="rounded-lg border border-dashed border-slate-700 hover:border-slate-500 bg-[#0B0F17] p-6 text-center cursor-pointer transition-colors"
              >
                <input
                  ref={guideInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => setGuideFile(e.target.files?.[0] || null)}
                />
                <Upload className="w-6 h-6 text-blue-400 mx-auto mb-2" />
                <div className="text-sm font-medium text-slate-200">
                  {guideFile ? guideFile.name : 'اختر المقطع الصوتي المراد تحويل نبرته'}
                </div>
                <div className="text-xs text-slate-500 mt-1">WAV, MP3, M4A</div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  دقة المطابقة (k-Nearest Neighbors): <span className="font-mono text-slate-200">{topk}</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={topk}
                  onChange={(e) => setTopk(Number(e.target.value))}
                  className="w-full accent-blue-500 cursor-pointer"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-semibold text-slate-100">
                  النص المطلوب نطقه
                </label>
                <span className="text-xs text-slate-500">
                  التشكيل الجزئي وعلامات الترقيم تحسّن مخارج الحروف
                </span>
              </div>

              <textarea
                rows={5}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="اكتب الجملة أو الفقرة هنا..."
                className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-blue-500 focus:outline-none p-4 text-sm text-slate-100 leading-relaxed placeholder:text-slate-600"
              />

              {/* Quick phrase selectors */}
              <div className="flex flex-wrap items-center gap-2">
                {SAMPLE_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setText(p)}
                    className="px-2.5 py-1 rounded-md bg-[#0B0F17] hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition-colors cursor-pointer"
                  >
                    نموذج نصي {idx + 1}
                  </button>
                ))}
              </div>

              {mode === 'colab_xtts' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-800 pt-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">لغة النطق</label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="ar">العربية (ar)</option>
                      <option value="en">الإنجليزية (en)</option>
                      <option value="fr">الفرنسية (fr)</option>
                      <option value="es">الإسبانية (es)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">
                      السرعة: <span className="font-mono text-slate-200">{speed.toFixed(2)}x</span>
                    </label>
                    <input
                      type="range"
                      min={0.7}
                      max={1.3}
                      step={0.05}
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      className="w-full accent-blue-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">
                      التنوع (Temp): <span className="font-mono text-slate-200">{temperature.toFixed(2)}</span>
                    </label>
                    <input
                      type="range"
                      min={0.2}
                      max={0.95}
                      step={0.05}
                      value={temperature}
                      onChange={(e) => setTemperature(Number(e.target.value))}
                      className="w-full accent-blue-500 cursor-pointer"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1.5">
                      معامل منع التكرار (Repetition Penalty): <span className="font-mono text-slate-200">{repetitionPenalty.toFixed(1)}</span>
                    </label>
                    <input
                      type="range"
                      min={1.0}
                      max={5.0}
                      step={0.5}
                      value={repetitionPenalty}
                      onChange={(e) => setRepetitionPenalty(Number(e.target.value))}
                      className="w-full accent-blue-500 cursor-pointer"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4 border-t border-slate-800 pt-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">
                        النبرة المرجعية الأقرب
                      </label>
                      <select
                        value={analyzedProfile?.recommendedBaseVoice || baseVoice}
                        onChange={(e) => setBaseVoice(e.target.value)}
                        className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="Charon">Charon (عميق وهادئ)</option>
                        <option value="Fenrir">Fenrir (قوي وواضح)</option>
                        <option value="Puck">Puck (حيوي ومتوسط)</option>
                        <option value="Kore">Kore (نسائي دافئ)</option>
                        <option value="Zephyr">Zephyr (نسائي ناعم)</option>
                      </select>
                    </div>
                    <div className="text-xs text-slate-400 flex items-end pb-1">
                      {analyzedProfile
                        ? 'تم تطبيق توصيف بصمتك الصوتية تلقائياً من الخطوة 01'
                        : 'حلّل عينتك في الخطوة 01 لضبط الوصف تلقائياً'}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">
                      وصف الأسلوب الصوتي (Voice Design Persona)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={analyzedProfile?.voiceDesignStyleEn || stylePrompt}
                      onChange={(e) => setStylePrompt(e.target.value)}
                      className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 py-2 text-xs font-mono text-slate-200 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-950/40 border border-red-900/60 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={generating || ((mode === 'colab_xtts' || mode === 'colab_knnvc') && !health?.ok)}
            onClick={handleGenerate}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            <span>
              {generating
                ? 'جاري تركيب الصوت...'
                : mode === 'colab_xtts'
                ? 'توليد الصوت المستنسخ عبر Colab T4'
                : mode === 'colab_knnvc'
                ? 'تحويل النبرة عبر Colab T4'
                : 'توليد معاينة صوتية فورية'}
            </span>
          </button>
        </div>

        {/* Right: Side-by-Side Reference & Generated Outputs */}
        <div className="xl:col-span-6 space-y-5">
          {/* Reference Original Audio for A/B Comparison */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <ArrowLeftRight className="w-4 h-4 text-slate-400" />
                <span>المقارنة المرجعية (الصوت الأصلي المرفوع)</span>
              </div>
              {primarySample && (
                <span className="text-xs text-slate-400 truncate max-w-[180px]">
                  {primarySample.name}
                </span>
              )}
            </div>
            {primarySample ? (
              <WaveformCanvas
                src={primarySample.url}
                peaks={primarySample.peaks}
                durationSec={primarySample.durationSec}
                accentColor="#64748B"
              />
            ) : (
              <div className="text-xs text-slate-500 py-2">
                ارفع عينة صوتية في الخطوة 01 لتتمكن من مقارنتها بالصوت الناتج هنا.
              </div>
            )}
          </div>

          {/* Generated Clips */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] divide-y divide-slate-800">
            <div className="px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Volume2 className="w-4 h-4 text-blue-400" />
                <span>المقاطع الصوتية المولّدة</span>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {clips.length} مقاطع
              </span>
            </div>

            {clips.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                ستظهر هنا المقاطع الصوتية الناتجة مع مشغّل الموجة الصوتية وزر التحميل بصيغة WAV.
              </div>
            ) : (
              clips.map((clip) => (
                <div key={clip.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="text-blue-400 font-medium">{clip.engineLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{clip.createdAt}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{clip.durationSec.toFixed(1)} ث</span>
                      </div>
                      <p className="text-sm text-slate-100 leading-relaxed">{clip.text}</p>
                    </div>
                    <a
                      href={clip.audioUrl}
                      download={`sada_cloned_${clip.id}.wav`}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-100 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>WAV</span>
                    </a>
                  </div>
                  <WaveformCanvas
                    src={clip.audioUrl}
                    peaks={clip.peaks}
                    durationSec={clip.durationSec}
                    accentColor={clip.engineType === 'gemini_preview' ? '#10B981' : '#3B82F6'}
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Upload, Mic, Square, Sparkles, Trash2, Download, FileAudio } from 'lucide-react';
import type { VoiceSample } from '../types/studio';
import { WaveformCanvas } from './WaveformCanvas';
import { formatDuration } from '../utils/audioProcessing';

interface DatasetPanelProps {
  samples: VoiceSample[];
  selectedSampleId: string | null;
  onSelectSample: (id: string) => void;
  onAddFiles: (files: FileList | File[]) => Promise<void>;
  onRecordComplete: (blob: Blob, name: string) => Promise<void>;
  onRemoveSample: (id: string) => void;
  onUpdateTranscript: (id: string, transcript: string) => void;
  onAnalyzeSample: (id: string) => Promise<void>;
  onProceedToColab: () => void;
}

export const DatasetPanel: React.FC<DatasetPanelProps> = ({
  samples,
  selectedSampleId,
  onSelectSample,
  onAddFiles,
  onRecordComplete,
  onRemoveSample,
  onUpdateTranscript,
  onAnalyzeSample,
  onProceedToColab,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const [isDragging, setIsDragging] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
    };
  }, []);

  const startRecording = async () => {
    setRecordError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const draw = () => {
        const canvas = liveCanvasRef.current;
        if (canvas) {
          const c2d = canvas.getContext('2d');
          if (c2d) {
            const w = canvas.clientWidth || 320;
            const h = 44;
            const dpr = window.devicePixelRatio || 1;
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            c2d.scale(dpr, dpr);
            c2d.clearRect(0, 0, w, h);

            analyser.getByteFrequencyData(dataArray);
            const bars = 48;
            const step = Math.floor(dataArray.length / bars);
            const barW = Math.max(2, (w - (bars - 1) * 2) / bars);
            for (let i = 0; i < bars; i++) {
              const v = dataArray[i * step] / 255;
              const barH = Math.max(3, v * (h - 6));
              c2d.fillStyle = v > 0.7 ? '#F59E0B' : '#3B82F6';
              c2d.beginPath();
              c2d.roundRect(i * (barW + 2), (h - barH) / 2, barW, barH, 1.5);
              c2d.fill();
            }
          }
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const count = samples.length + 1;
        await onRecordComplete(blob, `تسجيل_ميكروفون_${count}.wav`);
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordSeconds(0);
      setIsRecording(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'تعذر الوصول إلى الميكروفون. تحقق من أذونات المتصفح.';
      setRecordError(msg);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const selectedSample = samples.find((s) => s.id === selectedSampleId) || samples[0] || null;
  const totalDuration = samples.reduce((acc, s) => acc + s.durationSec, 0);

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-100">
            01. إعداد العينات الصوتية واستخراج البصمة
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            ارفع تسجيلاً واضحاً بصوتك (أو سجّل مباشرة عبر الميكروفون) لمدة 10 إلى 60 ثانية بدون موسيقى خلفية. يتم تحويل جميع المقاطع تلقائياً إلى صيغة{' '}
            <span className="font-mono text-slate-300">WAV 22.05kHz Mono</span> القياسية لتدريب XTTS-v2 على Colab T4.
          </p>
        </div>
        <div className="flex items-center gap-6 text-sm shrink-0">
          <div>
            <div className="text-xs text-slate-500">عدد العينات</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-100">
              {samples.length}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-800" />
          <div>
            <div className="text-xs text-slate-500">المدة الإجمالية</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-100">
              {totalDuration.toFixed(1)} ث
            </div>
          </div>
          {samples.length > 0 && (
            <button
              type="button"
              onClick={onProceedToColab}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              المتابعة إلى ربط Colab T4
            </button>
          )}
        </div>
      </div>

      {/* Upload + Live Mic Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              await onAddFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`lg:col-span-7 rounded-xl border border-dashed p-6 flex flex-col justify-center items-center text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-blue-500 bg-blue-950/20'
              : 'border-slate-700 bg-[#111827] hover:border-slate-500'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
            multiple
            className="hidden"
            onChange={async (e) => {
              if (e.target.files?.length) {
                await onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <Upload className="w-7 h-7 text-blue-400 mb-3" />
          <p className="text-base font-semibold text-slate-100">
            اسحب الملفات الصوتية هنا أو انقر للاختيار
          </p>
          <p className="text-xs text-slate-400 mt-1.5">
            يدعم WAV, MP3, M4A, OGG, WebM · يفضّل مقاطع ناطقة بوضوح بين 6 و 30 ثانية لكل عينة
          </p>
        </div>

        {/* Live Microphone Recorder */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">تسجيل مباشر من الميكروفون</h2>
              <p className="text-xs text-slate-400 mt-1">
                اقرأ فقرة بصوتك الطبيعي في مكان هادئ
              </p>
            </div>
            <span className="font-mono tabular-nums text-sm text-slate-300">
              {formatDuration(recordSeconds)}
            </span>
          </div>

          <div className="h-[44px] w-full rounded-lg bg-[#0B0F17] border border-slate-800 px-3 flex items-center justify-center">
            {isRecording ? (
              <canvas ref={liveCanvasRef} className="w-full h-[40px]" />
            ) : (
              <span className="text-xs text-slate-500">
                اضغط بدء التسجيل لمراقبة مستوى الإشارة الصوتية مباشرة
              </span>
            )}
          </div>

          {recordError && (
            <p className="text-xs text-red-400">{recordError}</p>
          )}

          <div className="flex items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={startRecording}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-4 h-4 text-blue-400" />
                <span>بدء التسجيل الصوتي</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-4 h-4" />
                <span>إيقاف وحفظ العينة</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty State vs Dataset List & Inspector */}
      {samples.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center space-y-2">
          <FileAudio className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-medium text-slate-200">لا توجد عينات صوتية مرفوعة بعد</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            ابدأ برفع ملف صوتي أو تسجيل جملة قصيرة عبر الميكروفون ليقوم النظام بتحليل التردد الأساسي وتجهيز ملفات التدريب.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Samples List */}
          <div className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#111827] divide-y divide-slate-800">
            <div className="px-5 py-3.5 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-100">مقاطع التدريب المجهزة</span>
              <span className="text-xs text-slate-400 tabular-nums">
                22,050 Hz · 16-bit PCM
              </span>
            </div>

            {samples.map((sample) => {
              const active = selectedSample?.id === sample.id;
              return (
                <div
                  key={sample.id}
                  onClick={() => onSelectSample(sample.id)}
                  className={`p-5 space-y-3 transition-colors cursor-pointer ${
                    active ? 'bg-slate-900/90' : 'hover:bg-slate-900/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {sample.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums mt-0.5">
                        <span>{sample.durationSec.toFixed(2)} ثانية</span>
                        <span aria-hidden="true">·</span>
                        <span>{sample.sampleRate} Hz</span>
                        <span aria-hidden="true">·</span>
                        <span>RMS {sample.rmsDb} dB</span>
                        {sample.estimatedPitchHz && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>F0 {sample.estimatedPitchHz} Hz</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={sample.analyzing}
                        onClick={() => onAnalyzeSample(sample.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                        <span>{sample.analyzing ? 'جاري التحليل...' : 'تحليل وتفريغ النص'}</span>
                      </button>

                      <a
                        href={URL.createObjectURL(sample.wavBlob)}
                        download={sample.name.replace(/\.[^.]+$/, '') + '_22k.wav'}
                        title="تنزيل بصيغة WAV القياسية"
                        className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                      >
                        <Download className="w-4 h-4" />
                      </a>

                      <button
                        type="button"
                        onClick={() => onRemoveSample(sample.id)}
                        title="حذف العينة"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div onClick={(e) => e.stopPropagation()}>
                    <WaveformCanvas
                      src={sample.url}
                      peaks={sample.peaks}
                      durationSec={sample.durationSec}
                    />
                  </div>

                  <div onClick={(e) => e.stopPropagation()}>
                    <label className="block text-xs text-slate-400 mb-1">
                      النص المنطوق (يُستخدم في ملف metadata.csv لتدريب Colab):
                    </label>
                    <input
                      type="text"
                      value={sample.transcript}
                      onChange={(e) => onUpdateTranscript(sample.id, e.target.value)}
                      placeholder="اكتب النص المنطوق في هذه العينة أو اضغط تحليل وتفريغ النص..."
                      className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-blue-500 focus:outline-none px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Acoustic Inspector */}
          <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">ملف البصمة الصوتية</h2>
                <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[260px]">
                  {selectedSample?.name}
                </p>
              </div>
              {selectedSample && !selectedSample.analyzed && (
                <button
                  type="button"
                  disabled={selectedSample.analyzing}
                  onClick={() => onAnalyzeSample(selectedSample.id)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {selectedSample.analyzing ? 'جاري التحليل...' : 'تشغيل التحليل'}
                </button>
              )}
            </div>

            {/* Computed DSP Telemetry */}
            {selectedSample && (
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500">التردد الأساسي (F0 Pitch)</div>
                  <div className="font-mono tabular-nums text-slate-100 font-medium mt-0.5">
                    {selectedSample.estimatedPitchHz ? `${selectedSample.estimatedPitchHz} Hz` : 'غير محدد'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">متوسط الشدة الصوتية (RMS)</div>
                  <div className="font-mono tabular-nums text-slate-100 font-medium mt-0.5">
                    {selectedSample.rmsDb} dBFS
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">ذروة الإشارة (Peak)</div>
                  <div className="font-mono tabular-nums text-slate-100 font-medium mt-0.5">
                    {selectedSample.peakDb} dBFS
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">معدل التعيين الأصلي</div>
                  <div className="font-mono tabular-nums text-slate-100 font-medium mt-0.5">
                    {selectedSample.sampleRate} Hz
                  </div>
                </div>
              </div>
            )}

            {/* Gemini AI Acoustic Profile */}
            {selectedSample?.profile ? (
              <div className="border-t border-slate-800 pt-5 space-y-4">
                <div className="text-xs font-medium text-blue-400">
                  التوصيف الصوتي المستخرج للمعاينة والتدريب
                </div>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">الطبقة والنوع الصوتي</dt>
                    <dd className="text-slate-100 mt-0.5">{selectedSample.profile.genderAndRegister}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">خصائص النبرة والإيقاع</dt>
                    <dd className="text-slate-200 mt-0.5">
                      {selectedSample.profile.pitchProfile} · {selectedSample.profile.speakingPace}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">الطابع واللغة</dt>
                    <dd className="text-slate-200 mt-0.5">
                      {selectedSample.profile.emotionalTone} · {selectedSample.profile.detectedLanguage}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">جودة التسجيل والتوصية لـ T4</dt>
                    <dd className="text-slate-300 text-xs leading-relaxed mt-0.5">
                      {selectedSample.profile.recordingQuality}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="border-t border-slate-800 pt-5 text-xs text-slate-400 leading-relaxed">
                اضغط على <span className="text-slate-200 font-medium">تحليل وتفريغ النص</span> لاستخراج النص المنطوق تلقائياً وتقييم نقاء الصوت قبل رفعه إلى بطاقة Colab T4.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

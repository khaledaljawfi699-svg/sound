import React, { useEffect, useState } from 'react';
import { Download, Copy, Check, Cpu, Link2, ExternalLink, RefreshCw } from 'lucide-react';
import type { ColabEngineId, ColabHealthStatus } from '../types/studio';

interface ColabCell {
  title: string;
  description: string;
  code: string;
}

interface ColabBridgePanelProps {
  engine: ColabEngineId;
  onChangeEngine: (engine: ColabEngineId) => void;
  colabUrl: string;
  colabToken: string;
  onChangeUrl: (v: string) => void;
  onChangeToken: (v: string) => void;
  health: ColabHealthStatus | null;
  connecting: boolean;
  connectError: string | null;
  onConnect: () => Promise<void>;
  onDisconnect: () => void;
  onProceedToTraining: () => void;
}

export const ColabBridgePanel: React.FC<ColabBridgePanelProps> = ({
  engine,
  onChangeEngine,
  colabUrl,
  colabToken,
  onChangeUrl,
  onChangeToken,
  health,
  connecting,
  connectError,
  onConnect,
  onDisconnect,
  onProceedToTraining,
}) => {
  const [cells, setCells] = useState<ColabCell[]>([]);
  const [filename, setFilename] = useState('sada_voice_cloning_xtts_knnvc_t4.ipynb');
  const [loadingNotebook, setLoadingNotebook] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [activeCellIdx, setActiveCellIdx] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoadingNotebook(true);
      try {
        const res = await fetch(`/api/colab/notebook?engine=${encodeURIComponent(engine)}`);
        const data = (await res.json()) as { filename: string; cells: ColabCell[] };
        if (!cancelled && data.cells) {
          setCells(data.cells);
          setFilename(data.filename);
          setActiveCellIdx(0);
        }
      } catch {
        // handled silently
      } finally {
        if (!cancelled) setLoadingNotebook(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [engine]);

  const copyCell = async (idx: number, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const vramPercent =
    health && health.vram_total_mb > 0
      ? Math.min(100, Math.round((health.vram_used_mb / health.vram_total_mb) * 100))
      : 0;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-100">
            02. ربط Google Colab T4 GPU
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            يعمل التدريب والاستنساخ العصبي مباشرة على بطاقة <span className="font-mono text-slate-300">Tesla T4 (15 GB VRAM)</span> في حسابك على Google Colab مجاناً عبر نفق مشفّر، مع تحكم كامل من هذه الواجهة.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <a
            href="https://colab.research.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-4 h-4 text-slate-300" />
            <span>فتح Google Colab</span>
          </a>
          <a
            href={`/api/colab/notebook?engine=${encodeURIComponent(engine)}&download=1`}
            download={filename}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>تنزيل دفتر Colab (.ipynb)</span>
          </a>
        </div>
      </div>

      {/* Engine Choice + Live Connection Form */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Notebook Setup & Cells */}
        <div className="xl:col-span-7 space-y-5">
          {/* Engine Selection */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-100">اختيار محرك الاستنساخ على T4</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  يتم تحديث خلايا بايثون وملف ipynb تلقائياً حسب المحرك المختار
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#0B0F17] rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeEngine('xtts_knnvc')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    engine === 'xtts_knnvc'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  XTTS-v2 + kNN-VC (شامل)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeEngine('xtts_v2')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    engine === 'xtts_v2'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  XTTS-v2 فقط
                </button>
                <button
                  type="button"
                  onClick={() => onChangeEngine('embedding_fast')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    engine === 'embedding_fast'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  استنساخ فوري خفيف
                </button>
              </div>
            </div>

            {/* 3 concise setup steps */}
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-800 pt-4 text-xs text-slate-300 leading-relaxed">
              <li>
                <span className="font-semibold text-slate-100 block mb-0.5">1. رفع الدفتر وتفعيل T4</span>
                ارفع ملف <span className="font-mono text-slate-200">.ipynb</span> إلى Colab ثم اختر{' '}
                <span className="font-mono text-slate-200">Runtime → T4 GPU</span>.
              </li>
              <li>
                <span className="font-semibold text-slate-100 block mb-0.5">2. تشغيل الخلايا الثلاث</span>
                شغّل الخلايا 1 و 2 و 3 بالترتيب لتثبيت XTTS-v2 وتشغيل الخادم.
              </li>
              <li>
                <span className="font-semibold text-slate-100 block mb-0.5">3. نسخ رابط النفق والرمز</span>
                انسخ رابط <span className="font-mono text-slate-200">trycloudflare.com</span> ورمز الجلسة وألصقهما هنا.
              </li>
            </ol>
          </div>

          {/* Code Cell Inspector */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1">
                {cells.map((c, idx) => (
                  <button
                    key={c.title}
                    type="button"
                    onClick={() => setActiveCellIdx(idx)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeCellIdx === idx
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    خلية {idx + 1}
                  </button>
                ))}
              </div>
              {cells[activeCellIdx] && (
                <button
                  type="button"
                  onClick={() => copyCell(activeCellIdx, cells[activeCellIdx].code)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedIdx === activeCellIdx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ كود الخلية</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {loadingNotebook ? (
              <div className="p-6 text-xs text-slate-400">جاري تجهيز خلايا Colab...</div>
            ) : cells[activeCellIdx] ? (
              <div>
                <div className="px-5 py-3 bg-[#0E131D] border-b border-slate-800">
                  <div className="text-sm font-medium text-slate-100">{cells[activeCellIdx].title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{cells[activeCellIdx].description}</div>
                </div>
                <pre
                  dir="ltr"
                  className="p-5 text-xs font-mono text-slate-300 bg-[#0B0F17] overflow-x-auto max-h-[340px] leading-relaxed"
                >
                  <code>{cells[activeCellIdx].code}</code>
                </pre>
              </div>
            ) : null}
          </div>
        </div>

        {/* Right: Connection Form & T4 Hardware Telemetry */}
        <div className="xl:col-span-5 space-y-5">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Link2 className="w-5 h-5 text-blue-400" />
                <h2 className="text-base font-semibold text-slate-100">بيانات الاتصال بخادم Colab</h2>
              </div>
              <span
                className={`text-xs font-medium ${
                  health?.ok ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {health?.ok ? 'متصل بـ T4 GPU' : 'غير متصل'}
              </span>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  رابط النفق (Cloudflare / Ngrok HTTPS URL)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={colabUrl}
                  onChange={(e) => onChangeUrl(e.target.value)}
                  placeholder="https://example-word.trycloudflare.com"
                  className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-blue-500 focus:outline-none px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  رمز الجلسة (COLAB_API_TOKEN)
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={colabToken}
                  onChange={(e) => onChangeToken(e.target.value)}
                  placeholder="أدخل رمز الجلسة المطبوع في الخلية 2 أو 3"
                  className="w-full rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-blue-500 focus:outline-none px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-600"
                />
              </div>
            </div>

            {connectError && (
              <div className="rounded-lg bg-red-950/40 border border-red-900/60 px-3.5 py-2.5 text-xs text-red-300 leading-relaxed">
                {connectError}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={connecting}
                onClick={onConnect}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${connecting ? 'animate-spin' : ''}`} />
                <span>{connecting ? 'جاري التحقق من T4...' : 'اختبار الاتصال وفحص T4'}</span>
              </button>
              {health?.ok && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  قطع الاتصال
                </button>
              )}
            </div>
          </div>

          {/* Hardware Telemetry */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3.5">
              <Cpu className="w-5 h-5 text-slate-300" />
              <h3 className="text-sm font-semibold text-slate-100">مواصفات العتاد المتصل (Colab Telemetry)</h3>
            </div>

            {health?.ok ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-slate-500">معالج الرسوميات</div>
                    <div className="font-mono text-slate-100 font-medium mt-0.5">
                      {health.gpu_name}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">CUDA / PyTorch</div>
                    <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                      {health.cuda_version} / {health.torch_version}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">حالة محرك XTTS-v2</div>
                    <div className="text-emerald-400 font-medium mt-0.5">
                      {health.model_loaded ? 'محمّل في الذاكرة' : 'قيد التحميل'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">محول النبرة kNN-VC</div>
                    <div className="text-slate-200 mt-0.5">
                      {health.knnvc_loaded ? 'جاهز للتحويل' : 'غير مفعّل'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5 tabular-nums">
                    <span>استهلاك ذاكرة GPU (VRAM)</span>
                    <span className="font-mono">
                      {health.vram_used_mb} / {health.vram_total_mb} MB ({vramPercent}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0B0F17] overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{ width: `${vramPercent}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onProceedToTraining}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  الانتقال إلى التدريب وضبط النموذج
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-400 leading-relaxed space-y-2">
                <p>
                  بمجرد تشغيل الخلية الثالثة في Google Colab وإدخال الرابط والرمز أعلاه، ستظهر هنا قراءات بطاقة <span className="font-mono text-slate-300">Tesla T4</span> الحقيقية وحجم ذاكرة VRAM المتاحة.
                </p>
                <p className="text-slate-500">
                  ملاحظة: يمكنك أيضاً تجربة <span className="text-slate-300">المعاينة الصوتية الفورية</span> في تبويب التوليد في أي وقت.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

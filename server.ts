import express from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { generateColabNotebook } from './server/colabNotebook.ts';
import type { ColabEngineId } from './server/colabNotebook.ts';
import { validateColabTunnelUrl } from './server/security.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('لم يتم العثور على مفتاح GEMINI_API_KEY في بيئة الخادم.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB max per file
    files: 20,
  },
  fileFilter: (_req, file, cb) => {
    if (
      file.mimetype.startsWith('audio/') ||
      file.mimetype === 'application/octet-stream' ||
      /\.(wav|mp3|m4a|ogg|webm|flac)$/i.test(file.originalname)
    ) {
      cb(null, true);
    } else {
      cb(new Error('يُسمح فقط برفع الملفات الصوتية (WAV, MP3, M4A, OGG, WebM).'));
    }
  },
});

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // 1. Generate or download Google Colab T4 Notebook (.ipynb)
  app.get('/api/colab/notebook', (req: Request, res: Response) => {
    const rawEngine = String(req.query.engine || 'xtts_knnvc');
    const engine: ColabEngineId =
      rawEngine === 'xtts_v2' || rawEngine === 'embedding_fast' ? rawEngine : 'xtts_knnvc';
    const bundle = generateColabNotebook(engine);

    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'application/x-ipynb+json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${bundle.filename}"`);
      res.send(bundle.notebookJson);
      return;
    }

    res.json(bundle);
  });

  // 2. Connect & check Colab T4 GPU worker health
  app.post('/api/colab/connect', async (req: Request, res: Response) => {
    try {
      const { colabUrl, colabToken } = req.body as { colabUrl?: string; colabToken?: string };
      if (!colabUrl || !colabToken) {
        res.status(400).json({ error: 'يرجى إدخال رابط خادم Colab ورمز الجلسة.' });
        return;
      }

      const safeUrl = await validateColabTunnelUrl(colabUrl);
      const target = new URL('/health', safeUrl);

      const upstream = await fetch(target.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${colabToken.trim()}`,
          Accept: 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });

      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({
          error: `رفض خادم Colab الاتصال (${upstream.status}): ${text.slice(0, 200)}`,
        });
        return;
      }

      const data = await upstream.json();
      res.json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل الاتصال بخادم Colab T4.';
      res.status(400).json({ error: msg });
    }
  });

  // 3. Upload voice dataset samples to Colab T4 worker
  app.post('/api/colab/upload-dataset', upload.array('files', 20), async (req: Request, res: Response) => {
    try {
      const colabUrl = String(req.body.colabUrl || '');
      const colabToken = String(req.body.colabToken || '');
      const transcripts = String(req.body.transcripts || '[]');
      const files = (req.files as Express.Multer.File[]) || [];

      if (!colabUrl || !colabToken) {
        res.status(400).json({ error: 'بيانات الاتصال بخادم Colab غير مكتملة.' });
        return;
      }
      if (files.length === 0) {
        res.status(400).json({ error: 'لم يتم إرفاق أي ملفات صوتية.' });
        return;
      }

      const safeUrl = await validateColabTunnelUrl(colabUrl);
      const target = new URL('/upload-dataset', safeUrl);

      const form = new FormData();
      form.append('transcripts', transcripts);
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const blob = new Blob([new Uint8Array(f.buffer)], { type: f.mimetype || 'audio/wav' });
        form.append('files', blob, f.originalname || `sample_${i}.wav`);
      }

      const upstream = await fetch(target.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${colabToken.trim()}`,
        },
        body: form,
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
      });

      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({
          error: `تعذر رفع العينات إلى Colab (${upstream.status}): ${text.slice(0, 200)}`,
        });
        return;
      }

      const data = await upstream.json();
      res.json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل رفع العينات الصوتية إلى Colab.';
      res.status(400).json({ error: msg });
    }
  });

  // 4. Start T4 training / speaker conditioning
  app.post('/api/colab/train', async (req: Request, res: Response) => {
    try {
      const { colabUrl, colabToken, mode, epochs, batchSize, learningRate, language } = req.body as {
        colabUrl?: string;
        colabToken?: string;
        mode?: string;
        epochs?: number;
        batchSize?: number;
        learningRate?: number;
        language?: string;
      };

      if (!colabUrl || !colabToken) {
        res.status(400).json({ error: 'يرجى ربط خادم Colab T4 أولاً.' });
        return;
      }

      const safeUrl = await validateColabTunnelUrl(colabUrl);
      const target = new URL('/train', safeUrl);

      const upstream = await fetch(target.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${colabToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: mode === 'embedding' ? 'embedding' : 'finetune',
          epochs: Math.min(100, Math.max(1, Number(epochs) || 20)),
          batch_size: Math.min(8, Math.max(1, Number(batchSize) || 2)),
          learning_rate: Number(learningRate) || 1e-5,
          language: language || 'ar',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      });

      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({ error: `فشل بدء التدريب: ${text.slice(0, 200)}` });
        return;
      }

      res.json(await upstream.json());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر بدء التدريب على خادم Colab.';
      res.status(400).json({ error: msg });
    }
  });

  // 5. Poll T4 training progress
  app.post('/api/colab/train-status', async (req: Request, res: Response) => {
    try {
      const { colabUrl, colabToken } = req.body as { colabUrl?: string; colabToken?: string };
      if (!colabUrl || !colabToken) {
        res.status(400).json({ error: 'بيانات الاتصال مفقودة.' });
        return;
      }

      const safeUrl = await validateColabTunnelUrl(colabUrl);
      const target = new URL('/train-status', safeUrl);

      const upstream = await fetch(target.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${colabToken.trim()}`,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });

      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({ error: `فشل قراءة حالة التدريب: ${text.slice(0, 200)}` });
        return;
      }

      res.json(await upstream.json());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر قراءة حالة التدريب.';
      res.status(400).json({ error: msg });
    }
  });

  // 6. Synthesize cloned voice on Colab T4
  app.post('/api/colab/synthesize', async (req: Request, res: Response) => {
    try {
      const { colabUrl, colabToken, text, language, temperature, speed, repetitionPenalty } = req.body as {
        colabUrl?: string;
        colabToken?: string;
        text?: string;
        language?: string;
        temperature?: number;
        speed?: number;
        repetitionPenalty?: number;
      };

      if (!colabUrl || !colabToken) {
        res.status(400).json({ error: 'خادم Colab T4 غير متصل.' });
        return;
      }
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'يرجى كتابة النص المراد نطقه بالصوت المستنسخ.' });
        return;
      }

      const safeUrl = await validateColabTunnelUrl(colabUrl);
      const target = new URL('/synthesize', safeUrl);

      const upstream = await fetch(target.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${colabToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: text.trim(),
          language: language || 'ar',
          temperature: Math.min(1.0, Math.max(0.1, Number(temperature) || 0.65)),
          speed: Math.min(1.5, Math.max(0.6, Number(speed) || 1.0)),
          repetition_penalty: Number(repetitionPenalty) || 2.0,
          top_p: 0.85,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(90000),
      });

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.status(upstream.status).json({ error: `فشل التوليد في Colab: ${errText.slice(0, 200)}` });
        return;
      }

      const wavArrayBuffer = await upstream.arrayBuffer();
      const wavBuffer = Buffer.from(wavArrayBuffer);
      res.setHeader('Content-Type', 'audio/wav');
      res.send(wavBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر توليد الصوت عبر خادم Colab.';
      res.status(400).json({ error: msg });
    }
  });

  // 7. Voice-to-Voice conversion on Colab T4 (kNN-VC)
  app.post('/api/colab/convert-voice', upload.single('audio'), async (req: Request, res: Response) => {
    try {
      const colabUrl = String(req.body.colabUrl || '');
      const colabToken = String(req.body.colabToken || '');
      const topk = Number(req.body.topk) || 4;
      const file = req.file;

      if (!colabUrl || !colabToken || !file) {
        res.status(400).json({ error: 'يرجى إرفاق مقطع الصوت المرجعي والتأكد من ربط Colab.' });
        return;
      }

      const safeUrl = await validateColabTunnelUrl(colabUrl);
      const target = new URL('/convert-voice', safeUrl);

      const form = new FormData();
      const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype || 'audio/wav' });
      form.append('audio', blob, file.originalname || 'guide.wav');
      form.append('topk', String(topk));

      const upstream = await fetch(target.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${colabToken.trim()}`,
        },
        body: form,
        redirect: 'error',
        signal: AbortSignal.timeout(90000),
      });

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.status(upstream.status).json({ error: `فشل تحويل النبرة في Colab: ${errText.slice(0, 200)}` });
        return;
      }

      const wavArrayBuffer = await upstream.arrayBuffer();
      res.setHeader('Content-Type', 'audio/wav');
      res.send(Buffer.from(wavArrayBuffer));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تحويل النبرة عبر Colab.';
      res.status(400).json({ error: msg });
    }
  });

  // 8. Analyze uploaded voice sample + transcribe using Gemini Audio & Multimodal
  app.post('/api/voice/analyze', upload.single('audio'), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'يرجى رفع أو تسجيل عينة صوتية أولاً.' });
        return;
      }

      const ai = getGeminiClient();
      const base64Audio = file.buffer.toString('base64');
      const mimeType = file.mimetype && file.mimetype.startsWith('audio/') ? file.mimetype : 'audio/wav';

      const audioPart = {
        inlineData: {
          mimeType,
          data: base64Audio,
        },
      };

      const [transcribeRes, profileRes] = await Promise.all([
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              audioPart,
              { text: 'Transcribe this audio accurately in its spoken language. Output only the clean transcript text.' },
            ],
          },
        }),
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              audioPart,
              {
                text: `Analyze the speaker's vocal acoustics in this recording so we can prepare a voice cloning dataset and a voice design preview.
Return structured JSON in Arabic for user-facing labels, except recommendedBaseVoice (choose strictly one of: Puck, Charon, Kore, Fenrir, Zephyr) and voiceDesignStyleEn (a concise English acoustic style description suitable for TTS voice design, describing gender, age range, pitch, timbre, warmth, pace, and resonance).`,
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                genderAndRegister: {
                  type: Type.STRING,
                  description: 'نوع الصوت وطبقته بالعربية مثل: صوت رجالي دافئ عميق / صوت نسائي واضح متوسط الطبقة',
                },
                pitchProfile: {
                  type: Type.STRING,
                  description: 'وصف النبرة والتردد التقريبي بالعربية',
                },
                speakingPace: {
                  type: Type.STRING,
                  description: 'سرعة الإلقاء والإيقاع بالعربية',
                },
                emotionalTone: {
                  type: Type.STRING,
                  description: 'الطابع الشعوري والأسلوب بالعربية',
                },
                recordingQuality: {
                  type: Type.STRING,
                  description: 'تقييم جودة التسجيل والضوضاء الخلفية ونصيحة للتحسين قبل التدريب على T4',
                },
                detectedLanguage: {
                  type: Type.STRING,
                  description: 'اللغة أو اللهجة المكتشفة بالعربية',
                },
                recommendedBaseVoice: {
                  type: Type.STRING,
                  description: 'Strict value from: Puck, Charon, Kore, Fenrir, Zephyr',
                },
                voiceDesignStyleEn: {
                  type: Type.STRING,
                  description: 'Concise English vocal style prompt capturing pitch, timbre, cadence, warmth, and delivery.',
                },
              },
              required: [
                'genderAndRegister',
                'pitchProfile',
                'speakingPace',
                'emotionalTone',
                'recordingQuality',
                'detectedLanguage',
                'recommendedBaseVoice',
                'voiceDesignStyleEn',
              ],
            },
          },
        }),
      ]);

      const transcript = (transcribeRes.text || '').trim();
      let profile: Record<string, string> = {};
      try {
        profile = JSON.parse((profileRes.text || '{}').trim()) as Record<string, string>;
      } catch {
        profile = {};
      }

      const safeVoice = ALLOWED_VOICES.has(profile.recommendedBaseVoice)
        ? profile.recommendedBaseVoice
        : 'Charon';

      res.json({
        transcript,
        profile: {
          ...profile,
          recommendedBaseVoice: safeVoice,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تحليل العينة الصوتية.';
      res.status(500).json({ error: msg });
    }
  });

  // 9. Instant Voice Simulation Preview via Gemini Voice Design TTS
  app.post('/api/voice/preview-tts', async (req: Request, res: Response) => {
    try {
      const { text, stylePrompt, baseVoice } = req.body as {
        text?: string;
        stylePrompt?: string;
        baseVoice?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: 'يرجى إدخال النص المطلوب نطقه.' });
        return;
      }

      const ai = getGeminiClient();
      const selectedVoice = baseVoice && ALLOWED_VOICES.has(baseVoice) ? baseVoice : 'Charon';
      const style = (stylePrompt || 'Natural, clear, expressive studio speaker').trim();

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.trim(),
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'لم يُرجع محرك الصوت أي بيانات صوتية.' });
        return;
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      res.setHeader('Content-Type', 'audio/wav');
      res.send(wavBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل توليد المعاينة الصوتية.';
      res.status(500).json({ error: msg });
    }
  });

  // Serve frontend (Vite dev middleware in development, dist/ in production)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sada Voice Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

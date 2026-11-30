import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause } from 'lucide-react';
import { formatDuration } from '../utils/audioProcessing';

interface WaveformCanvasProps {
  src: string;
  peaks: number[];
  durationSec: number;
  accentColor?: string;
  height?: number;
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  src,
  peaks,
  durationSec,
  accentColor = '#3B82F6',
  height = 44,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [resolvedDuration, setResolvedDuration] = useState(durationSec);

  useEffect(() => {
    setResolvedDuration(durationSec);
  }, [durationSec]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setResolvedDuration(audio.duration);
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
    };
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    const h = height;
    canvas.width = width * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, h);

    const barCount = peaks.length || 64;
    const gap = 2;
    const barWidth = Math.max(1.5, (width - gap * (barCount - 1)) / barCount);
    const progress = resolvedDuration > 0 ? currentTime / resolvedDuration : 0;

    for (let i = 0; i < barCount; i++) {
      const amp = peaks[i] ?? 0.15;
      const barH = Math.max(4, amp * (h - 6));
      const x = i * (barWidth + gap);
      const y = (h - barH) / 2;
      const barRatio = i / barCount;

      ctx.fillStyle = barRatio <= progress ? accentColor : '#334155';
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 1.5);
      ctx.fill();
    }
  }, [peaks, currentTime, resolvedDuration, accentColor, height]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio || resolvedDuration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * resolvedDuration;
    setCurrentTime(audio.currentTime);
  };

  return (
    <div className="flex items-center gap-3 w-full" dir="ltr">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل المقطع'}
        className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        style={{ height: `${height}px` }}
        className="flex-1 w-full cursor-pointer"
      />
      <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0 min-w-[78px] text-right">
        {formatDuration(currentTime)} / {formatDuration(resolvedDuration)}
      </span>
    </div>
  );
};

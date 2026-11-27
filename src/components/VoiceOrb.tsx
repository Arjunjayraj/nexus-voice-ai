import { useEffect, useRef } from 'react';
import { Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import type { LanguageMode } from '../../shared/types.ts';
import type { VoiceStatus } from '../hooks/useLiveVoice.ts';

interface VoiceOrbProps {
  status: VoiceStatus;
  isMuted: boolean;
  languageMode: LanguageMode;
  errorMessage: string | null;
  onLanguageChange: (mode: LanguageMode) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
  getFrequencyBands: (count?: number) => Uint8Array;
}

const LANGUAGE_OPTIONS: Array<{ id: LanguageMode; label: string }> = [
  { id: 'auto', label: 'Auto Detect' },
  { id: 'kn', label: 'ಕನ್ನಡ' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'hinglish', label: 'Hinglish' },
];

export function VoiceOrb({
  status,
  isMuted,
  languageMode,
  errorMessage,
  onLanguageChange,
  onConnect,
  onDisconnect,
  onToggleMute,
  getFrequencyBands,
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barsRef = useRef<Array<HTMLDivElement | null>>([]);
  const isSessionActive = status === 'connecting' || status === 'listening' || status === 'speaking' || status === 'thinking';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const renderFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const size = 236;
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const bands = getFrequencyBands(28);
      let avgEnergy = 0;
      for (let i = 0; i < bands.length; i++) {
        avgEnergy += bands[i];
      }
      avgEnergy = avgEnergy / (bands.length * 255);

      // Update 28-band visualizer DOM bars directly for 60fps zero-react-overhead animation
      for (let i = 0; i < 28; i++) {
        const barEl = barsRef.current[i];
        if (!barEl) continue;
        const val = bands[i] / 255;
        const idleRipple = isSessionActive ? 0.14 + 0.08 * Math.sin(phase * 2 + i * 0.45) : 0.08;
        const scaleY = Math.max(0.1, Math.min(1, isMuted && status === 'listening' ? 0.08 : val * 1.35 + idleRipple));
        barEl.style.transform = `scaleY(${scaleY.toFixed(3)})`;
      }

      const cx = size / 2;
      const cy = size / 2;
      phase += status === 'thinking' ? 0.055 : status === 'speaking' ? 0.045 : 0.025;

      // Ambient halo
      const haloRadius = 86 + avgEnergy * 28;
      const halo = ctx.createRadialGradient(cx, cy, 18, cx, cy, haloRadius);
      if (status === 'speaking') {
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
        halo.addColorStop(0.55, 'rgba(37, 99, 235, 0.16)');
        halo.addColorStop(1, 'rgba(6, 11, 24, 0)');
      } else if (status === 'thinking') {
        halo.addColorStop(0, 'rgba(96, 165, 250, 0.32)');
        halo.addColorStop(0.55, 'rgba(59, 130, 246, 0.14)');
        halo.addColorStop(1, 'rgba(6, 11, 24, 0)');
      } else if (status === 'listening') {
        halo.addColorStop(0, 'rgba(37, 99, 235, 0.35)');
        halo.addColorStop(0.55, 'rgba(14, 165, 233, 0.14)');
        halo.addColorStop(1, 'rgba(6, 11, 24, 0)');
      } else {
        halo.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
        halo.addColorStop(0.65, 'rgba(15, 23, 42, 0.08)');
        halo.addColorStop(1, 'rgba(6, 11, 24, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Outer harmonic ring
      const ringCount = 3;
      for (let r = 0; r < ringCount; r++) {
        const baseR = 56 + r * 15 + avgEnergy * (8 + r * 5);
        ctx.beginPath();
        const points = 72;
        for (let p = 0; p <= points; p++) {
          const theta = (p / points) * Math.PI * 2;
          const bandVal = bands[p % bands.length] / 255;
          const wave =
            Math.sin(theta * (3 + r) + phase * (r % 2 === 0 ? 1 : -1.2)) *
              (status === 'idle' ? 1.8 : 3.2 + avgEnergy * 10) +
            bandVal * (status === 'idle' ? 0 : 7);
          const rad = baseR + wave;
          const x = cx + Math.cos(theta) * rad;
          const y = cy + Math.sin(theta) * rad;
          if (p === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle =
          status === 'speaking'
            ? `rgba(56, 189, 248, ${0.42 - r * 0.11})`
            : status === 'thinking'
              ? `rgba(129, 140, 248, ${0.42 - r * 0.11})`
              : `rgba(59, 130, 246, ${0.38 - r * 0.1})`;
        ctx.lineWidth = r === 0 ? 1.75 : 1.1;
        ctx.stroke();
      }

      // Thinking orbital arc
      if (status === 'thinking' || status === 'connecting') {
        ctx.beginPath();
        ctx.arc(cx, cy, 76, phase * 2.2, phase * 2.2 + Math.PI * 0.75);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Central core sphere
      const coreR = 45 + avgEnergy * 7 + (status === 'idle' ? Math.sin(phase) * 1.5 : 0);
      const coreGrad = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, coreR);
      if (status === 'speaking') {
        coreGrad.addColorStop(0, '#7DD3FC');
        coreGrad.addColorStop(0.45, '#0284C7');
        coreGrad.addColorStop(1, '#0B1E47');
      } else if (status === 'listening') {
        coreGrad.addColorStop(0, '#60A5FA');
        coreGrad.addColorStop(0.48, '#2563EB');
        coreGrad.addColorStop(1, '#091538');
      } else if (status === 'thinking') {
        coreGrad.addColorStop(0, '#93C5FD');
        coreGrad.addColorStop(0.5, '#3B82F6');
        coreGrad.addColorStop(1, '#0F1B3D');
      } else {
        coreGrad.addColorStop(0, '#3B82F6');
        coreGrad.addColorStop(0.55, '#1D4ED8');
        coreGrad.addColorStop(1, '#081028');
      }

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Inner specular rim
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [getFrequencyBands, isMuted, isSessionActive, status]);

  const statusText =
    status === 'connecting'
      ? 'Connecting Gemini Live audio...'
      : status === 'listening'
        ? isMuted
          ? 'Microphone muted · Tap to unmute'
          : 'Listening · Speak Kannada, Hindi, or Hinglish'
        : status === 'thinking'
          ? 'Executing verified backend action...'
          : status === 'speaking'
            ? 'Speaking confirmation · Speak anytime to interrupt'
            : status === 'error'
              ? 'Voice connection paused'
              : 'Ready for hands-free store operations';

  return (
    <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0B1224] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-100">
            Voice Operations Console
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Sri Lakshmi Supermart &amp; Kirana · Native Live Audio
          </p>
        </div>

        {/* Interactive Language Segmented Control */}
        <div
          role="group"
          aria-label="Preferred speech language"
          className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#060B18] p-1"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onLanguageChange(opt.id)}
              disabled={isSessionActive}
              title={isSessionActive ? 'End session to switch language mode' : `Switch to ${opt.label}`}
              className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 ${
                languageMode === opt.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200 disabled:opacity-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Central Animated Orb */}
      <div className="my-4 flex flex-col items-center justify-center">
        <button
          type="button"
          onClick={isSessionActive ? onDisconnect : onConnect}
          aria-label={isSessionActive ? 'End voice session' : 'Start voice session'}
          className="group relative flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-400"
        >
          <canvas
            ref={canvasRef}
            className="h-[236px] w-[236px] cursor-pointer transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <span className="pointer-events-none absolute flex items-center justify-center text-white/90">
            {status === 'speaking' ? (
              <Volume2 className="h-7 w-7" />
            ) : isMuted && isSessionActive ? (
              <MicOff className="h-7 w-7 text-amber-300" />
            ) : (
              <Mic className="h-7 w-7" />
            )}
          </span>
        </button>

        {/* 28-band live audio spectrum visualizer */}
        <div
          aria-hidden="true"
          className="mt-1 flex h-8 w-56 items-center justify-center gap-1"
        >
          {Array.from({ length: 28 }).map((_, idx) => (
            <div
              key={idx}
              ref={(el) => {
                barsRef.current[idx] = el;
              }}
              className={`h-full w-1 origin-center rounded-full transition-colors ${
                status === 'speaking'
                  ? 'bg-sky-400/80'
                  : status === 'listening' && !isMuted
                    ? 'bg-blue-500/85'
                    : status === 'thinking'
                      ? 'bg-indigo-400/80'
                      : 'bg-slate-700/60'
              }`}
              style={{ transform: 'scaleY(0.1)' }}
            />
          ))}
        </div>

        <p className="mt-3 text-center text-sm font-medium text-slate-200">
          {statusText}
        </p>

        {errorMessage && (
          <p className="mt-2 max-w-md rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-200">
            {errorMessage}
          </p>
        )}
      </div>

      {/* Primary Voice Controls */}
      <div className="flex flex-wrap items-center justify-center gap-3 border-t border-white/[0.06] pt-4">
        {!isSessionActive ? (
          <button
            type="button"
            onClick={onConnect}
            className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <Mic className="h-4 w-4" />
            Start Live Voice
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              className={`inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 ${
                isMuted
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'border-white/[0.12] bg-[#101932] text-slate-200 hover:bg-white/[0.08]'
              }`}
            >
              {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {isMuted ? 'Unmute Mic' : 'Mute Mic'}
            </button>

            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-sm font-medium text-rose-200 transition-colors hover:bg-rose-500/25 focus-visible:outline-2 focus-visible:outline-rose-400"
            >
              <PhoneOff className="h-4 w-4" />
              End Session
            </button>
          </>
        )}
      </div>
    </div>
  );
}

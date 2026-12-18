import { useEffect, useRef } from 'react';
import { Hand, Languages, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { getLanguageOption, INDIAN_LANGUAGE_MODES } from '../../shared/languages.ts';
import type { LanguageMode } from '../../shared/types.ts';
import type { LiveCaption, VoiceStatus } from '../hooks/useLiveVoice.ts';

interface VoiceOrbProps {
  shopName: string;
  businessType: string;
  status: VoiceStatus;
  isMuted: boolean;
  languageMode: LanguageMode;
  errorMessage: string | null;
  liveCaption: LiveCaption | null;
  onLanguageChange: (mode: LanguageMode) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onInterrupt: () => void;
  onToggleMute: () => void;
  getFrequencyBands: (count?: number) => Uint8Array;
}

export function VoiceOrb({
  shopName,
  businessType,
  status,
  isMuted,
  languageMode,
  errorMessage,
  liveCaption,
  onLanguageChange,
  onConnect,
  onDisconnect,
  onInterrupt,
  onToggleMute,
  getFrequencyBands,
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barsRef = useRef<Array<HTMLDivElement | null>>([]);
  const isSessionActive =
    status === 'connecting' || status === 'listening' || status === 'speaking' || status === 'thinking';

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

      for (let i = 0; i < 28; i++) {
        const barEl = barsRef.current[i];
        if (!barEl) continue;
        const val = bands[i] / 255;
        const idleRipple = isSessionActive ? 0.14 + 0.08 * Math.sin(phase * 2 + i * 0.45) : 0.08;
        const scaleY = Math.max(
          0.1,
          Math.min(1, isMuted && status === 'listening' ? 0.08 : val * 1.35 + idleRipple),
        );
        barEl.style.transform = `scaleY(${scaleY.toFixed(3)})`;
      }

      const cx = size / 2;
      const cy = size / 2;
      phase += status === 'thinking' ? 0.055 : status === 'speaking' ? 0.045 : 0.025;

      // Forest Green + Warm Terracotta ambient halo
      const haloRadius = 86 + avgEnergy * 28;
      const halo = ctx.createRadialGradient(cx, cy, 18, cx, cy, haloRadius);
      if (status === 'speaking') {
        halo.addColorStop(0, 'rgba(217, 107, 67, 0.30)');
        halo.addColorStop(0.55, 'rgba(217, 107, 67, 0.12)');
        halo.addColorStop(1, 'rgba(250, 248, 245, 0)');
      } else if (status === 'listening' || status === 'thinking') {
        halo.addColorStop(0, 'rgba(45, 74, 62, 0.26)');
        halo.addColorStop(0.55, 'rgba(217, 107, 67, 0.10)');
        halo.addColorStop(1, 'rgba(250, 248, 245, 0)');
      } else {
        halo.addColorStop(0, 'rgba(45, 74, 62, 0.15)');
        halo.addColorStop(0.65, 'rgba(241, 236, 225, 0.25)');
        halo.addColorStop(1, 'rgba(250, 248, 245, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Organic Forest Green & Terracotta wave ribbons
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
              (status === 'idle' ? 1.8 : 3.2 + avgEnergy * 11) +
            bandVal * (status === 'idle' ? 0 : 7.5);
          const rad = baseR + wave;
          const x = cx + Math.cos(theta) * rad;
          const y = cy + Math.sin(theta) * rad;
          if (p === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle =
          status === 'speaking'
            ? `rgba(217, 107, 67, ${0.42 - r * 0.1})`
            : `rgba(45, 74, 62, ${0.38 - r * 0.1})`;
        ctx.lineWidth = r === 0 ? 1.85 : 1.1;
        ctx.stroke();
      }

      if (status === 'thinking' || status === 'connecting') {
        ctx.beginPath();
        ctx.arc(cx, cy, 76, phase * 2.2, phase * 2.2 + Math.PI * 0.75);
        ctx.strokeStyle = 'rgba(217, 107, 67, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      const coreR = 45 + avgEnergy * 8 + (status === 'idle' ? Math.sin(phase) * 1.5 : 0);
      const coreGrad = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, coreR);
      if (status === 'speaking') {
        coreGrad.addColorStop(0, '#EE9C7D');
        coreGrad.addColorStop(0.5, '#D96B43');
        coreGrad.addColorStop(1, '#9E4322');
      } else if (status === 'listening') {
        coreGrad.addColorStop(0, '#537E6B');
        coreGrad.addColorStop(0.5, '#2D4A3E');
        coreGrad.addColorStop(1, '#1B2E26');
      } else {
        coreGrad.addColorStop(0, '#4A7261');
        coreGrad.addColorStop(0.55, '#2D4A3E');
        coreGrad.addColorStop(1, '#20362D');
      }

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(250, 248, 245, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [getFrequencyBands, isMuted, isSessionActive, status]);

  const handleOrbClick = () => {
    if (status === 'speaking') {
      onInterrupt();
    } else if (isSessionActive) {
      onDisconnect();
    } else {
      onConnect();
    }
  };

  const activeLanguage = getLanguageOption(languageMode);

  const statusText =
    status === 'connecting'
      ? 'Waking nexus Voice Agent...'
      : status === 'listening'
        ? isMuted
          ? 'Microphone muted · Tap to unmute'
          : languageMode === 'auto'
            ? 'Listening · Speak naturally in any Indian language'
            : `Listening · ${activeLanguage.englishName} (${activeLanguage.nativeName})`
        : status === 'thinking'
          ? 'Executing verified store operation...'
          : status === 'speaking'
            ? 'Speaking · Speak or tap orb to interrupt'
            : status === 'error'
              ? 'Voice connection paused'
              : 'Tap the orb or press Space to speak';

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#E4DDD0] bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[#241D1A]">
            Voice Operations Console
          </h2>
          <p className="mt-0.5 text-xs text-[#665B52]">
            {shopName} · {businessType}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#E4DDD0] bg-[#F1ECE1] p-1">
          <button
            type="button"
            onClick={() => onLanguageChange('auto')}
            disabled={isSessionActive}
            title={
              isSessionActive
                ? 'End session to switch language mode'
                : 'Auto-detect any Indian language'
            }
            className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2D4A3E] ${
              languageMode === 'auto'
                ? 'bg-white text-[#241D1A] shadow-xs'
                : 'text-[#665B52] hover:text-[#241D1A] disabled:opacity-50'
            }`}
          >
            Auto Detect
          </button>

          <div className="relative flex items-center">
            <Languages className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-[#2D4A3E]" />
            <select
              aria-label="Preferred speech language"
              value={languageMode}
              disabled={isSessionActive}
              onChange={(e) => onLanguageChange(e.target.value as LanguageMode)}
              title={
                isSessionActive
                  ? 'End session to switch language mode'
                  : 'Select an Indian speech language'
              }
              className={`min-h-[30px] max-w-[190px] cursor-pointer rounded-md border-0 py-1 pl-7 pr-2 text-xs font-medium transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-[#2D4A3E] disabled:cursor-not-allowed disabled:opacity-50 ${
                languageMode !== 'auto'
                  ? 'bg-white text-[#241D1A] shadow-xs'
                  : 'bg-transparent text-[#4C423B] hover:text-[#241D1A]'
              }`}
            >
              {INDIAN_LANGUAGE_MODES.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.id === 'auto' ? 'All 12+ Languages' : opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Central Animated Voice Orb */}
      <div className="my-3 flex flex-col items-center justify-center">
        <button
          type="button"
          onClick={handleOrbClick}
          aria-label={
            status === 'speaking'
              ? 'Interrupt assistant speech'
              : isSessionActive
                ? 'End voice session'
                : 'Start voice session'
          }
          className="group relative flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2D4A3E]"
        >
          <canvas
            ref={canvasRef}
            className="h-[236px] w-[236px] cursor-pointer transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <span className="pointer-events-none absolute flex items-center justify-center text-[#FAF8F5]">
            {status === 'speaking' ? (
              <Volume2 className="h-7 w-7" />
            ) : isMuted && isSessionActive ? (
              <MicOff className="h-7 w-7 opacity-80" />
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
                isSessionActive && !isMuted
                  ? status === 'speaking'
                    ? 'bg-[#D96B43]'
                    : 'bg-[#2D4A3E]'
                  : 'bg-[#D5CBB9]'
              }`}
              style={{ transform: 'scaleY(0.1)' }}
            />
          ))}
        </div>

        <p className="mt-3 text-center text-sm font-medium text-[#4C423B]">
          {statusText}
        </p>

        {liveCaption && (
          <div className="mt-2.5 w-full max-w-md rounded-lg border border-[#E4DDD0] bg-[#FAF8F5] px-3.5 py-2 text-center">
            <span className="text-[11px] font-semibold text-[#2D4A3E]">
              {liveCaption.role === 'user' ? 'You: ' : 'nexus: '}
            </span>
            <span className="text-xs text-[#4C423B] line-clamp-2">{liveCaption.text}</span>
          </div>
        )}

        {errorMessage && (
          <p className="mt-2 max-w-md rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2 text-center text-xs text-[#A74A29]">
            {errorMessage}
          </p>
        )}
      </div>

      {/* Primary Voice Controls */}
      <div className="flex flex-wrap items-center justify-center gap-3 border-t border-[#E4DDD0] pt-4">
        {!isSessionActive ? (
          <button
            type="button"
            onClick={onConnect}
            className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#D96B43] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C25A34] focus-visible:outline-2 focus-visible:outline-[#D96B43]"
          >
            <Mic className="h-4 w-4" />
            Start Live Voice
          </button>
        ) : (
          <>
            {status === 'speaking' && (
              <button
                type="button"
                onClick={onInterrupt}
                className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-4 py-2.5 text-sm font-medium text-[#A74A29] transition-colors hover:bg-[#FBE7DD] focus-visible:outline-2 focus-visible:outline-[#D96B43]"
              >
                <Hand className="h-4 w-4" />
                Interrupt
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              className={`inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2D4A3E] ${
                isMuted
                  ? 'border-[#F1C7B6] bg-[#FDF2ED] text-[#A74A29] hover:bg-[#FBE7DD]'
                  : 'border-[#D5CBB9] bg-white text-[#4C423B] hover:bg-[#F1ECE1]'
              }`}
            >
              {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {isMuted ? 'Unmute Mic' : 'Mute Mic'}
            </button>

            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#D5CBB9] bg-[#F1ECE1] px-4 py-2.5 text-sm font-medium text-[#241D1A] transition-colors hover:bg-[#E4DDD0] focus-visible:outline-2 focus-visible:outline-[#2D4A3E]"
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

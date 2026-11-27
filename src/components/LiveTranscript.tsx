import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, CornerDownLeft, Loader2, ShieldCheck } from 'lucide-react';
import type { LanguageMode } from '../../shared/types.ts';
import type { TranscriptEntry, VoiceStatus } from '../hooks/useLiveVoice.ts';
import { formatTime } from '../utils/formatters.ts';

interface LiveTranscriptProps {
  transcript: TranscriptEntry[];
  status: VoiceStatus;
  languageMode: LanguageMode;
  onSendCommand: (text: string) => void;
}

const SAMPLE_PROMPTS: Record<LanguageMode, Array<{ label: string; command: string }>> = {
  auto: [
    {
      label: 'Kannada Credit Sale',
      command: 'ರಮೇಶ್ ಶರ್ಮಾಗೆ 2 ಕೆಜಿ ತೊಗರಿ ಬೇಳೆ ಉದ್ರಿ ಸೇಲ್ಸ್ ಹಾಕು',
    },
    {
      label: 'Hinglish Stock Restock',
      command: 'Fortune oil ka 20 litre stock add karo',
    },
    {
      label: 'Hindi Daily Report',
      command: 'आज की कुल बिक्री और कम स्टॉक वाले सामान बताओ',
    },
  ],
  kn: [
    {
      label: 'ತೊಗರಿ ಬೇಳೆ ಸೇಲ್ಸ್',
      command: 'ರಮೇಶ್ ಶರ್ಮಾಗೆ 2 ಕೆಜಿ ತೊಗರಿ ಬೇಳೆ ಉದ್ರಿ ಸೇಲ್ಸ್ ಹಾಕು',
    },
    {
      label: 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ಚೆಕ್',
      command: 'ಯಾವ ಸಾಮಾನು ಸ್ಟಾಕ್ ಕಡಿಮೆ ಇದೆ ತಿಳಿಸು',
    },
    {
      label: 'ಕವಿತಾ ಖಾತಾ ಪಾವತಿ',
      command: 'ಕವಿತಾ ಗೌಡರಿಂದ 500 ರೂಪಾಯಿ ಯುಪಿಐ ಪೇಮೆಂಟ್ ಜಮಾ ಮಾಡು',
    },
  ],
  hi: [
    {
      label: 'नमक और चावल बिक्री',
      command: '2 पैकेट टाटा नमक और 1 बैग सोना मसूरी चावल कैश में बेचे',
    },
    {
      label: 'आज की रिपोर्ट',
      command: 'आज की कुल बिक्री, मुनाफा और उधार खाता बताओ',
    },
    {
      label: 'उधार जमा करें',
      command: 'अब्दुल रहमान के खाते में 1000 रुपये कैश जमा करो',
    },
  ],
  hinglish: [
    {
      label: 'Restock Fortune Oil',
      command: 'Fortune oil ka 20 litre stock add karo',
    },
    {
      label: 'Credit Sale (UPI/Khata)',
      command: 'Ramesh Sharma ko 2 packet Tata Salt udhaar pe do',
    },
    {
      label: 'Check Low Stock',
      command: 'Kaunse items low stock mein hain aur kitna bacha hai?',
    },
  ],
};

export function LiveTranscript({
  transcript,
  status,
  languageMode,
  onSendCommand,
}: LiveTranscriptProps) {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || status === 'thinking') return;
    onSendCommand(input.trim());
    setInput('');
  };

  const prompts = SAMPLE_PROMPTS[languageMode] ?? SAMPLE_PROMPTS.auto;

  return (
    <div className="flex h-full min-h-[430px] flex-col rounded-xl border border-white/[0.08] bg-[#0B1224]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Live Transcript &amp; Verified Actions
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Speech stream · Backend-verified function calls
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-sky-300">
          <ShieldCheck className="h-4 w-4" />
          <span>Backend Confirmed</span>
        </div>
      </div>

      {/* Scrollable conversation feed */}
      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 max-h-[340px]">
        {transcript.map((entry) => (
          <div
            key={entry.id}
            className={`flex flex-col ${
              entry.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-400">
              <span>
                {entry.role === 'user'
                  ? 'Shopkeeper'
                  : entry.role === 'assistant'
                    ? 'nexus Voice AI'
                    : 'System'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatTime(entry.timestamp)}</span>
            </div>

            <div
              className={`max-w-[92%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                entry.role === 'user'
                  ? 'bg-blue-600/20 text-slate-100 border border-blue-500/30'
                  : entry.role === 'system'
                    ? 'bg-rose-500/10 text-rose-200 border border-rose-500/30'
                    : 'bg-[#101932] text-slate-200 border border-white/[0.06]'
              }`}
            >
              <p className="whitespace-pre-wrap">{entry.text}</p>

              {/* Verified backend tool execution blocks */}
              {entry.toolEvents && entry.toolEvents.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-white/[0.08] pt-2.5">
                  {entry.toolEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                        ev.confirmed
                          ? 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/25'
                          : 'bg-rose-500/10 text-rose-200 border border-rose-500/25'
                      }`}
                    >
                      {ev.confirmed ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                          <span className="font-semibold">{ev.toolName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ev.confirmed ? 'CONFIRMED' : 'REJECTED'}</span>
                        </div>
                        <p className="mt-0.5 text-slate-200">{ev.summary}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {status === 'thinking' && (
          <div className="flex items-center gap-2 text-xs text-sky-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Executing backend operation...</span>
          </div>
        )}
      </div>

      {/* Quick sample prompts & command input */}
      <div className="border-t border-white/[0.06] px-5 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 mr-1">Try command:</span>
          {prompts.map((sample) => (
            <button
              key={sample.label}
              type="button"
              disabled={status === 'thinking'}
              onClick={() => onSendCommand(sample.command)}
              className="whitespace-nowrap shrink-0 rounded-md border border-white/[0.08] bg-[#101932] px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-blue-500/40 hover:text-white disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type or speak in Kannada, Hindi, or Hinglish..."
            className="min-h-[40px] flex-1 rounded-lg border border-white/[0.1] bg-[#060B18] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || status === 'thinking'}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-40"
          >
            <span>Send</span>
            <CornerDownLeft className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

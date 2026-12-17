import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, CornerDownLeft, Loader2, ShieldCheck } from 'lucide-react';
import type { BusinessType, LanguageMode } from '../../shared/types.ts';
import type { TranscriptEntry, VoiceStatus } from '../hooks/useLiveVoice.ts';
import { formatTime } from '../utils/formatters.ts';

interface LiveTranscriptProps {
  transcript: TranscriptEntry[];
  status: VoiceStatus;
  languageMode: LanguageMode;
  businessType?: BusinessType;
  onSendCommand: (text: string) => void;
}

const HOTEL_SAMPLE_PROMPTS: Record<LanguageMode, Array<{ label: string; command: string }>> = {
  auto: [
    {
      label: 'Kannada Dosa Credit',
      command: 'ರಮೇಶ್ ಶರ್ಮಾಗೆ 2 ಪ್ಲೇಟ್ ಮಸಾಲೆ ದೋಸೆ ಉದ್ರಿ ಸೇಲ್ಸ್ ಹಾಕು',
    },
    {
      label: 'Hinglish Coffee Restock',
      command: 'Coorg coffee powder ka 10 pack stock add karo',
    },
    {
      label: 'Hindi Daily Report',
      command: 'आज की कुल बिक्री और कम स्टॉक वाले सामान बताओ',
    },
  ],
  kn: [
    {
      label: 'ಮಸಾಲೆ ದೋಸೆ ಸೇಲ್ಸ್',
      command: 'ರಮೇಶ್ ಶರ್ಮಾಗೆ 2 ಪ್ಲೇಟ್ ಮಸಾಲೆ ದೋಸೆ ಉದ್ರಿ ಸೇಲ್ಸ್ ಹಾಕು',
    },
    {
      label: 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ಚೆಕ್',
      command: 'ಅಡುಗೆ ಎಣ್ಣೆ ಮತ್ತು ಕಾಫಿ ಪುಡಿ ಸ್ಟಾಕ್ ಎಷ್ಟಿದೆ ತಿಳಿಸು',
    },
    {
      label: 'ಕವಿತಾ ಖಾತಾ ಪಾವತಿ',
      command: 'ಕವಿತಾ ಗೌಡರಿಂದ 500 ರೂಪಾಯಿ ಯುಪಿಐ ಪೇಮೆಂಟ್ ಜಮಾ ಮಾಡು',
    },
  ],
  hi: [
    {
      label: 'इडली और कॉफी बिल',
      command: '4 प्लेट इडली वड़ा और 6 कप फिल्टर कॉफी कैश में बेचे',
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
      label: 'Credit Sale (Khata)',
      command: 'Ramesh Sharma ko 3 plate Masala Dosa udhaar pe do',
    },
    {
      label: 'Check Low Stock',
      command: 'Kitchen mein kaunse items low stock hain?',
    },
  ],
};

const KIRANA_SAMPLE_PROMPTS: Record<LanguageMode, Array<{ label: string; command: string }>> = {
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
  businessType = 'Hotel & Restaurant',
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

  const isHotel = businessType === 'Hotel & Restaurant' || businessType === 'Bakery & Cafe';
  const promptSet = isHotel ? HOTEL_SAMPLE_PROMPTS : KIRANA_SAMPLE_PROMPTS;
  const prompts = promptSet[languageMode] ?? promptSet.auto;

  return (
    <div className="flex h-full min-h-[430px] flex-col rounded-xl border border-[#E4DDD0] bg-white">
      <div className="flex items-center justify-between border-b border-[#E4DDD0] px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-[#241D1A]">
            Live Transcript &amp; Verified Actions
          </h2>
          <p className="mt-0.5 text-xs text-[#665B52]">
            Speech stream · Backend-verified function calls
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#2D4A3E]">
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
            <div className="mb-1 flex items-center gap-2 text-[11px] text-[#665B52]">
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
                  ? 'bg-[#EDF3F0] text-[#241D1A] border border-[#C5D5CD]'
                  : entry.role === 'system'
                    ? 'bg-[#FDF2ED] text-[#A74A29] border border-[#F1C7B6]'
                    : 'bg-[#FAF8F5] text-[#241D1A] border border-[#E4DDD0]'
              }`}
            >
              {entry.text && <p className="whitespace-pre-wrap">{entry.text}</p>}

              {/* Verified backend tool execution blocks */}
              {entry.toolEvents && entry.toolEvents.length > 0 && (
                <div
                  className={`space-y-2 ${
                    entry.text ? 'mt-3 border-t border-[#E4DDD0] pt-2.5' : ''
                  }`}
                >
                  {entry.toolEvents.map((ev, idx) => (
                    <div
                      key={`${entry.id}-${ev.id}-${idx}`}
                      className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                        ev.confirmed
                          ? 'bg-[#EDF3F0] text-[#241D1A] border border-[#C5D5CD]'
                          : 'bg-[#FDF2ED] text-[#A74A29] border border-[#F1C7B6]'
                      }`}
                    >
                      {ev.confirmed ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2D4A3E]" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D96B43]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                          <span className="font-semibold">{ev.toolName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ev.confirmed ? 'CONFIRMED' : 'REJECTED'}</span>
                        </div>
                        <p className="mt-0.5 text-[#4C423B]">{ev.summary}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {status === 'thinking' && (
          <div className="flex items-center gap-2 text-xs font-medium text-[#2D4A3E]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Executing backend operation...</span>
          </div>
        )}
      </div>

      {/* Quick sample prompts & command input */}
      <div className="border-t border-[#E4DDD0] px-5 py-3.5 space-y-3 bg-[#F1ECE1]/65 rounded-b-xl">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#665B52] mr-1">Try command:</span>
          {prompts.map((sample) => (
            <button
              key={sample.label}
              type="button"
              disabled={status === 'thinking'}
              onClick={() => onSendCommand(sample.command)}
              className="whitespace-nowrap shrink-0 rounded-md border border-[#D5CBB9] bg-white px-2.5 py-1 text-xs text-[#4C423B] transition-colors hover:border-[#2D4A3E] hover:text-[#2D4A3E] disabled:opacity-50"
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
            className="min-h-[40px] flex-1 rounded-lg border border-[#D5CBB9] bg-white px-3.5 py-2 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || status === 'thinking'}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#C25A34] disabled:opacity-40"
          >
            <span>Send</span>
            <CornerDownLeft className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

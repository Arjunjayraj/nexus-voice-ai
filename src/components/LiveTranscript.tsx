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
  ta: [
    {
      label: 'மசாலா தோசை பில்',
      command: 'ரமேஷ் சர்மாவுக்கு 2 பிளேட் மசாலா தோசை கடன் கணக்கில் சேர்க்கவும்',
    },
    {
      label: 'இன்றைய விற்பனை',
      command: 'இன்றைய மொத்த விற்பனை மற்றும் குறைந்த ஸ்டாக் விவரம் சொல்லுங்கள்',
    },
    {
      label: 'காபி பவுடர் ஸ்டாக்',
      command: 'கூர்க் காபி பவுடர் 10 பாக்கெட் ஸ்டாக் சேர்க்கவும்',
    },
  ],
  te: [
    {
      label: 'మసాలా దోస బిల్',
      command: 'రమేష్ శర్మకు 2 ప్లేట్ల మసాలా దోస అప్పు ఖాతాలో వేయండి',
    },
    {
      label: 'ఈరోజు అమ్మకాలు',
      command: 'ఈరోజు మొత్తం అమ్మకాలు మరియు తక్కువ స్టాక్ వివరాలు చెప్పండి',
    },
    {
      label: 'ఖాతా చెల్లింపు',
      command: 'కవిత గౌడ్ ఖాతాలో 500 రూపాయలు యూపీఐ ద్వారా జమ చేయండి',
    },
  ],
  ml: [
    {
      label: 'മസാല ദോശ ബിൽ',
      command: 'രമേശ് ശർമ്മയ്ക്ക് 2 പ്ലേറ്റ് മസാല ദോശ കടം കണക്കിൽ ചേർക്കുക',
    },
    {
      label: 'ഇന്നത്തെ വിൽപ്പന',
      command: 'ഇന്നത്തെ ആകെ വിൽപ്പനയും കുറഞ്ഞ സ്റ്റോക്കുള്ള സാധനങ്ങളും പറയൂ',
    },
    {
      label: 'കാപ്പിപ്പൊടി സ്റ്റോക്ക്',
      command: 'ഫിൽട്ടർ കാപ്പിപ്പൊടി 10 പായ്ക്കറ്റ് സ്റ്റോക്കിലേക്ക് ചേർക്കുക',
    },
  ],
  mr: [
    {
      label: 'मसाला डोसा बिल',
      command: 'रमेश शर्मा यांच्या खात्यावर 2 प्लेट मसाला डोसा उधार नोंदवा',
    },
    {
      label: 'आजचा अहवाल',
      command: 'आजची एकूण विक्री, नफा आणि कमी स्टॉक असलेले सामान सांगा',
    },
    {
      label: 'उधारी जमा',
      command: 'कविता गौडा यांच्या खात्यात 500 रुपये यूपीआय जमा करा',
    },
  ],
  gu: [
    {
      label: 'મસાલા ઢોસા બિલ',
      command: 'રમેશ શર્માના ખાતામાં 2 પ્લેટ મસાલા ઢોસા ઉધાર લખો',
    },
    {
      label: 'આજનો હિસાબ',
      command: 'આજનું કુલ વેચાણ અને ઓછા સ્ટોક વાળી વસ્તુઓ બતાવો',
    },
    {
      label: 'ઉધાર જમા',
      command: 'કવિતા ગૌડાના ખાતામાં 500 રૂપિયા યુપીઆઈ જમા કરો',
    },
  ],
  bn: [
    {
      label: 'মশলা ধোসা বিল',
      command: 'রমেশ শর্মার খাতায় 2 প্লেট মশলা ধোসা বাকি হিসেবে লিখুন',
    },
    {
      label: 'আজকের বিক্রি',
      command: 'আজকের মোট বিক্রি, লাভ এবং কম স্টক থাকা জিনিসগুলো বলো',
    },
    {
      label: 'বাকি টাকা জমা',
      command: 'কবিতা গৌড়ার খাতায় 500 টাকা ইউপিআই পেমেন্ট জমা করো',
    },
  ],
  pa: [
    {
      label: 'ਮਸਾਲਾ ਡੋਸਾ ਬਿੱਲ',
      command: 'ਰਮੇਸ਼ ਸ਼ਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚ 2 ਪਲੇਟ ਮਸਾਲਾ ਡੋਸਾ ਉਧਾਰ ਪਾਓ',
    },
    {
      label: 'ਅੱਜ ਦੀ ਰਿਪੋਰਟ',
      command: 'ਅੱਜ ਦੀ ਕੁੱਲ ਵਿਕਰੀ ਅਤੇ ਘੱਟ ਸਟਾਕ ਵਾਲਾ ਸਮਾਨ ਦੱਸੋ',
    },
    {
      label: 'ਉਧਾਰ ਜਮ੍ਹਾ',
      command: 'ਕਵਿਤਾ ਗੌੜਾ ਦੇ ਖਾਤੇ ਵਿੱਚ 500 ਰੁਪਏ ਯੂਪੀਆਈ ਜਮ੍ਹਾ ਕਰੋ',
    },
  ],
  or: [
    {
      label: 'ମସାଲା ଦୋସା ବିଲ୍',
      command: 'ରମେଶ ଶର୍ମାଙ୍କ ଖାତାରେ 2 ପ୍ଲେଟ୍ ମସାଲା ଦୋସା ବାକି ଲେଖନ୍ତୁ',
    },
    {
      label: 'ଆଜିର ବିକ୍ରି',
      command: 'ଆଜିର ମୋଟ ବିକ୍ରି ଏବଂ କମ୍ ଷ୍ଟକ୍ ଥିବା ଜିନିଷ କୁହନ୍ତୁ',
    },
    {
      label: 'ବାକି ଜମା',
      command: 'କବିତା ଗୌଡ଼ାଙ୍କ ଖାତାରେ 500 ଟଙ୍କା ୟୁପିଆଇ ଜମା କରନ୍ତୁ',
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
  'en-in': [
    {
      label: 'Masala Dosa Credit',
      command: 'Record 2 plates Masala Dosa on credit for Ramesh Sharma',
    },
    {
      label: 'Daily Sales Summary',
      command: 'Give me today’s total sales, profit, and low stock items',
    },
    {
      label: 'UPI Khata Payment',
      command: 'Record ₹500 UPI credit payment from Kavita Gowda',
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
  ta: [
    {
      label: 'துவரம் பருப்பு கடன்',
      command: 'ரமேஷ் சர்மாவுக்கு 2 கிலோ துவரம் பருப்பு கடன் கணக்கில் சேர்க்கவும்',
    },
    {
      label: 'குறைந்த ஸ்டாக்',
      command: 'கடையில் எந்தப் பொருட்கள் ஸ்டாக் குறைவாக உள்ளன?',
    },
    {
      label: 'கடன் வசூல்',
      command: 'கவிதா கவுடா கணக்கில் 500 ரூபாய் யூபிஐ வரவு வைக்கவும்',
    },
  ],
  te: [
    {
      label: 'కందిపప్పు అప్పు',
      command: 'రమేష్ శర్మకు 2 కేజీల కందిపప్పు అప్పు ఖాతాలో రాయండి',
    },
    {
      label: 'తక్కువ స్టాక్ చెక్',
      command: 'షాపులో ఏ సరుకులు తక్కువ స్టాక్‌లో ఉన్నాయో చెప్పండి',
    },
    {
      label: 'ఖాతా చెల్లింపు',
      command: 'కవిత గౌడ్ ఖాతాలో 500 రూపాయలు యూపీఐ ద్వారా జమ చేయండి',
    },
  ],
  ml: [
    {
      label: 'പരിപ്പ് കടം വിൽപ്പന',
      command: 'രമേശ് ശർമ്മയ്ക്ക് 2 കിലോ തുവരപ്പരിപ്പ് കടം കണക്കിൽ ചേർക്കുക',
    },
    {
      label: 'കുറഞ്ഞ സ്റ്റോക്ക്',
      command: 'കടയിൽ ഏതൊക്കെ സാധനങ്ങളാണ് സ്റ്റോക്ക് കുറവുള്ളത്?',
    },
    {
      label: 'കടം തിരിച്ചടവ്',
      command: 'കവിത ഗൗഡയുടെ അക്കൗണ്ടിൽ 500 രൂപ യുപിഐ വഴി വരവ് വയ്ക്കുക',
    },
  ],
  mr: [
    {
      label: 'तूर डाळ उधार',
      command: 'रमेश शर्मा यांच्या खात्यावर 2 किलो तूर डाळ उधार नोंदवा',
    },
    {
      label: 'कमी स्टॉक तपासा',
      command: 'दुकानात कोणते सामान कमी स्टॉकमध्ये आहे ते सांगा',
    },
    {
      label: 'उधारी जमा',
      command: 'कविता गौडा यांच्या खात्यात 500 रुपये यूपीआय जमा करा',
    },
  ],
  gu: [
    {
      label: 'તુવેર દાળ ઉધાર',
      command: 'રમેશ શર્માના ખાતામાં 2 કિલો તુવેર દાળ ઉધાર લખો',
    },
    {
      label: 'ઓછો સ્ટોક ચેક',
      command: 'દુકાનમાં કઈ વસ્તુઓનો સ્ટોક ઓછો છે તે જણાવો',
    },
    {
      label: 'ઉધાર જમા',
      command: 'કવિતા ગૌડાના ખાતામાં 500 રૂપિયા યુપીઆઈ જમા કરો',
    },
  ],
  bn: [
    {
      label: 'তুর ডাল বাকি',
      command: 'রমেশ শর্মার খাতায় 2 কেজি তুর ডাল বাকি হিসেবে লিখুন',
    },
    {
      label: 'কম স্টক চেক',
      command: 'দোকানে কোন কোন জিনিসের স্টক কম আছে বলো',
    },
    {
      label: 'বাকি টাকা জমা',
      command: 'কবিতা গৌড়ার খাতায় 500 টাকা ইউপিআই পেমেন্ট জমা করো',
    },
  ],
  pa: [
    {
      label: 'ਤੂਰ ਦਾਲ ਉਧਾਰ',
      command: 'ਰਮੇਸ਼ ਸ਼ਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚ 2 ਕਿਲੋ ਤੂਰ ਦਾਲ ਉਧਾਰ ਪਾਓ',
    },
    {
      label: 'ਘੱਟ ਸਟਾਕ ਚੈੱਕ',
      command: 'ਦੁਕਾਨ ਵਿੱਚ ਕਿਹੜਾ ਸਮਾਨ ਘੱਟ ਸਟਾਕ ਵਿੱਚ ਹੈ ਦੱਸੋ',
    },
    {
      label: 'ਉਧਾਰ ਜਮ੍ਹਾ',
      command: 'ਕਵਿਤਾ ਗੌੜਾ ਦੇ ਖਾਤੇ ਵਿੱਚ 500 ਰੁਪਏ ਯੂਪੀਆਈ ਜਮ੍ਹਾ ਕਰੋ',
    },
  ],
  or: [
    {
      label: 'ହରଡ଼ ଡାଲି ବାକି',
      command: 'ରମେଶ ଶର୍ମାଙ୍କ ଖାତାରେ 2 କେଜି ହରଡ଼ ଡାଲି ବାକି ଲେଖନ୍ତୁ',
    },
    {
      label: 'କମ୍ ଷ୍ଟକ୍ ଦେଖନ୍ତୁ',
      command: 'ଦୋକାନରେ କେଉଁ ଜିନିଷର ଷ୍ଟକ୍ କମ୍ ଅଛି କୁହନ୍ତୁ',
    },
    {
      label: 'ବାକି ଜମା',
      command: 'କବିତା ଗୌଡ଼ାଙ୍କ ଖାତାରେ 500 ଟଙ୍କା ୟୁପିଆଇ ଜମା କରନ୍ତୁ',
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
  'en-in': [
    {
      label: 'Restock Cooking Oil',
      command: 'Add 20 litres Fortune oil to inventory stock',
    },
    {
      label: 'Credit Sale (Khata)',
      command: 'Record 2 packets Tata Salt on credit for Ramesh Sharma',
    },
    {
      label: 'Check Low Stock',
      command: 'Which items are currently low on stock?',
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
            placeholder="Type or speak in Hindi, Kannada, Tamil, Telugu, Marathi, Bengali, or English..."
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

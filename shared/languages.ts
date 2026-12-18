import type { LanguageMode } from './types.ts';

export interface LanguageOption {
  id: LanguageMode;
  label: string;
  shortLabel: string;
  englishName: string;
  nativeName: string;
}

export const INDIAN_LANGUAGE_MODES: LanguageOption[] = [
  {
    id: 'auto',
    label: 'Multilingual Auto-Detect (All Indian Languages)',
    shortLabel: 'Auto Detect',
    englishName: 'Auto-Detect',
    nativeName: 'Auto Detect',
  },
  {
    id: 'hi',
    label: 'Hindi (हिन्दी)',
    shortLabel: 'हिन्दी · Hindi',
    englishName: 'Hindi',
    nativeName: 'हिन्दी',
  },
  {
    id: 'kn',
    label: 'Kannada (ಕನ್ನಡ)',
    shortLabel: 'ಕನ್ನಡ · Kannada',
    englishName: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
  },
  {
    id: 'ta',
    label: 'Tamil (தமிழ்)',
    shortLabel: 'தமிழ் · Tamil',
    englishName: 'Tamil',
    nativeName: 'தமிழ்',
  },
  {
    id: 'te',
    label: 'Telugu (తెలుగు)',
    shortLabel: 'తెలుగు · Telugu',
    englishName: 'Telugu',
    nativeName: 'తెలుగు',
  },
  {
    id: 'ml',
    label: 'Malayalam (മലയാളം)',
    shortLabel: 'മലയാളം · Malayalam',
    englishName: 'Malayalam',
    nativeName: 'മലയാളം',
  },
  {
    id: 'mr',
    label: 'Marathi (मराठी)',
    shortLabel: 'मराठी · Marathi',
    englishName: 'Marathi',
    nativeName: 'मराठी',
  },
  {
    id: 'gu',
    label: 'Gujarati (ગુજરાતી)',
    shortLabel: 'ગુજરાતી · Gujarati',
    englishName: 'Gujarati',
    nativeName: 'ગુજરાતી',
  },
  {
    id: 'bn',
    label: 'Bengali (বাংলা)',
    shortLabel: 'বাংলা · Bengali',
    englishName: 'Bengali',
    nativeName: 'বাংলা',
  },
  {
    id: 'pa',
    label: 'Punjabi (ਪੰਜਾਬੀ)',
    shortLabel: 'ਪੰਜਾਬੀ · Punjabi',
    englishName: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
  },
  {
    id: 'or',
    label: 'Odia (ଓଡ଼ିଆ)',
    shortLabel: 'ଓଡ଼ିଆ · Odia',
    englishName: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
  },
  {
    id: 'hinglish',
    label: 'Hinglish (Hindi + English)',
    shortLabel: 'Hinglish',
    englishName: 'Hinglish',
    nativeName: 'Hinglish',
  },
  {
    id: 'en-in',
    label: 'Indian English',
    shortLabel: 'English (IN)',
    englishName: 'Indian English',
    nativeName: 'English (India)',
  },
];

const VALID_LANGUAGE_SET = new Set<LanguageMode>(INDIAN_LANGUAGE_MODES.map((m) => m.id));

export function isValidLanguageMode(value: unknown): value is LanguageMode {
  return typeof value === 'string' && VALID_LANGUAGE_SET.has(value as LanguageMode);
}

export function normalizeLanguageMode(value: unknown): LanguageMode {
  return isValidLanguageMode(value) ? value : 'auto';
}

export function getLanguageOption(mode: LanguageMode): LanguageOption {
  return INDIAN_LANGUAGE_MODES.find((m) => m.id === mode) ?? INDIAN_LANGUAGE_MODES[0];
}

export function buildLanguageInstruction(mode: LanguageMode): string {
  switch (mode) {
    case 'kn':
      return 'Primary preferred language: Kannada (ಕನ್ನಡ). Reply naturally in clear spoken Kannada unless the user explicitly switches language.';
    case 'hi':
      return 'Primary preferred language: Hindi (हिन्दी). Reply naturally in clear spoken Hindi unless the user explicitly switches language.';
    case 'ta':
      return 'Primary preferred language: Tamil (தமிழ்). Reply naturally in clear spoken Tamil unless the user explicitly switches language.';
    case 'te':
      return 'Primary preferred language: Telugu (తెలుగు). Reply naturally in clear spoken Telugu unless the user explicitly switches language.';
    case 'ml':
      return 'Primary preferred language: Malayalam (മലയാളം). Reply naturally in clear spoken Malayalam unless the user explicitly switches language.';
    case 'mr':
      return 'Primary preferred language: Marathi (मराठी). Reply naturally in clear spoken Marathi unless the user explicitly switches language.';
    case 'gu':
      return 'Primary preferred language: Gujarati (ગુજરાતી). Reply naturally in clear spoken Gujarati unless the user explicitly switches language.';
    case 'bn':
      return 'Primary preferred language: Bengali (বাংলা). Reply naturally in clear spoken Bengali unless the user explicitly switches language.';
    case 'pa':
      return 'Primary preferred language: Punjabi (ਪੰਜਾਬੀ). Reply naturally in clear spoken Punjabi unless the user explicitly switches language.';
    case 'or':
      return 'Primary preferred language: Odia (ଓଡ଼ିଆ). Reply naturally in clear spoken Odia unless the user explicitly switches language.';
    case 'hinglish':
      return 'Primary preferred language: Hinglish (natural conversational Hindi-English mix used by Indian shop owners).';
    case 'en-in':
      return 'Primary preferred language: Indian English (concise, natural conversational English with Indian retail terminology and ₹ INR currency).';
    case 'auto':
    default:
      return 'Language Mode: Multilingual Auto-Detect. Seamlessly understand and reply in the exact Indian language the shopkeeper speaks — Hindi (हिन्दी), Kannada (ಕನ್ನಡ), Tamil (தமிழ்), Telugu (తెలుగు), Malayalam (മലയാളം), Marathi (मराठी), Gujarati (ગુજરાતી), Bengali (বাংলা), Punjabi (ਪੰਜਾਬੀ), Odia (ଓଡ଼ିଆ), Hinglish, or Indian English.';
  }
}

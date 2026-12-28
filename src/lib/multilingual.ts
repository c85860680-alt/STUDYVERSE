import type { LanguageCode } from '../types/studyverse';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  shortLabel: string;
  speechLocale: string;
  script: 'auto' | 'latin' | 'native';
  examplePrompt: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: 'auto',
    label: 'Auto-Detect',
    nativeLabel: 'Auto-Detect',
    shortLabel: 'Auto',
    speechLocale: 'en-IN',
    script: 'auto',
    examplePrompt: 'Photosynthesis ka matlab kya hai?',
  },
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    shortLabel: 'EN',
    speechLocale: 'en-US',
    script: 'latin',
    examplePrompt: 'Explain photosynthesis in simple English.',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    shortLabel: 'हिन्दी',
    speechLocale: 'hi-IN',
    script: 'native',
    examplePrompt: 'प्रकाश संश्लेषण क्या है?',
  },
  {
    code: 'hinglish',
    label: 'Roman Hindi (Hinglish)',
    nativeLabel: 'Hinglish',
    shortLabel: 'Hinglish',
    speechLocale: 'hi-IN',
    script: 'latin',
    examplePrompt: 'Photosynthesis kya hota hai aur plants me kaise hota hai?',
  },
  {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    shortLabel: 'ಕನ್ನಡ',
    speechLocale: 'kn-IN',
    script: 'native',
    examplePrompt: 'ದ್ಯುತಿಸಂಶ್ಲೇಷಣೆ ಎಂದರೇನು?',
  },
  {
    code: 'kanglish',
    label: 'Roman Kannada',
    nativeLabel: 'Roman Kannada',
    shortLabel: 'Kanglish',
    speechLocale: 'kn-IN',
    script: 'latin',
    examplePrompt: 'Photosynthesis andre enu?',
  },
  {
    code: 'ur',
    label: 'Urdu',
    nativeLabel: 'اردو',
    shortLabel: 'اردو',
    speechLocale: 'ur-PK',
    script: 'native',
    examplePrompt: 'فوٹو سنتھیسز کا مطلب کیا ہے؟',
  },
  {
    code: 'mr',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    shortLabel: 'मराठी',
    speechLocale: 'mr-IN',
    script: 'native',
    examplePrompt: 'प्रकाशसंश्लेषण म्हणजे काय?',
  },
  {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    shortLabel: 'తెలుగు',
    speechLocale: 'te-IN',
    script: 'native',
    examplePrompt: 'కిరణజన్య సంయోగక్రియ అంటే ఏమిటి?',
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    shortLabel: 'தமிழ்',
    speechLocale: 'ta-IN',
    script: 'native',
    examplePrompt: 'ஒளிச்சேர்க்கை என்றால் என்ன?',
  },
  {
    code: 'bn',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
    shortLabel: 'বাংলা',
    speechLocale: 'bn-IN',
    script: 'native',
    examplePrompt: 'সালোকসংশ্লেষণ কাকে বলে?',
  },
  {
    code: 'gu',
    label: 'Gujarati',
    nativeLabel: 'ગુજરાતી',
    shortLabel: 'ગુજરાતી',
    speechLocale: 'gu-IN',
    script: 'native',
    examplePrompt: 'પ્રકાશસંશ્લેષણ શું છે?',
  },
  {
    code: 'ml',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം',
    shortLabel: 'മലയാളം',
    speechLocale: 'ml-IN',
    script: 'native',
    examplePrompt: 'പ്രകാശസംശ്ലേഷണം എന്താണ്?',
  },
  {
    code: 'pa',
    label: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
    shortLabel: 'ਪੰਜਾਬੀ',
    speechLocale: 'pa-IN',
    script: 'native',
    examplePrompt: 'ਪ੍ਰਕਾਸ਼ ਸੰਸ਼ਲੇਸ਼ਣ ਕੀ ਹੁੰਦਾ ਹੈ?',
  },
];

export const VALID_LANGUAGE_CODES: LanguageCode[] = LANGUAGE_OPTIONS.map((l) => l.code);

export function getLanguageOption(code?: string): LanguageOption {
  return LANGUAGE_OPTIONS.find((l) => l.code === code) || LANGUAGE_OPTIONS[0];
}

export function getSpeechLocale(code?: string): string {
  return getLanguageOption(code).speechLocale || 'en-US';
}

export interface DetectedLanguage {
  code: LanguageCode;
  label: string;
  isRomanized: boolean;
  confidence: 'high' | 'medium' | 'low';
}

const HINGLISH_KEYWORDS = new Set([
  'kya', 'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'me', 'mein', 'se', 'par', 'pe',
  'matlab', 'samjhao', 'samjho', 'samjh', 'samajh', 'kaise', 'hota', 'hoti', 'hote',
  'iska', 'iski', 'iske', 'isko', 'is', 'ye', 'yeh', 'woh', 'wo', 'aur', 'bana',
  'banao', 'banado', 'batao', 'bataiye', 'bata', 'mujhe', 'mere', 'mera', 'meri',
  'nahi', 'nahin', 'nhi', 'haan', 'han', 'karo', 'kardo', 'karna', 'karke',
  'kyun', 'kyu', 'kab', 'kahan', 'kaha', 'kaun', 'kitna', 'kitne', 'wala', 'wali',
  'chahiye', 'chahie', 'padhao', 'likho', 'asan', 'aasan', 'saral', 'shabd',
  'shabdon', 'bhasha', 'chhota', 'chota', 'prashn', 'uttar', 'sawal', 'jawab',
  'hindi', 'hinglish', 'kripya', 'plz', 'please', 'bhi', 'hi', 'toh', 'to', 'tha',
  'thi', 'the', 'ek', 'do', 'teen', 'bahut', 'thoda', 'zyada', 'jyada', 'accha',
  'acha', 'sab', 'kuch', 'koi', 'apna', 'apni', 'hum', 'tum', 'aap', 'yah',
  'liye', 'liya', 'diya', 'de', 'dedo', 'dijiye', 'sakta', 'sakti', 'sakte',
  'example', 'notes', 'quiz', 'pdf', 'chapter',
]);

const HINGLISH_STRONG = new Set([
  'kya', 'hai', 'hain', 'matlab', 'samjhao', 'kaise', 'hota', 'hoti', 'iska',
  'isko', 'mein', 'banao', 'banado', 'batao', 'bataiye', 'mujhe', 'nahi', 'nahin',
  'kardo', 'kyun', 'kyu', 'kahan', 'aasan', 'hinglish', 'sawal', 'jawab', 'padhao',
  'chahiye', 'dedo', 'karo', 'samajh', 'bhasha',
]);

const KANGLISH_STRONG = new Set([
  'andre', 'enu', 'hege', 'yavudu', 'yake', 'nange', 'nanage', 'helu', 'heli',
  'tilisi', 'artha', 'arthava', 'madu', 'madi', 'beku', 'illa', 'ide', 'alli',
  'illi', 'kannadadalli', 'kannada', 'kanglish', 'sulabha', 'prashne', 'uttara',
  'chikka', 'kalisi', 'mattu', 'adara', 'idara', 'agutte', 'aguttade', 'aagutte',
  'nimge', 'nimma', 'namma', 'hage', 'bittu', 'kodi', 'kodu', 'tili', 'sarala',
  'odhu', 'baredi', 'baredu', 'enadru', 'yelli', 'yava', 'yaava', 'hegide',
]);

const MARATHI_ROMAN_STRONG = new Set([
  'ahe', 'aahe', 'nahi', 'kase', 'mhanje', 'kay', 'mazya', 'mala', 'sanga', 'samjav', 'marathi',
]);

const TELUGU_ROMAN_STRONG = new Set([
  'enti', 'ela', 'ante', 'cheppu', 'cheppandi', 'naku', 'undi', 'ledu', 'kavali', 'telugu', 'arthan',
]);

const TAMIL_ROMAN_STRONG = new Set([
  'enna', 'epdi', 'eppadi', 'sollu', 'sollunga', 'enaku', 'iruku', 'illai', 'venum', 'tamil', 'puriyala',
]);

const MARATHI_DEVANAGARI_HINT = /(आहे|नाही|म्हणजे|काय|कसे|माझ्या|मला|सांगा|मराठी|स्पष्ट)/;

/**
 * Automatically detects the language & script of a student's input,
 * including Romanized Indian languages like Hinglish and Roman Kannada.
 */
export function detectLanguage(text: string): DetectedLanguage {
  const sample = (text || '').trim();
  if (!sample) {
    return { code: 'en', label: 'English', isRomanized: false, confidence: 'low' };
  }

  // 1. Native Unicode script checks (high precision)
  if (/[\u0C80-\u0CFF]/.test(sample)) {
    return { code: 'kn', label: 'Kannada', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0900-\u097F]/.test(sample)) {
    if (MARATHI_DEVANAGARI_HINT.test(sample)) {
      return { code: 'mr', label: 'Marathi', isRomanized: false, confidence: 'high' };
    }
    return { code: 'hi', label: 'Hindi', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(sample)) {
    return { code: 'ur', label: 'Urdu', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0C00-\u0C7F]/.test(sample)) {
    return { code: 'te', label: 'Telugu', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0B80-\u0BFF]/.test(sample)) {
    return { code: 'ta', label: 'Tamil', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0980-\u09FF]/.test(sample)) {
    return { code: 'bn', label: 'Bengali', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0A80-\u0AFF]/.test(sample)) {
    return { code: 'gu', label: 'Gujarati', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0D00-\u0D7F]/.test(sample)) {
    return { code: 'ml', label: 'Malayalam', isRomanized: false, confidence: 'high' };
  }
  if (/[\u0A00-\u0A7F]/.test(sample)) {
    return { code: 'pa', label: 'Punjabi', isRomanized: false, confidence: 'high' };
  }

  // 2. Explicit language requests in English text
  const lower = sample.toLowerCase();
  if (/\b(in\s+hinglish|simple\s+hinglish|roman\s+hindi)\b/.test(lower)) {
    return { code: 'hinglish', label: 'Roman Hindi (Hinglish)', isRomanized: true, confidence: 'high' };
  }
  if (/\b(in\s+hindi|hindi\s+mein|hindi\s+me)\b/.test(lower)) {
    return { code: 'hi', label: 'Hindi', isRomanized: false, confidence: 'high' };
  }
  if (/\b(in\s+roman\s+kannada|in\s+kanglish|kannada\s+english\s+letters)\b/.test(lower)) {
    return { code: 'kanglish', label: 'Roman Kannada', isRomanized: true, confidence: 'high' };
  }
  if (/\b(in\s+kannada|kannadadalli)\b/.test(lower)) {
    return { code: 'kn', label: 'Kannada', isRomanized: false, confidence: 'high' };
  }
  if (/\b(in\s+urdu)\b/.test(lower)) return { code: 'ur', label: 'Urdu', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+marathi)\b/.test(lower)) return { code: 'mr', label: 'Marathi', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+telugu)\b/.test(lower)) return { code: 'te', label: 'Telugu', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+tamil)\b/.test(lower)) return { code: 'ta', label: 'Tamil', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+bengali|in\s+bangla)\b/.test(lower)) return { code: 'bn', label: 'Bengali', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+gujarati)\b/.test(lower)) return { code: 'gu', label: 'Gujarati', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+malayalam)\b/.test(lower)) return { code: 'ml', label: 'Malayalam', isRomanized: false, confidence: 'high' };
  if (/\b(in\s+punjabi)\b/.test(lower)) return { code: 'pa', label: 'Punjabi', isRomanized: false, confidence: 'high' };

  // 3. Romanized word scoring (handles typos / mixed English sentences)
  const words = lower.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  let kanglishScore = 0;
  let hinglishScore = 0;
  let hinglishStrongHits = 0;
  let marathiScore = 0;
  let teluguScore = 0;
  let tamilScore = 0;

  for (const w of words) {
    if (KANGLISH_STRONG.has(w)) kanglishScore += 2;
    if (HINGLISH_STRONG.has(w)) {
      hinglishScore += 2;
      hinglishStrongHits += 1;
    } else if (HINGLISH_KEYWORDS.has(w)) {
      hinglishScore += 0.6;
    }
    if (MARATHI_ROMAN_STRONG.has(w)) marathiScore += 2;
    if (TELUGU_ROMAN_STRONG.has(w)) teluguScore += 2;
    if (TAMIL_ROMAN_STRONG.has(w)) tamilScore += 2;
  }

  // Require clear signal so normal English sentences stay 'en'
  if (kanglishScore >= 2 && kanglishScore >= hinglishScore) {
    return { code: 'kanglish', label: 'Roman Kannada', isRomanized: true, confidence: kanglishScore >= 4 ? 'high' : 'medium' };
  }
  if (marathiScore >= 4 && marathiScore > hinglishScore) {
    return { code: 'mr', label: 'Marathi (Romanized)', isRomanized: true, confidence: 'medium' };
  }
  if (teluguScore >= 4 && teluguScore > hinglishScore) {
    return { code: 'te', label: 'Telugu (Romanized)', isRomanized: true, confidence: 'medium' };
  }
  if (tamilScore >= 4 && tamilScore > hinglishScore) {
    return { code: 'ta', label: 'Tamil (Romanized)', isRomanized: true, confidence: 'medium' };
  }
  if (hinglishStrongHits >= 1 && (hinglishScore >= 2.6 || /\b(ka|ki|ke|ko|me|mein|se)\b/.test(lower))) {
    return { code: 'hinglish', label: 'Roman Hindi (Hinglish)', isRomanized: true, confidence: hinglishStrongHits >= 2 ? 'high' : 'medium' };
  }

  return { code: 'en', label: 'English', isRomanized: false, confidence: 'medium' };
}

/** Resolves effective language code: if user picked 'auto', use detected language; otherwise honor explicit choice. */
export function resolveEffectiveLanguage(preferred: LanguageCode, inputText?: string): LanguageCode {
  if (preferred === 'auto' && inputText && inputText.trim()) {
    return detectLanguage(inputText).code;
  }
  return preferred === 'auto' ? 'en' : preferred;
}

export const CHAT_EXAMPLE_PROMPTS = [
  'Photosynthesis ka matlab?',
  'Explain this chapter.',
  'Is PDF ke important questions do.',
  'Make short notes.',
  'Quiz bana do.',
  'Explain in Kannada.',
  'Give answer in simple Hinglish.',
];

export interface LanguageOption {
  id: string;
  name: string;
  nativeName: string;
  badge: string;
  translateCode: string;
  rtl?: boolean;
}

export const DEFAULT_SITE_LANGUAGE = 'en';

export const SITE_LANGUAGES: LanguageOption[] = [
  { id: 'en', name: 'English', nativeName: 'English (Default)', badge: 'EN', translateCode: 'en' },
  { id: 'hinglish', name: 'Hinglish', nativeName: 'Hinglish', badge: 'HI-EN', translateCode: 'en' },
  { id: 'hi', name: 'Hindi', nativeName: 'हिन्दी', badge: 'HI', translateCode: 'hi' },
  { id: 'bn', name: 'Bengali', nativeName: 'বাংলা', badge: 'BN', translateCode: 'bn' },
  { id: 'ur', name: 'Urdu', nativeName: 'اردو', badge: 'UR', translateCode: 'ur', rtl: true },
  { id: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', badge: 'PA', translateCode: 'pa' },
  { id: 'ta', name: 'Tamil', nativeName: 'தமிழ்', badge: 'TA', translateCode: 'ta' },
  { id: 'te', name: 'Telugu', nativeName: 'తెలుగు', badge: 'TE', translateCode: 'te' },
  { id: 'mr', name: 'Marathi', nativeName: 'मराठी', badge: 'MR', translateCode: 'mr' },
  { id: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', badge: 'GU', translateCode: 'gu' },
  { id: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', badge: 'KN', translateCode: 'kn' },
  { id: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', badge: 'ML', translateCode: 'ml' },
  { id: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', badge: 'OR', translateCode: 'or' },
  { id: 'as', name: 'Assamese', nativeName: 'অসমীয়া', badge: 'AS', translateCode: 'as' },
  { id: 'ne', name: 'Nepali', nativeName: 'नेपाली', badge: 'NE', translateCode: 'ne' },
  { id: 'si', name: 'Sinhala', nativeName: 'සිංහල', badge: 'SI', translateCode: 'si' },
  { id: 'es', name: 'Spanish', nativeName: 'Español', badge: 'ES', translateCode: 'es' },
  { id: 'fr', name: 'French', nativeName: 'Français', badge: 'FR', translateCode: 'fr' },
  { id: 'ar', name: 'Arabic', nativeName: 'العربية', badge: 'AR', translateCode: 'ar', rtl: true },
  { id: 'pt', name: 'Portuguese', nativeName: 'Português', badge: 'PT', translateCode: 'pt' },
  { id: 'de', name: 'German', nativeName: 'Deutsch', badge: 'DE', translateCode: 'de' },
  { id: 'it', name: 'Italian', nativeName: 'Italiano', badge: 'IT', translateCode: 'it' },
  { id: 'ru', name: 'Russian', nativeName: 'Русский', badge: 'RU', translateCode: 'ru' },
  { id: 'uk', name: 'Ukrainian', nativeName: 'Українська', badge: 'UK', translateCode: 'uk' },
  { id: 'tr', name: 'Turkish', nativeName: 'Türkçe', badge: 'TR', translateCode: 'tr' },
  { id: 'ja', name: 'Japanese', nativeName: '日本語', badge: 'JA', translateCode: 'ja' },
  { id: 'ko', name: 'Korean', nativeName: '한국어', badge: 'KO', translateCode: 'ko' },
  { id: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '中文 (简体)', badge: 'ZH', translateCode: 'zh-CN' },
  { id: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '中文 (繁體)', badge: 'ZH-TW', translateCode: 'zh-TW' },
  { id: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', badge: 'ID', translateCode: 'id' },
  { id: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', badge: 'MS', translateCode: 'ms' },
  { id: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', badge: 'VI', translateCode: 'vi' },
  { id: 'th', name: 'Thai', nativeName: 'ภาษาไทย', badge: 'TH', translateCode: 'th' },
  { id: 'tl', name: 'Filipino', nativeName: 'Filipino', badge: 'TL', translateCode: 'tl' },
  { id: 'nl', name: 'Dutch', nativeName: 'Nederlands', badge: 'NL', translateCode: 'nl' },
  { id: 'pl', name: 'Polish', nativeName: 'Polski', badge: 'PL', translateCode: 'pl' },
  { id: 'sv', name: 'Swedish', nativeName: 'Svenska', badge: 'SV', translateCode: 'sv' },
  { id: 'no', name: 'Norwegian', nativeName: 'Norsk', badge: 'NO', translateCode: 'no' },
  { id: 'da', name: 'Danish', nativeName: 'Dansk', badge: 'DA', translateCode: 'da' },
  { id: 'fi', name: 'Finnish', nativeName: 'Suomi', badge: 'FI', translateCode: 'fi' },
  { id: 'el', name: 'Greek', nativeName: 'Ελληνικά', badge: 'EL', translateCode: 'el' },
  { id: 'he', name: 'Hebrew', nativeName: 'עברית', badge: 'HE', translateCode: 'iw', rtl: true },
  { id: 'fa', name: 'Persian', nativeName: 'فارسی', badge: 'FA', translateCode: 'fa', rtl: true },
  { id: 'ro', name: 'Romanian', nativeName: 'Română', badge: 'RO', translateCode: 'ro' },
  { id: 'hu', name: 'Hungarian', nativeName: 'Magyar', badge: 'HU', translateCode: 'hu' },
  { id: 'cs', name: 'Czech', nativeName: 'Čeština', badge: 'CS', translateCode: 'cs' },
  { id: 'sk', name: 'Slovak', nativeName: 'Slovenčina', badge: 'SK', translateCode: 'sk' },
  { id: 'bg', name: 'Bulgarian', nativeName: 'Български', badge: 'BG', translateCode: 'bg' },
  { id: 'hr', name: 'Croatian', nativeName: 'Hrvatski', badge: 'HR', translateCode: 'hr' },
  { id: 'sr', name: 'Serbian', nativeName: 'Српски', badge: 'SR', translateCode: 'sr' },
  { id: 'sw', name: 'Swahili', nativeName: 'Kiswahili', badge: 'SW', translateCode: 'sw' },
  { id: 'am', name: 'Amharic', nativeName: 'አማርኛ', badge: 'AM', translateCode: 'am' },
  { id: 'ha', name: 'Hausa', nativeName: 'Hausa', badge: 'HA', translateCode: 'ha' },
  { id: 'yo', name: 'Yoruba', nativeName: 'Yorùbá', badge: 'YO', translateCode: 'yo' },
  { id: 'my', name: 'Burmese', nativeName: 'မြန်မာ', badge: 'MY', translateCode: 'my' },
  { id: 'km', name: 'Khmer', nativeName: 'ភាសាខ្មែរ', badge: 'KM', translateCode: 'km' },
  { id: 'ka', name: 'Georgian', nativeName: 'ქართული', badge: 'KA', translateCode: 'ka' },
  { id: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan', badge: 'AZ', translateCode: 'az' },
  { id: 'uz', name: 'Uzbek', nativeName: 'Oʻzbekcha', badge: 'UZ', translateCode: 'uz' },
];

export type SiteLanguage = string;

const LANGUAGE_MAP = new Map<string, LanguageOption>(
  SITE_LANGUAGES.map((lang) => [lang.id, lang]),
);

export function isValidSiteLanguage(value: unknown): value is SiteLanguage {
  return typeof value === 'string' && LANGUAGE_MAP.has(value);
}

export function getLanguageOption(id: string | undefined | null): LanguageOption {
  if (id && LANGUAGE_MAP.has(id)) {
    return LANGUAGE_MAP.get(id)!;
  }
  return SITE_LANGUAGES[0];
}

export interface SiteCopy {
  nav: {
    home: string;
    bot: string;
    botShort: string;
    tools: string;
    discover: string;
    saved: string;
    signIn: string;
  };
  hero: {
    greetingPrefix: string;
    titleBefore: string;
    titleHighlight: string;
    subtitle: string;
    inputPlaceholder: string;
    cta: string;
    fetching: string;
  };
  suite: {
    heading: string;
    subheading: string;
    openTools: string;
  };
  bot: {
    subtitle: string;
    welcomeTitle: string;
    welcomeSubtitle: string;
    promptPlaceholder: string;
    newChat: string;
    signInPrompt: string;
    signInBtn: string;
  };
}

export const SITE_COPY: Record<string, SiteCopy> = {
  en: {
    nav: {
      home: 'Home',
      bot: 'SnapThumb Bot',
      botShort: 'Bot',
      tools: 'Tools',
      discover: 'Discover',
      saved: 'Saved',
      signIn: 'Sign in',
    },
    hero: {
      greetingPrefix: 'Hello',
      titleBefore: 'Get any YouTube',
      titleHighlight: 'thumbnail instantly.',
      subtitle:
        'Download HD thumbnails, play videos in-site, inspect hidden tags, and ask SnapThumb Bot — fast and watermark-free.',
      inputPlaceholder: 'Paste YouTube URL, Shorts link, or 11-char video ID...',
      cta: 'Get Thumbnail',
      fetching: 'Fetching...',
    },
    suite: {
      heading: 'SnapThumb Creator Suite',
      subheading: 'Every free tool built for thumbnails, exports, compression, and channel growth.',
      openTools: 'Open Tools Hub →',
    },
    bot: {
      subtitle: 'Chat with AI using thumbnails, screenshots, YouTube links & creator prompts',
      welcomeTitle: 'What can I help you create today?',
      welcomeSubtitle:
        'Upload or paste any thumbnail image, drop a YouTube link, or ask for viral titles, tags, hooks, and CTR feedback.',
      promptPlaceholder: 'Ask SnapThumb Bot anything, paste a screenshot (Ctrl+V), or attach an image...',
      newChat: 'New chat',
      signInPrompt: 'Sign in free to chat with SnapThumb Bot',
      signInBtn: 'Sign in free',
    },
  },
  hinglish: {
    nav: {
      home: 'Home',
      bot: 'SnapThumb Bot',
      botShort: 'Bot',
      tools: 'Tools',
      discover: 'Discover',
      saved: 'Saved',
      signIn: 'Sign in',
    },
    hero: {
      greetingPrefix: 'Namaste',
      titleBefore: 'Koi bhi YouTube',
      titleHighlight: 'thumbnail turant paayein.',
      subtitle:
        'HD thumbnails download karein, video yahin play karein, hidden tags dekhein aur SnapThumb Bot se poochein — bilkul free.',
      inputPlaceholder: 'YouTube URL, Shorts link, ya 11-letter video ID paste karein...',
      cta: 'Thumbnail Paayein',
      fetching: 'Loading...',
    },
    suite: {
      heading: 'SnapThumb Creator Suite',
      subheading: 'Thumbnails, ZIP, PDF, resize, compression aur channel growth ke sabhi free tools.',
      openTools: 'Tools Hub Kholein →',
    },
    bot: {
      subtitle: 'Thumbnails, screenshots ya YouTube links bhejein aur turant smart jawab paayein',
      welcomeTitle: 'Aaj kis thumbnail ya video me madad chahiye?',
      welcomeSubtitle:
        'Koi bhi thumbnail upload ya paste karein, YouTube link lagayein, ya viral titles, tags aur CTR tips poochein.',
      promptPlaceholder: 'SnapThumb Bot se kuch bhi poochein, screenshot paste karein (Ctrl+V), ya image lagayein...',
      newChat: 'Nayi chat',
      signInPrompt: 'SnapThumb Bot se baat karne ke liye free sign in karein',
      signInBtn: 'Free Sign in',
    },
  },
  hi: {
    nav: {
      home: 'होम',
      bot: 'SnapThumb बॉट',
      botShort: 'बॉट',
      tools: 'टूल्स',
      discover: 'डिस्कवर',
      saved: 'सेव्ड',
      signIn: 'साइन इन',
    },
    hero: {
      greetingPrefix: 'नमस्ते',
      titleBefore: 'कोई भी YouTube',
      titleHighlight: 'थंबनेल तुरंत पाएं।',
      subtitle:
        'HD थंबनेल डाउनलोड करें, यहीं वीडियो चलाएं, छुपे टैग देखें और SnapThumb बॉट से सलाह लें — बिल्कुल मुफ़्त।',
      inputPlaceholder: 'YouTube URL, Shorts लिंक या 11-अक्षर की वीडियो ID पेस्ट करें...',
      cta: 'थंबनेल निकालें',
      fetching: 'लोड हो रहा है...',
    },
    suite: {
      heading: 'SnapThumb क्रिएटर सूट',
      subheading: 'थंबनेल, ZIP, PDF, रीसाइज़, कम्प्रेशन और चैनल ग्रोथ के सभी मुफ़्त टूल्स।',
      openTools: 'टूल्स हब खोलें →',
    },
    bot: {
      subtitle: 'थंबनेल, स्क्रीनशॉट या YouTube लिंक भेजें और तुरंत स्मार्ट उत्तर पाएं',
      welcomeTitle: 'आज मैं आपकी क्या मदद कर सकता हूँ?',
      welcomeSubtitle:
        'थंबनेल इमेज अपलोड या पेस्ट करें, YouTube लिंक जोड़ें, या वायरल टाइटल, टैग्स और CTR सुझाव पूछें।',
      promptPlaceholder: 'SnapThumb बॉट से कुछ भी पूछें, स्क्रीनशॉट पेस्ट करें (Ctrl+V) या इमेज जोड़ें...',
      newChat: 'नई चैट',
      signInPrompt: 'SnapThumb बॉट से चैट करने के लिए मुफ़्त साइन इन करें',
      signInBtn: 'मुफ़्त साइन इन',
    },
  },
};

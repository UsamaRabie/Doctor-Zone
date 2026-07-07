'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import ar from './locales/ar';
import en from './locales/en';

type Locale = 'ar' | 'en';
const translations: Record<Locale, Record<string, string>> = { ar, en };

interface TranslationContextType {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string) => string;
  dir: 'rtl' | 'ltr';
}

const TranslationContext = createContext<TranslationContextType>({
  locale: 'ar',
  setLocale: () => {},
  t: (k) => k,
  dir: 'rtl',
});

export function TranslationProvider({ children, initialLocale = 'ar' }: { children: ReactNode; initialLocale?: Locale }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    const saved = localStorage.getItem('locale') as Locale | null;
    if (saved) setLocaleState(saved);
  }, []);

  const setLocale = (l: Locale) => {
    setLocaleState(l);
    localStorage.setItem('locale', l);
    document.documentElement.lang = l === 'ar' ? 'ar' : 'en';
    document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
  };

  const t = (key: string): string => translations[locale][key] || translations['ar'][key] || key;
  const dir: 'rtl' | 'ltr' = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <TranslationContext.Provider value={{ locale, setLocale, t, dir }}>
      <div dir={dir}>{children}</div>
    </TranslationContext.Provider>
  );
}

export const useTranslation = () => useContext(TranslationContext);

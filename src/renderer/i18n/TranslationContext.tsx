import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import ruTranslations from './ru.json';
import enTranslations from './en.json';

export type Language = 'ru' | 'en';

interface TranslationContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const TranslationContext = createContext<TranslationContextType | undefined>(undefined);

const translations = {
  ru: ruTranslations,
  en: enTranslations,
};

interface TranslationProviderProps {
  children: ReactNode;
}

export function TranslationProvider({ children }: TranslationProviderProps) {
  // Загружаем сохраненный язык или используем русский по умолчанию
  const [language, setLanguageState] = useState<Language>(() => {
    // Allow forcing the language via URL query `?lang=en` or `?lang=ru`.
    // IMPORTANT: only allow this in development to avoid accidental language forcing in production builds.
    try {
      // Vite exposes import.meta.env.DEV at build time; guard the URL-param behavior with it.
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore - import.meta.env typing in plain TSX can be noisy across environments
      const isDev = typeof import.meta !== 'undefined' && (import.meta as any).env && (import.meta as any).env.DEV;
      if (isDev) {
        const params = new URLSearchParams(window.location.search);
        const urlLang = params.get('lang');
        if (urlLang === 'en' || urlLang === 'ru') {
          localStorage.setItem('app-language', urlLang);
          console.log(`[i18n] Language forced from URL param (dev-only): ${urlLang}`);
          return urlLang as Language;
        }
      }
    } catch (e) {
      // ignore URL parse errors in non-browser or restricted environments
    }

    const saved = localStorage.getItem('app-language');
    const result = (saved === 'en' || saved === 'ru') ? saved as Language : 'ru';
  console.log(`[i18n] Initial language loading: saved="${saved}", result="${result}"`);
    return result;
  });

  // Функция перевода
  const t = (key: string): string => {
    const keys = key.split('.');
    let value: any = translations[language];
    
    for (const k of keys) {
      if (value && typeof value === 'object' && k in value) {
        value = value[k];
      } else {
  console.warn(`[i18n] Translation key not found: ${key} for language: ${language}`);
        return key; // Возвращаем ключ, если перевод не найден
      }
    }
    
    return typeof value === 'string' ? value : key;
  };

  // Функция смены языка с сохранением в localStorage
  const setLanguage = (lang: Language) => {
  console.log(`[i18n] Setting language to: ${lang}`);
    setLanguageState(lang);
    localStorage.setItem('app-language', lang);
  console.log(`[i18n] Language saved to localStorage: ${lang}`);
    
    // Уведомляем главный процесс о смене языка для настройки проверки орфографии
    if (window.api?.setSpellCheckLanguage) {
      window.api.setSpellCheckLanguage(lang);
    }
  };

  // Устанавливаем язык проверки орфографии при инициализации
  useEffect(() => {
    if (window.api?.setSpellCheckLanguage) {
      window.api.setSpellCheckLanguage(language);
    }
  }, [language]);

  return (
    <TranslationContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </TranslationContext.Provider>
  );
}

export function useTranslation() {
  const context = useContext(TranslationContext);
  if (!context) {
    throw new Error('useTranslation must be used within a TranslationProvider');
  }
  return context;
}

// Хук для короткой записи
export function useT() {
  const { t } = useTranslation();
  return t;
}
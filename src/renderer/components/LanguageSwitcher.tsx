import React from 'react';
import { useTranslation, Language } from '../i18n';

interface LanguageSwitcherProps {
  style?: React.CSSProperties;
  className?: string;
}

function LanguageSwitcher({ style, className }: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useTranslation();

  console.log(`[LanguageSwitcher] Current language: ${language}`);

  return (
    <div style={style} className={className}>
      <span>[{language}]</span>
      <select 
        value={language} 
        onChange={(e) => {
          console.log(`[LanguageSwitcher] Changing to: ${e.target.value}`);
          setLanguage(e.target.value as Language);
        }}
        aria-label={t('settings.language')}
        style={{
          marginLeft: '4px',
          padding: '2px 6px',
          border: '1px solid var(--border-color)',
          borderRadius: '4px',
          background: 'var(--panel-bg)',
          color: 'var(--text-color)',
          fontSize: '12px'
        }}
      >
        <option value="ru">{t('languages.ru')}</option>
        <option value="en">{t('languages.en')}</option>
      </select>
    </div>
  );
}

export default LanguageSwitcher;
export { LanguageSwitcher };
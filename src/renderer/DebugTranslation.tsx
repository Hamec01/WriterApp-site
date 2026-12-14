import React from 'react';
import { useT, useTranslation } from './i18n';

export default function DebugTranslation() {
  const { language, setLanguage } = useTranslation();
  const t = useT();

  return (
    <div style={{ 
      position: 'fixed', 
      top: 10, 
      left: 10, 
      background: 'yellow', 
      padding: '10px', 
      border: '2px solid red',
      zIndex: 9999 
    }}>
      <h4>🐛 Debug Translation</h4>
      <p>Current Language: <strong>{language}</strong></p>
      <p>home.createBook: <strong>{t('home.createBook')}</strong></p>
      <p>homeActions.open: <strong>{t('homeActions.open')}</strong></p>
      <button onClick={() => setLanguage('en')}>EN</button>
      <button onClick={() => setLanguage('ru')}>RU</button>
    </div>
  );
}
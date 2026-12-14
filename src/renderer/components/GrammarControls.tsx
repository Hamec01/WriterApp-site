// === src/renderer/components/GrammarControls.tsx ===
import React from 'react';
import { useT, useTranslation } from '../i18n/TranslationContext';

interface GrammarControlsProps {
  grammarEnabled: boolean;
  setGrammarEnabled: (enabled: boolean) => void;
  grammarLanguage: 'ru' | 'en';
  setGrammarLanguage: (language: 'ru' | 'en') => void;
  grammarMode: 'auto' | 'manual';
  setGrammarMode: (mode: 'auto' | 'manual') => void;
  onManualCheck?: () => void;
}

export default function GrammarControls({
  grammarEnabled,
  setGrammarEnabled,
  grammarLanguage,
  setGrammarLanguage,
  grammarMode,
  setGrammarMode,
  onManualCheck
}: GrammarControlsProps) {
  const t = useT();
  const { language } = useTranslation();
  return (
    <div 
      style={{
        background: 'var(--panel-bg)',
        border: '1px solid var(--panel-border)',
        borderRadius: 8,
        padding: '8px 12px',
        margin: '8px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        fontSize: 13,
        flexWrap: 'wrap'
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
        <input 
          type="checkbox" 
          checked={grammarEnabled}
          onChange={(e) => setGrammarEnabled(e.target.checked)}
          style={{ margin: 0 }}
        />
        {language === 'en' ? t('grammar.title') : '✍️ Проверка грамматики'}
      </label>

      {grammarEnabled && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>{language === 'en' ? t('grammar.language') : 'Язык:'}</span>
            <select 
              value={grammarLanguage} 
              onChange={(e) => setGrammarLanguage(e.target.value as 'ru' | 'en')}
              style={{
                padding: '4px 8px',
                border: '1px solid var(--panel-border)',
                borderRadius: 4,
                background: 'var(--panel-bg)',
                color: 'var(--text-color)',
                fontSize: 12
              }}
            >
              <option value="ru">🇷🇺 {language === 'en' ? t('languages.ru') : 'Русский'}</option>
              <option value="en">🇬🇧 {language === 'en' ? t('languages.en') : 'English'}</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>{language === 'en' ? t('grammar.mode') : 'Режим:'}</span>
            <select 
              value={grammarMode} 
              onChange={(e) => setGrammarMode(e.target.value as 'auto' | 'manual')}
              style={{
                padding: '4px 8px',
                border: '1px solid var(--panel-border)',
                borderRadius: 4,
                background: 'var(--panel-bg)',
                color: 'var(--text-color)',
                fontSize: 12
              }}
            >
              <option value="manual">⏸️ {language === 'en' ? t('grammar.manual') : 'Ручной'}</option>
              <option value="auto">⚡ {language === 'en' ? t('grammar.automatic') : 'Автоматический'}</option>
            </select>
          </div>

          {grammarMode === 'manual' && onManualCheck && (
            <button 
              onClick={() => {
                console.log('[GrammarControls] Manual check button clicked');
                onManualCheck();
              }}
              style={{
                padding: '4px 12px',
                border: '1px solid var(--panel-border)',
                borderRadius: 4,
                background: 'var(--panel-bg)',
                color: 'var(--text-color)',
                fontSize: 12,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
              title={language === 'en' ? t('grammar.checkNow') : 'Проверить грамматику сейчас'}
            >
              {language === 'en' ? `🔍 ${t('grammar.checkNow')}` : '🔍 Проверить'}
            </button>
          )}

          <div style={{ 
            fontSize: 11, 
            color: 'var(--text-secondary)', 
            opacity: 0.7,
            marginLeft: 'auto'
          }}>
            {grammarMode === 'auto' 
              ? (language === 'en' ? 'Local checks for repeated words; browser spellcheck' : 'Локальная проверка повторов; орфография браузера')
              : (language === 'en' ? 'Selected passage or scene text is sent to LanguageTool' : 'Выделение или текст сцены отправляется в LanguageTool')
            }
            {' · '}<a href="https://languagetool.org" onClick={e => { e.preventDefault(); void window.api.openExternal('https://languagetool.org'); }}>LanguageTool</a>
          </div>
        </>
      )}
    </div>
  );
}

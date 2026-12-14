import React from "react";
import KnowledgeBase from "../KnowledgeBase";
import QuickNotes from "./QuickNotes";
import ResearchLinks from "./ResearchLinks";
import Timeline from "./Timeline";
import GlobalSearch from "./GlobalSearch";
import CollapsiblePanel from "./CollapsiblePanel";
import { useT, useTranslation } from '../i18n/TranslationContext';

export default function SidebarRight({ bookName, theme, onThemeChange, openToItemId, activeScenePath }: { bookName: string; theme: string; onThemeChange: (t: string) => void; openToItemId?: string | null; activeScenePath?: string | null; }) {
  const t = useT();
  const { language } = useTranslation();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 8 }}>
      {/* Knowledge Base first */}
      <CollapsiblePanel title={language === 'en' ? t("sidebar.knowledgeBase") : 'База знаний'} defaultOpen={true}>
        <KnowledgeBase bookName={bookName} openToItemId={openToItemId} />
      </CollapsiblePanel>

      {/* Theme Selector (moved below KB) */}
      <div style={{ background: 'var(--panel-bg)', border: '1px solid var(--panel-border)', borderRadius: 10, padding: 12, boxShadow: '0 8px 20px var(--shadow)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{language === 'en' ? t("sidebar.theme") : 'Тема'}</span>
        </div>
        <select 
          value={theme} 
          onChange={(e) => {
              console.log('[SidebarRight] Theme select changed to:', e.target.value);
              onThemeChange(e.target.value);
            }}
          style={{
            width: '100%',
            padding: '8px 10px',
            fontSize: 14,
            background: 'var(--bg-color)',
            color: 'var(--text-color)',
            border: '1px solid var(--panel-border)',
            borderRadius: 8,
            cursor: 'pointer',
          }}
        >
          <option value="classic">Classic</option>
          <option value="dark">Dark</option>
          <option value="fantasy">Fantasy</option>
          <option value="dark-fantasy">Dark Fantasy</option>
          <option value="comic">Comic</option>
          <option value="fantasy-parchment">Fantasy Parchment</option>
          <option value="midnight-scribe">Midnight Scribe</option>
          <option value="old-monastery">Old Monastery</option>
          <option value="ash-ink">Ash & Ink</option>
          <option value="crimson-tales">Crimson Tales</option>
        </select>
      </div>

      <CollapsiblePanel title={language === 'en' ? t("sidebar.quickNotes") : 'Быстрые заметки'} defaultOpen={false}>
        <QuickNotes bookName={bookName} />
      </CollapsiblePanel>

      <CollapsiblePanel title={language === 'en' ? t("sidebar.sources") : 'Источники'} defaultOpen={false}>
        <ResearchLinks bookName={bookName} />
      </CollapsiblePanel>

      <CollapsiblePanel title={language === 'en' ? t("sidebar.timeline") : 'Хронология'} defaultOpen={false}>
        <Timeline bookName={bookName} />
      </CollapsiblePanel>

      <CollapsiblePanel title={language === 'en' ? t("sidebar.globalSearch") : 'Глобальный поиск'} defaultOpen={false}>
        <GlobalSearch bookName={bookName} activeScenePath={activeScenePath} />
      </CollapsiblePanel>
    </div>
  );
}

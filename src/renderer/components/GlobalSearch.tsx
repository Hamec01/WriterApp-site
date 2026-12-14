// === src/renderer/components/GlobalSearch.tsx ===
import React, { useState, useEffect, useRef } from 'react';
import { useT, useTranslation } from '../i18n/TranslationContext';
import { emit, EVENTS } from '../utils/eventBus';

interface SearchResult {
  path: string;
  snippet: string;
  line: number;
}


type Occurrence = {
  path: string;
  index: number; // index in plain text
  length: number;
  snippet: string;
  sceneMatchIndex: number; // ordinal within scene
};

export default function GlobalSearch({ bookName, activeScenePath = null }: { bookName: string; activeScenePath?: string | null }) {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [totalMatches, setTotalMatches] = useState(0);
  const [currentMatchIndex, setCurrentMatchIndex] = useState<number | null>(null);
  const searchRequest = useRef(0);

  // Perform search inside the currently selected scene
  async function performSearch() {
    if (!query.trim()) return;
    if (!activeScenePath) return;
    const request = ++searchRequest.current;
    setIsSearching(true);
    setResults([]);

    try {
      const foundResults: SearchResult[] = [];
      const foundOccurrences: Occurrence[] = [];
      try {
        const sceneRes = await window.api.readFile(activeScenePath as string);
        if (request !== searchRequest.current) return;
        if (sceneRes?.success && sceneRes.data) {
          const content = sceneRes.data as string;
          const plain = String(content).replace(/<[^>]+>/g, ' ');
          const qi = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(qi, 'gi');
          let match: RegExpExecArray | null;
          let sceneMatchIdx = 0;
          while ((match = re.exec(plain)) !== null) {
            const idxMatch = match.index;
            const len = match[0].length;
            const start = Math.max(0, idxMatch - 60);
            const end = Math.min(plain.length, idxMatch + len + 60);
            const snippet = plain.slice(start, end).trim().replace(/\s+/g, ' ');
            foundOccurrences.push({ path: activeScenePath as string, index: idxMatch, length: len, snippet, sceneMatchIndex: sceneMatchIdx });
            sceneMatchIdx += 1;
          }
          if (sceneMatchIdx > 0) {
            foundResults.push({ path: activeScenePath as string, snippet: '', line: 1, count: sceneMatchIdx } as any);
          }
        }
      } catch (err) {
        console.warn('[GlobalSearch] failed to read active scene for search', activeScenePath, err);
      }

      setOccurrences(foundOccurrences);
      setResults(foundResults);
      setTotalMatches(foundOccurrences.length);
      if (foundOccurrences.length > 0) setCurrentMatchIndex(0);
    } catch (err) {
      console.error('[GlobalSearch] search failed', err);
    } finally {
      if (request === searchRequest.current) setIsSearching(false);
    }
  }

  // Open a specific occurrence (by global index) - emit app-level SCENE_SELECTED so Editor loads it
  function openOccurrenceByIndex(globalIndex: number) {
    try {
      const occ = occurrences[globalIndex];
      if (!occ) return;
      // Emit object payload so listeners can include search context
      emit(EVENTS.SCENE_SELECTED, { path: occ.path, search: { query, globalIndex, indexInScene: occ.sceneMatchIndex } });
      setCurrentMatchIndex(globalIndex);
    } catch (err) {
      console.warn('[GlobalSearch] failed to open occurrence', err);
    }
  }

  function openResult(path: string) {
    // only open result if it matches active scene
    if (!activeScenePath) return;
    const idx = occurrences.findIndex((o) => o.path === activeScenePath);
    if (idx !== -1) return openOccurrenceByIndex(idx);
    try { emit(EVENTS.SCENE_SELECTED, activeScenePath); } catch (err) { console.warn('[GlobalSearch] failed to open result', err); }
  }

  // The selected scene is state, including when this panel mounts after selection.
  useEffect(() => {
    searchRequest.current++;
    setResults([]);
    setOccurrences([]);
    setTotalMatches(0);
    setCurrentMatchIndex(null);
    setIsSearching(false);
    return () => { searchRequest.current++; };
  }, [bookName, activeScenePath]);

  return (
    <div>
      {/* Header: total matches + navigation */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
  <div style={{ fontSize: 13, fontWeight: 600 }}>{totalMatches > 0 ? `Найдено: ${totalMatches}` : ''}{totalMatches > 0 && currentMatchIndex !== null ? ` (${(currentMatchIndex ?? 0) + 1}/${totalMatches})` : ''}</div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button
            onClick={() => { if (totalMatches === 0) return; const idx = (currentMatchIndex ?? 0) - 1; openOccurrenceByIndex(Math.max(0, idx)); }}
            disabled={totalMatches === 0 || !activeScenePath}
            title="Previous"
          >▲</button>
          <button
            onClick={() => { if (totalMatches === 0) return; const idx = (currentMatchIndex ?? -1) + 1; openOccurrenceByIndex(Math.min(totalMatches - 1, idx)); }}
            disabled={totalMatches === 0 || !activeScenePath}
            title="Next"
          >▼</button>
        </div>
      </div>
      {/* Search Input */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input
          type="text"
          placeholder={isEn ? t('globalSearch.placeholder') : 'Поиск по всем сценам...'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && performSearch()}
          disabled={!activeScenePath}
          style={{
            flex: 1,
            padding: '6px 8px',
            fontSize: 13,
            background: 'var(--bg-color)',
            color: 'var(--text-color)',
            border: '1px solid var(--panel-border)',
            borderRadius: 4,
          }}
        />
        <button
          onClick={performSearch}
          disabled={isSearching || !query.trim() || !activeScenePath}
          style={{
            padding: '6px 12px',
            fontSize: 12,
            background: 'var(--accent-color)',
            color: 'var(--button-text)',
            border: 'none',
            borderRadius: 4,
            cursor: isSearching || !query.trim() ? 'not-allowed' : 'pointer',
            opacity: isSearching || !query.trim() || !activeScenePath ? 0.6 : 1,
          }}
        >
          {isSearching ? (isEn ? t('globalSearch.searchingShort') : '...') : (isEn ? t('globalSearch.search') : 'Поиск')}
        </button>
      </div>

      {/* Results List – no inner scrolling; let sidebar handle overflow */}
      <div>
        {results.length === 0 && !isSearching && (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
            {!activeScenePath ? (isEn ? t('globalSearch.selectScene') : 'Выберите сцену или главу, чтобы искать в тексте.') : (query ? (isEn ? t('globalSearch.noResults') : 'Ничего не найдено.') : (isEn ? t('globalSearch.enterQuery') : 'Введите запрос для поиска.'))}
          </div>
        )}
        {isSearching && (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
            {isEn ? t('globalSearch.searching') : 'Поиск...'}
          </div>
        )}
        {results.map((result, idx) => (
          <div
            key={idx}
            onClick={() => openResult(result.path)}
            style={{
              marginBottom: 8,
              padding: 8,
              background: 'var(--bg-color)',
              border: '1px solid var(--panel-border)',
              borderRadius: 4,
              cursor: 'pointer',
              transition: 'background 0.2s',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--accent-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--bg-color)')}
          >
            <div style={{ flex: 1, fontSize: 12, color: 'var(--text-color)' }}>{result.path}</div>
            <div style={{ fontSize: 11, color: 'var(--muted-text)' }}>{(result as any).count ? `${(result as any).count}×` : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

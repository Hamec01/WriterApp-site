// ─────────────────────────────────────────────────────────────
// highlightPlugin.ts
// Расширение Tiptap для подсветки терминов из базы знаний
// ─────────────────────────────────────────────────────────────

import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { subscribe, EVENTS } from "../utils/eventBus";
import { getLongestTerms, getTermMap } from "../services/knowledgeService";

// Initialize from persisted preference; default to false if not set
let highlightEnabled = false;
try {
  const saved = localStorage.getItem('highlightEnabled');
  if (saved === 'true') highlightEnabled = true;
} catch (_) { /* ignore */ }

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Создаёт массив декораций <mark> для найденных терминов
 */
function findDecorations(doc: any): DecorationSet {
  if (!highlightEnabled) return DecorationSet.empty;

  const terms = getLongestTerms();
  if (!terms || terms.length === 0) return DecorationSet.empty;

  const termMap = getTermMap();
  const decorations: Decoration[] = [];

  // build regex from longest terms (already sorted by length)
  const safe = terms.map((t) => escapeRegExp(t)).filter(Boolean);
  if (safe.length === 0) return DecorationSet.empty;

  // Debug: log term stats occasionally to help diagnose missing highlights
  try {
    if ((safe.length || 0) > 0 && safe.length < 20) {
      console.log('[highlightPlugin] terms sample:', safe.slice(0, 20));
    } else if (safe.length >= 20) {
      console.log('[highlightPlugin] terms count:', safe.length, 'example:', safe.slice(0,6));
    }
  } catch (e) { /* ignore logging errors */ }

  // Try to construct a Unicode-aware regex that doesn't match inside letters.
  // Some older V8/Electron versions may not support \p{L}; provide a fallback.
  let regex: RegExp | null = null;
  try {
    const pattern = `(?<!\\p{L})(?:${safe.join("|")})(?!\\p{L})`;
    regex = new RegExp(pattern, "giu");
  } catch (e:any) {
  console.warn('[highlightPlugin] Unicode property escapes not supported or regex too large, falling back to \\b boundaries', e && e.message ? e.message : String(e));
    try {
      const pattern2 = `\\b(?:${safe.join("|")})\\b`;
      regex = new RegExp(pattern2, "gi");
    } catch (e2) {
      console.error('[highlightPlugin] fallback regex failed', e2);
      return DecorationSet.empty;
    }
  }

  doc.descendants((node: any, pos: number) => {
    if (!node.isText) return;
    if (!regex) return;
    let match: RegExpExecArray | null;
    try {
        while ((match = regex.exec(node.text))) {
        const from = pos + match.index;
        const to = from + match[0].length;
        const raw = String(match[0]);
        const key = raw.toLowerCase().trim().replace(/['"“”«».,:;()\[\]{}!?]/g, '').replace(/\s+/g, ' ');
        const color = termMap.get(key)?.color || '#ffeb3b';
        // Apply style and add data attribute with normalized key so renderer can read it reliably
        try {
          decorations.push(
            Decoration.inline(from, to, { class: 'kb-highlight', 'data-kb-term': key, style: `background:${color}; padding:0 2px; border-radius:2px;` } as any)
          );
        } catch (err) {
          console.error('[highlightPlugin] failed to create decoration', err, { from, to, match: match[0] });
        }
      }
    } catch (err) {
      console.error('[highlightPlugin] regex exec error', err);
      return DecorationSet.create(doc, decorations);
    }
  });

  try {
    console.log('[highlightPlugin] decorations created:', decorations.length);
  } catch (_) {}

  return DecorationSet.create(doc, decorations);
}

/**
 * Основной HighlightPlugin для tiptap
 */
export const HighlightPlugin = new Plugin({
  key: new PluginKey("highlightPlugin"),
  state: {
    init(_, { doc }) {
      return findDecorations(doc);
    },
    apply(tr, old) {
      // If highlighting is disabled, always return empty set so decorations are removed
      if (!highlightEnabled) {
        return DecorationSet.empty;
      }

      // if transaction carries refresh meta, recompute even without doc changes
      if (tr.getMeta && tr.getMeta('highlight-refresh')) {
        const d = findDecorations(tr.doc);
        try { console.log('[highlightPlugin] refresh -> decorations roughly computed'); } catch (_) {}
        return d;
      }

      if (tr.docChanged) {
        return findDecorations(tr.doc);
      }

      return old.map(tr.mapping, tr.doc);
    },
  },
  props: {
    decorations(state) {
      return this.getState(state);
    },
  },
});

// Подписки на события toggle и обновления KB
subscribe(EVENTS.HIGHLIGHT_TOGGLE, (e) => {
  highlightEnabled = e.detail;
  console.log("[highlightPlugin] Highlight toggled:", highlightEnabled);
});

subscribe(EVENTS.KB_UPDATED, () => {
  console.log("[highlightPlugin] KnowledgeBase updated — highlights should be refreshed by editor");
});

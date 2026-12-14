// ─────────────────────────────────────────────────────────────
// 📁 eventBus.ts
// Централизованная событийная шина WriterApp
// ─────────────────────────────────────────────────────────────

/**
 * Глобальный объект EventTarget для коммуникации между модулями.
 * Используется для передачи сигналов между сервисами, редактором и базой знаний.
 */
const eventBus = new EventTarget();

/**
 * 🔸 Константы событий приложения
 */
export const EVENTS = {
  HIGHLIGHT_TOGGLE: "highlight-toggle",
  KB_UPDATED: "kb-updated",
  SCENE_SAVED: "scene-saved",
  SCENE_DELETED: "scene-deleted",
  SCENE_HISTORY_SAVED: "scene-history-saved", // история изменений
  SCENE_SELECTED: "scene-selected", // 🆕 новое событие выбора сцены
  STRUCTURE_UPDATED: "structure-updated",
  // Editor & autosave
  EDITOR_WORDS_UPDATED: "editor-words-updated",
  AUTOSAVE_STATUS: "autosave-status",
  PROGRESS_UPDATED: "progress-updated",
  MAP_UPDATED: "map-updated",
  MAP_TOOL_CHANGE: "map-tool-change",
  // Grammar checking
  GRAMMAR_MANUAL_CHECK: "grammar-manual-check",
} as const;

/**
 * 🔹 Универсальный подписчик
 * Позволяет подписаться на любое событие и автоматически отписаться при размонтировании компонента.
 */
export function subscribe<T = any>(
  event: string,
  callback: (e: CustomEvent<T>) => void
): () => void {
  const handler = (e: Event) => callback(e as CustomEvent<T>);
  eventBus.addEventListener(event, handler);
  return () => eventBus.removeEventListener(event, handler);
}

/**
 * 🔹 Эмиттер (helper для dispatchEvent)
 * Используется для отправки событий с detail (payload).
 */
export function emit<T = any>(event: string, detail?: T) {
  eventBus.dispatchEvent(new CustomEvent(event, { detail }));
}

export default eventBus;

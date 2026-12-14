// === src/renderer/services/knowledgeService.ts ===
// ─────────────────────────────────────────────────────────────
// 📁 knowledgeService.ts
// Управление базой знаний: загрузка, сохранение, обновление и реактивная подсветка
// ─────────────────────────────────────────────────────────────

import { emit, EVENTS, subscribe } from "../utils/eventBus";

// =============================================================
// 🧩 Типы (частично опциональные, чтобы JSON можно было читать безопасно)
// =============================================================
export type KBCategory = {
  id?: string;
  name: string;
  color?: string;
  description?: string;
};

export type KBItem = {
  id?: string;
  type: string;
  title: string;
  description?: string;
  term?: string;
  category?: string;
  color?: string;
  aliases?: string[];
  image?: string; // relative path under books/<book>/assets/
  relations?: { type: string; targetId: string }[];
};

export type KBData = {
  categories: KBCategory[];
  items: KBItem[];
};

// =============================================================
// 🧠 Внутреннее состояние
// =============================================================
let kbCache: KBData | null = null;
let termIndex: Set<string> = new Set();
let highlightEnabled = false;

// Additional maps for fast lookup and highlighting
let termMap: Map<string, { itemId: string; categoryId?: string; color: string }> = new Map();
let longestTerms: string[] = [];
let categoryMap: Map<string, KBCategory> = new Map();

// =============================================================
// 🔹 Получить текущую базу знаний (nullable)
// =============================================================
export function getKB(): KBData | null {
  return kbCache;
}

export function getTermMap() {
  return termMap;
}

export function getLongestTerms() {
  return longestTerms;
}

export function getCategoryMap() {
  return categoryMap;
}

// =============================================================
// 🔹 Проверить, включена ли подсветка терминов
// =============================================================
export function isHighlightEnabled(): boolean {
  return highlightEnabled;
}

// =============================================================
// 🔹 Загрузить базу знаний книги
// =============================================================
export async function loadKB(bookName: string): Promise<KBData> {
  try {
    const res = await window.api.readKnowledge(bookName);
    if (!res.success) throw new Error(res.error || "Ошибка чтения базы знаний");

    const kb = (res.data || {}) as Partial<KBData>;
    kbCache = {
      categories: Array.isArray(kb.categories) ? kb.categories : [],
      items: Array.isArray(kb.items) ? kb.items : [],
    };

    rebuildCategoryMap();
    rebuildIndex();
    return kbCache;
  } catch (err) {
    console.error("[knowledgeService] loadKB error:", err);
    kbCache = { categories: [], items: [] };
    rebuildCategoryMap();
    rebuildIndex();
    throw err;
  }
}

// =============================================================
// 🔹 Сохранить базу знаний книги
// =============================================================
export async function saveKB(bookName: string, data: KBData): Promise<KBData> {
  try {
    // normalize categories: ensure id and color
    const cats = (data.categories || []).map((c) => {
      const id = c.id && String(c.id).trim() ? String(c.id).trim() : slugify(c.name || "cat");
      const color = c.color || randomColor();
      return { id, name: c.name, color, description: c.description } as KBCategory;
    });

    // normalize items: ensure id and normalize category references to normalized category ids
    // build a temporary mapping from name or id -> normalized id
    const nameOrIdToId = new Map<string, string>();
    // fill mapping after cats computed below

    // create items with ids first; we'll remap category values after we know cats
    let items = (data.items || []).map((it) => {
      const id = it.id && String(it.id).trim() ? String(it.id).trim() : `kb-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      return { ...it, id } as KBItem;
    });

    // now that we have normalized categories, build lookup map and remap item.category values
    for (const c of cats) {
      if (c.id) {
        nameOrIdToId.set(c.id, c.id);
        if (c.name) nameOrIdToId.set(c.name, c.id);
      }
    }

    items = items.map((it) => {
      let cat = it.category;
      if (cat && nameOrIdToId.has(cat)) {
        cat = nameOrIdToId.get(cat);
      }
      return { ...it, category: cat } as KBItem;
    });

    // sanitize items: remove transient or non-cloneable fields (Files, previews, funcs)
    const itemsForWrite: KBItem[] = (items || []).map((it) => {
      return {
        id: it.id,
        type: it.type,
        title: it.title,
        description: it.description,
        term: it.term,
        category: it.category,
        color: it.color,
        aliases: Array.isArray(it.aliases) ? it.aliases : [],
        image: it.image,
        relations: Array.isArray(it.relations) ? it.relations : [],
      } as KBItem;
    });

    const normalized: KBData = { categories: cats, items: itemsForWrite };

    console.log("[knowledgeService] saveKB: writing knowledge for book", bookName, normalized);
    const res = await window.api.writeKnowledge(bookName, normalized);
    if (!res.success) throw new Error(res.error || "Ошибка записи базы знаний");

    kbCache = normalized;
    rebuildCategoryMap();
    rebuildIndex();
    emit(EVENTS.KB_UPDATED, kbCache);
    return kbCache;
  } catch (err) {
    console.error("[knowledgeService] saveKB error:", err);
    throw err;
  }
}

// =============================================================
// 🔹 Добавить новый термин
// =============================================================
export function addItem(item: KBItem): void {
  if (!kbCache) return;
  if (!item.id) item.id = `kb-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  kbCache.items.push(item);
  rebuildIndex();
  emit(EVENTS.KB_UPDATED, kbCache);
}

// =============================================================
// 🔹 Обновить существующий термин
// =============================================================
export function updateItem(id: string, patch: Partial<KBItem>): void {
  if (!kbCache) return;
  const item = kbCache.items.find((i) => i.id === id);
  if (item) Object.assign(item, patch);
  rebuildIndex();
  emit(EVENTS.KB_UPDATED, kbCache);
}

// =============================================================
// 🔹 Удалить термин
// =============================================================
export function deleteItem(id: string): void {
  if (!kbCache) return;
  kbCache.items = kbCache.items.filter((i) => i.id !== id);
  rebuildIndex();
  emit(EVENTS.KB_UPDATED, kbCache);
}

// =============================================================
// 🔹 Переключить подсветку терминов
// =============================================================
export function toggleHighlight(flag: boolean): void {
  highlightEnabled = flag;
  emit(EVENTS.HIGHLIGHT_TOGGLE, flag);
}

// =============================================================
// 🔹 Пересобрать индекс терминов (title + aliases)
// =============================================================
export function rebuildIndex(): void {
  termIndex = new Set();
  termMap = new Map();
  longestTerms = [];
  if (!kbCache) return;

  // helper: normalize a token for indexing
  function normalizeToken(s?: string) {
    if (!s) return '';
    return String(s).toLowerCase().trim().replace(/["'“”«».,:;()\[\]{}!?]/g, '').replace(/\s+/g, ' ');
  }

  // simple morphological variants generator for Russian-like inflections
  // returns original and a few likely case forms / stems to allow matching "Арталон" -> "Арталоне/Арталону/Арталона"
  function generateVariants(token: string) {
    const out = new Set<string>();
    const base = normalizeToken(token);
    if (!base) return Array.from(out);
    out.add(base);

    // common russian endings (longer first)
    const endings = ['иями','ями','ами','ями','ах','ях','ов','ев','ёв','ом','ем','ой','ей','ам','ям','у','ю','а','я','и','ы','е','о'];
    // try stripping known endings to produce stems
    for (const end of endings) {
      if (base.length - end.length >= 3 && base.endsWith(end)) {
        const stem = base.slice(0, base.length - end.length);
        out.add(stem);
      }
    }

    // if token ends with common soft/consonant patterns, also add variants with -е/-у/-а endings
    if (base.length >= 3) {
      const last = base[base.length - 1];
      // add common case endings
      ['е','у','а','я','о','и','ы'].forEach((e) => out.add(base + e));
      // also add stem without last vowel if exists
      if (/[аяоеиуыь]$/i.test(base)) {
        const stem2 = base.replace(/[аяоеиуыь]$/i, '');
        if (stem2.length >= 3) out.add(stem2);
      }
    }

    return Array.from(out).filter(Boolean).map(s => s.trim());
  }

  for (const item of kbCache.items) {
    const color = item.color || (item.category ? categoryMap.get(item.category)?.color : undefined) || "#ffeb3b";
    const addTerm = (t?: string) => {
      if (!t) return;
      const variants = generateVariants(t);
      for (const v of variants) {
        const key = v;
        termIndex.add(key);
        // prefer first occurrence — do not overwrite existing mapping
        if (!termMap.has(key)) termMap.set(key, { itemId: item.id || "", categoryId: item.category, color });
      }
    };

    if (item.title?.trim()) addTerm(item.title);
    if (item.aliases?.length) {
      for (const a of item.aliases) {
        if (a?.trim()) addTerm(a);
      }
    }
  }

  longestTerms = Array.from(termIndex).filter(t => t && t.length >= 3).sort((a, b) => b.length - a.length);
}

function rebuildCategoryMap() {
  categoryMap = new Map();
  if (!kbCache) return;
  for (const c of kbCache.categories) {
    if (c.id) categoryMap.set(c.id, c);
  }
}

function slugify(s: string) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || `cat-${Date.now()}`;
}

function randomColor() {
  const h = Math.floor(Math.random() * 360);
  return `hsl(${h} 70% 60%)`;
}

// =============================================================
// 🔹 Получить текущий индекс терминов
// =============================================================
export function getTermIndex(): Set<string> {
  return termIndex;
}

// =============================================================
// 🧠 Автоматическая пересборка индекса при обновлении KB
// =============================================================
subscribe(EVENTS.KB_UPDATED, () => {
  rebuildIndex();
  console.log("🔁 KB index rebuilt after KB_UPDATED");
});

// ─────────────────────────────────────────────────────────────
// 📁 knowledge.ts
// Типы данных для базы знаний и связанных сущностей
// ─────────────────────────────────────────────────────────────

export type KBCategory = {
  id: string;
  name: string;
  color: string;
  description?: string;
};

export type KBItem = {
  id: string;
  categoryId: string;
  title: string;
  aliases?: string[];
};

export type KBData = {
  categories: KBCategory[];
  items: KBItem[];
};

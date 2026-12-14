import React from 'react';
import { KBCategory, KBItem } from '../services/knowledgeService';

export type CMItem = {
  id: string;
  label?: string;
  onClick?: () => void;
  disabled?: boolean;
  icon?: string | React.ReactNode;
  shortcut?: string;
  separator?: boolean;
  children?: CMItem[];
};

export function buildEditorContextMenu(opts: {
  selection?: string | null;
  onAddToKB: (text: string) => void;
  onPaste?: () => void;
  event?: React.MouseEvent | MouseEvent;
  editor?: any;
  spellingSuggestions?: string[];
  misspelledWord?: string;
  selectedWord?: string; // Добавляем для выделенного слова
  t?: (key: string) => string; // Добавляем функцию перевода
}) {
  const items: CMItem[] = [];
  
  // Helper функция для перевода с fallback
  const tr = opts.t || ((key: string) => key.split('.').pop() || key);
  
  // Добавляем исправления орфографии, если есть
  if (opts.misspelledWord && opts.spellingSuggestions && opts.spellingSuggestions.length > 0) {
    items.push({ 
      id: 'spelling-error', 
      label: opts.t ? `${tr('contextMenu.spellError')}: "${opts.misspelledWord}"` : `Ошибка: "${opts.misspelledWord}"`, 
      disabled: true
    });
    
    // Добавляем предложения исправлений
    opts.spellingSuggestions.slice(0, 3).forEach((suggestion, index) => {
      items.push({
        id: `spelling-fix-${index}`,
        label: suggestion,
        onClick: () => {
          // ПРОСТАЯ замена с сохранением позиции курсора
          if (opts.editor && opts.misspelledWord) {
            try {
              console.log('[ContextMenu] Starting replacement:', opts.misspelledWord, '→', suggestion);
              
              // Сохраняем текущую позицию курсора
              const currentSelection = opts.editor.state.selection;
              const cursorPosition = currentSelection.from;
              console.log('[ContextMenu] Current cursor position:', cursorPosition);
              
              // Получаем текущий HTML и заменяем слово
              const currentHTML = opts.editor.getHTML();
              console.log('[ContextMenu] Current HTML:', currentHTML);
              
              // Заменяем первое вхождение слова
              const newHTML = currentHTML.replace(opts.misspelledWord, suggestion);
              console.log('[ContextMenu] New HTML:', newHTML);
              
              if (currentHTML !== newHTML) {
                // Заменяем содержимое
                opts.editor.commands.setContent(newHTML);
                
                // Восстанавливаем позицию курсора (приблизительно)
                const lengthDiff = suggestion.length - opts.misspelledWord.length;
                const newCursorPosition = Math.max(1, Math.min(
                  cursorPosition + lengthDiff,
                  opts.editor.state.doc.content.size - 1
                ));
                
                // Устанавливаем курсор и фокус
                setTimeout(() => {
                  try {
                    opts.editor.commands.focus();
                    opts.editor.commands.setTextSelection(newCursorPosition);
                    console.log('[ContextMenu] Cursor restored to position:', newCursorPosition);
                  } catch (e) {
                    // Если не удалось установить позицию, просто фокусируемся
                    opts.editor.commands.focus();
                    console.log('[ContextMenu] Fallback: just focused editor');
                  }
                }, 10);
                
                console.log('[ContextMenu] Replacement completed with cursor restoration');
              } else {
                console.log('[ContextMenu] No change detected');
              }
            } catch (err) {
                    console.error('[ContextMenu] Replacement error:', err);
            }
            } else {
            console.log('[ContextMenu] Missing editor or misspelled word');
          }
        }
      });
    });
    
    // Добавляем "Добавить в словарь" для ошибочного слова
    items.push({
      id: 'add-to-dictionary',
      label: opts.t ? `${tr('contextMenu.addToDictionary')} "${opts.misspelledWord}"` : `Добавить "${opts.misspelledWord}" в словарь`,
      onClick: async () => {
        if (opts.misspelledWord) {
          try {
            console.log('[ContextMenu] Adding word to dictionary:', opts.misspelledWord);
            const result = await window.api.addWordToDictionary(opts.misspelledWord);
            if (result.success) {
              console.log('[ContextMenu] Word added to dictionary successfully');
              
              // 🔄 Принудительно перезагружаем содержимое для обновления проверки орфографии
              if (opts.editor) {
                const currentContent = opts.editor.getHTML();
                opts.editor.commands.setContent(currentContent);
                console.log('[ContextMenu] Editor content reloaded to update spellcheck');
              }
            }
          } catch (err) {
              console.error('[ContextMenu] Error adding word to dictionary:', err);
          }
        }
      }
    });
    
    // Разделитель после исправлений
    items.push({ id: 'separator-after-spelling', separator: true });
  }
  
  // Добавляем "Добавить в словарь" для любого выделенного слова
  const selectedText = opts.selectedWord || opts.selection;
  if (selectedText && selectedText.trim()) {
    // Нормализуем типичные апострофы (’ U+2019 и др.) в ASCII-апостроф, затем очищаем от лишних символов
    const normalizedSel = selectedText.replace(/[\u2018\u2019\u201A\u201B\u2032\u2035\u02BC]/g, "'");
    const cleanWord = normalizedSel.trim().replace(/[^\p{L}\p{N}'-]/gu, '');
    
    if (cleanWord && /^[а-яёА-ЯЁa-zA-Z']+$/.test(cleanWord)) {
      items.push({
        id: 'add-selected-to-dictionary',
        label: opts.t ? `${tr('contextMenu.addToDictionary')} "${cleanWord}"` : `Добавить "${cleanWord}" в словарь`,
        onClick: async () => {
          try {
            console.log('[ContextMenu] Adding cleaned word to dictionary:', cleanWord);
            const result = await window.api.addWordToDictionary(cleanWord);
            if (result.success) {
              console.log('[ContextMenu] Selected word added to dictionary successfully');
              
              // 🔄 Принудительно перезагружаем содержимое для обновления проверки орфографии
              if (opts.editor) {
                const currentContent = opts.editor.getHTML();
                opts.editor.commands.setContent(currentContent);
                console.log('[ContextMenu] Editor content reloaded to update spellcheck');
              }
            }
          } catch (err) {
              console.error('[ContextMenu] Error adding selected word to dictionary:', err);
          }
        }
      });
      
      items.push({ id: 'separator-after-dictionary', separator: true });
    }
  }
  
  // Добавляем опции для базы знаний
  const sel = (opts.selection || '').trim();
  if (sel) {
    items.push({ id: 'add-kb', label: opts.t ? tr('contextMenu.addToKnowledgeBase') : 'Добавить в БЗ', onClick: () => opts.onAddToKB(sel), icon: 'add' });
    items.push({ id: 'sep-1', separator: true });
  }
  
  // Стандартные опции
  items.push({ id: 'copy', label: tr('contextMenu.copy'), onClick: () => document.execCommand('copy'), icon: 'copy', shortcut: 'Ctrl+C' });
  items.push({ id: 'cut', label: tr('contextMenu.cut'), onClick: () => document.execCommand('cut'), icon: 'cut', shortcut: 'Ctrl+X' });
  items.push({ id: 'paste', label: tr('contextMenu.paste'), onClick: () => (opts.onPaste ? opts.onPaste() : document.execCommand('paste')), icon: 'paste', shortcut: 'Ctrl+V' });
  items.push({ id: 'select-all', label: tr('contextMenu.selectAll'), onClick: () => document.execCommand('selectAll'), icon: 'select', shortcut: 'Ctrl+A' });
  
  return items;
}

export function buildBookStructureChapterMenu(opts: {
  chapterTitle: string;
  onRename: () => void;
  onAddScene: () => void;
  onDelete: () => void;
  onOpen?: () => void;
  t?: (key: string) => string;
}) {
  const items: CMItem[] = [];
  const t = opts.t || ((key: string) => key.split('.').pop() || key);
  
  if (opts.onOpen) {
    items.push({ id: 'open', label: t('contextMenuActions.open'), onClick: opts.onOpen, icon: 'open' });
  }
  items.push(
    { id: 'rename', label: t('contextMenuActions.rename'), onClick: opts.onRename, icon: 'edit', shortcut: 'F2' },
    { id: 'add', label: t('contextMenuActions.addScene'), onClick: opts.onAddScene, icon: 'add' },
    { id: 'delete', label: t('contextMenuActions.deleteChapter'), onClick: opts.onDelete, icon: 'delete' }
  );
  return items;
}

export function buildBookStructureSceneMenu(opts: {
  sceneTitle: string;
  onRename: () => void;
  onDelete: () => void;
  onOpen?: () => void;
  t?: (key: string) => string;
}) {
  const t = opts.t || ((key: string) => key.split('.').pop() || key);
  const items: CMItem[] = [
    { id: 'open', label: t('contextMenuActions.open'), onClick: () => opts.onOpen && opts.onOpen(), icon: 'open' },
    { id: 'rename', label: t('contextMenuActions.rename'), onClick: opts.onRename, icon: 'edit', shortcut: 'F2' },
    { id: 'delete', label: t('contextMenuActions.deleteScene'), onClick: opts.onDelete, icon: 'delete' },
  ];
  return items;
}

export function buildKBCategoryMenu(opts: {
  category?: KBCategory;
  onEditCategory?: () => void;
  onAddTerm?: () => void;
  onDeleteCategory?: () => void;
  t?: (key: string) => string; // Добавляем функцию перевода
}) {
  const name = opts.category ? opts.category.name : (opts.t ? opts.t('contextMenu.uncategorized') : 'Без категории');
  const items: CMItem[] = [];
  items.push({ id: 'edit-cat', label: opts.t ? `${opts.t('contextMenu.editCategory')}: ${name}` : `Редактировать: ${name}`, onClick: () => opts.onEditCategory && opts.onEditCategory(), icon: 'edit' });
  items.push({ id: 'add-term', label: opts.t ? opts.t('contextMenu.addTerm') : 'Добавить термин', onClick: () => opts.onAddTerm && opts.onAddTerm(), icon: 'add' });
  if (opts.onDeleteCategory) items.push({ id: 'delete-cat', label: opts.t ? opts.t('contextMenu.deleteCategory') : 'Удалить категорию', onClick: () => opts.onDeleteCategory && opts.onDeleteCategory(), icon: 'delete' });
  return items;
}

export function buildKBItemMenu(opts: {
  item: KBItem;
  onEdit: () => void;
  onDelete: () => void;
  onShowInText?: () => void;
  t?: (key: string) => string; // Добавляем функцию перевода
}) {
  const items: CMItem[] = [
    { id: 'edit', label: opts.t ? opts.t('contextMenu.edit') : 'Редактировать', onClick: opts.onEdit, icon: 'edit' },
    { id: 'delete', label: opts.t ? opts.t('contextMenu.delete') : 'Удалить', onClick: opts.onDelete, icon: 'delete' },
  ];
  if (opts.onShowInText) items.unshift({ id: 'show-in-text', label: opts.t ? opts.t('contextMenu.findInText') : 'Найти в тексте', onClick: opts.onShowInText, icon: 'search' });
  return items;
}

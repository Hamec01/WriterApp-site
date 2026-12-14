// === src/renderer/services/grammarExtension.ts ===
import React from 'react';
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { combineSpellAndGrammar } from './simpleSpellcheck';
import { subscribe, EVENTS } from '../utils/eventBus';
import './grammarDecorations.css';

interface GrammarError {
  offset: number;
  length: number;
  message: string;
  suggestions: string[];
  type: 'grammar' | 'spelling';
}

// Функция для получения грамматических предложений по позиции клика
export function getGrammarSuggestionsAtPosition(event: React.MouseEvent | MouseEvent): { word: string; suggestions: string[]; from: number; to: number } | null {
  // Получаем нативное событие если это React событие
  const nativeEvent = 'nativeEvent' in event ? event.nativeEvent : event;
  const target = nativeEvent.target as HTMLElement;
  
  // Ищем элемент с грамматической ошибкой
  let errorElement = target;
  while (errorElement && !errorElement.classList.contains('grammar-spelling-error') && !errorElement.classList.contains('grammar-grammar-error')) {
    errorElement = errorElement.parentElement as HTMLElement;
    if (!errorElement || errorElement === document.body) return null;
  }
  
  if (errorElement && (errorElement.classList.contains('grammar-spelling-error') || errorElement.classList.contains('grammar-grammar-error'))) {
    const word = errorElement.getAttribute('data-word');
    const suggestionsStr = errorElement.getAttribute('data-suggestions');
    const fromStr = errorElement.getAttribute('data-from');
    const toStr = errorElement.getAttribute('data-to');
    
    if (word && suggestionsStr && fromStr && toStr) {
      return {
        word,
        suggestions: JSON.parse(suggestionsStr),
        from: parseInt(fromStr),
        to: parseInt(toStr)
      };
    }
  }
  
  return null;
}

// Функция для показа контекстного меню грамматических ошибок
function showGrammarContextMenu(view: any, pos: number, word: string, suggestions: string[], from: number, to: number, event: MouseEvent) {
  // Создаем контекстное меню
  const menu = document.createElement('div');
  menu.className = 'grammar-context-menu';
  menu.style.cssText = `
    position: fixed;
    top: ${event.clientY}px;
    left: ${event.clientX}px;
    background: var(--panel-bg);
    border: 1px solid var(--panel-border);
    border-radius: 8px;
    box-shadow: 0 8px 32px var(--shadow);
    z-index: 1000;
    min-width: 200px;
    max-width: 300px;
    padding: 8px 0;
    font-size: 14px;
  `;

  // Добавляем заголовок
  const header = document.createElement('div');
  header.style.cssText = `
    padding: 8px 16px;
    font-weight: 600;
    color: var(--text-color);
    border-bottom: 1px solid var(--panel-border);
    margin-bottom: 4px;
  `;
  header.textContent = `Ошибка: "${word}"`;
  menu.appendChild(header);

  // Добавляем предложения
  suggestions.slice(0, 5).forEach(suggestion => {
    const item = document.createElement('div');
    item.style.cssText = `
      padding: 8px 16px;
      cursor: pointer;
      color: var(--text-color);
      transition: background-color 0.15s ease;
    `;
    item.textContent = suggestion;
    
    item.addEventListener('mouseenter', () => {
      item.style.backgroundColor = 'rgba(127,127,127,0.1)';
    });
    
    item.addEventListener('mouseleave', () => {
      item.style.backgroundColor = 'transparent';
    });
    
    item.addEventListener('click', () => {
      // Заменяем слово
      const tr = view.state.tr.replaceWith(from, to, view.state.schema.text(suggestion));
      view.dispatch(tr);
      menu.remove();
    });
    
    menu.appendChild(item);
  });

  // Добавляем разделитель
  if (suggestions.length > 0) {
    const separator = document.createElement('div');
    separator.style.cssText = `
      height: 1px;
      background: var(--panel-border);
      margin: 4px 0;
    `;
    menu.appendChild(separator);
  }

  // Добавляем "Добавить в словарь"
  const addToDictionary = document.createElement('div');
  addToDictionary.style.cssText = `
    padding: 8px 16px;
    cursor: pointer;
    color: var(--text-color);
    transition: background-color 0.15s ease;
  `;
  addToDictionary.textContent = 'Добавить в словарь';
  
  addToDictionary.addEventListener('mouseenter', () => {
    addToDictionary.style.backgroundColor = 'rgba(127,127,127,0.1)';
  });
  
  addToDictionary.addEventListener('mouseleave', () => {
    addToDictionary.style.backgroundColor = 'transparent';
  });
  
  addToDictionary.addEventListener('click', () => {
    // Добавляем слово в пользовательский словарь через preload API
    try {
      console.log('[Grammar] Adding to dictionary:', word);
      (window as any).api.addWordToDictionary && (window as any).api.addWordToDictionary(word);
    } catch (err) {
      console.error('[Grammar] Failed to call addWordToDictionary:', err);
    }
    menu.remove();
  });
  
  menu.appendChild(addToDictionary);

  // Добавляем меню в DOM
  document.body.appendChild(menu);

  // Ограничиваем высоту и даём прокрутку если много пунктов
  menu.style.maxHeight = '60vh';
  menu.style.overflowY = 'auto';

  // Корректируем позиционирование, чтобы меню не выезжало за границы окна
  const adjustPosition = () => {
    const rect = menu.getBoundingClientRect();
    let newLeft = rect.left;
    let newTop = rect.top;
    const margin = 8;
    if (rect.right > window.innerWidth - margin) {
      newLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    }
    if (rect.bottom > window.innerHeight - margin) {
      newTop = Math.max(margin, window.innerHeight - rect.height - margin);
    }
    if (newLeft !== rect.left) menu.style.left = `${newLeft}px`;
    if (newTop !== rect.top) menu.style.top = `${newTop}px`;
  };
  // Небольшая задержка, чтобы браузер применил стили и мы могли измерить меню
  setTimeout(adjustPosition, 0);

  // Удаляем меню при клике вне него
  const closeMenu = (e: Event) => {
    if (!menu.contains(e.target as Node)) {
      menu.remove();
      document.removeEventListener('click', closeMenu);
      document.removeEventListener('contextmenu', closeMenu);
    }
  };

  setTimeout(() => {
    document.addEventListener('click', closeMenu);
    document.addEventListener('contextmenu', closeMenu);
  }, 100);
}

// LanguageTool API для проверки грамматики через IPC
async function checkGrammar(text: string, language: 'ru' | 'en' = 'ru'): Promise<GrammarError[]> {
  try {
    // Проверяем входные данные
    if (!text || text.trim().length === 0) {
      console.log('[Grammar] Empty text, skipping check');
      return [];
    }
    
    console.log('[Grammar] Checking text:', { length: text.length, preview: text.slice(0, 50) + '...' });
    
    // Используем безопасный IPC вызов через main process
    const result = await (window as any).api.checkGrammarLanguageTool(text, language);
    
    console.log('[Grammar] IPC result:', { success: result?.success, dataLength: result?.data?.length, error: result?.error });
    
    if (result && result.success && Array.isArray(result.data)) {
      // Если API не нашли ошибок, попробуем оффлайн проверку
      if (result.data.length === 0 && text.length < 1000) {
        console.log('[Grammar] API returned 0 results, trying offline fallback');
        const offlineErrors = combineSpellAndGrammar(text, language);
        const fallbackResults = offlineErrors.map(error => ({
          offset: error.position,
          length: error.length,
          message: `Оффлайн проверка: ${error.word}`,
          suggestions: error.suggestions,
          type: 'spelling' as const,
        }));
        console.log('[Grammar] Offline results:', fallbackResults.length);
        return fallbackResults;
      }
      return result.data;
    } else {
      throw new Error(result?.error || 'Grammar check failed');
    }
  } catch (error) {
    console.warn('[Grammar] LanguageTool API failed, using offline fallback:', error);
    
    // Fallback к оффлайн проверке
    const offlineErrors = combineSpellAndGrammar(text, language);
    return offlineErrors.map(error => ({
      offset: error.position,
      length: error.length,
      message: `Возможная ошибка: "${error.word}"`,
      suggestions: error.suggestions,
      type: 'spelling' as const,
    }));
  }
}

// Fallback: Яндекс.Спеллер для русского языка через IPC
async function checkSpellingYandex(text: string): Promise<GrammarError[]> {
  try {
    // Проверяем входные данные
    if (!text || text.trim().length === 0) {
      console.log('[Spelling] Empty text, skipping Yandex check');
      return [];
    }
    
    console.log('[Spelling] Checking with Yandex:', { length: text.length });
    
    const result = await (window as any).api.checkSpellingYandex(text);
    
    console.log('[Spelling] Yandex result:', { success: result?.success, dataLength: result?.data?.length, error: result?.error });
    
    if (result && result.success && Array.isArray(result.data)) {
      return result.data;
    } else {
      throw new Error(result?.error || 'Yandex Speller failed');
    }
  } catch (error) {
    console.warn('[Grammar] Yandex Speller failed:', error);
    return [];
  }
}

export const GrammarExtension = Extension.create({
  name: 'grammar',

  addOptions() {
    return {
      enabled: true,
      language: 'ru' as 'ru' | 'en',
      debounceMs: 3000,
      useYandexFallback: true,
      minTextLength: 10,
      maxTextLength: 5000,
      autoCheck: true, // Автоматическая проверка при печати
    };
  },

  onCreate() {
    console.log('[Grammar] Extension created with options:', this.options);
  },

  addProseMirrorPlugins() {
    const options = this.options;
    console.log('[Grammar] Creating ProseMirror plugins with options:', options);
    let timeoutId: NodeJS.Timeout | null = null;
    let lastCheckedText = '';
    let lastCheckTime = 0;
    const CHECK_COOLDOWN = 500; // Уменьшили с 2000 до 500мс

    return [
      new Plugin({
        key: new PluginKey('grammar'),
        state: {
          init() {
            return DecorationSet.empty;
          },
          apply(tr, decorationSet, oldState, newState) {
            console.log('[Grammar] apply called, enabled:', options.enabled, 'docChanged:', tr.docChanged);
            
            if (!options.enabled) {
              console.log('[Grammar] Extension disabled, returning empty decorations');
              return DecorationSet.empty;
            }

            // Получаем декорации из мета-данных транзакции
            const newDecorations = tr.getMeta('grammarDecorations');
            if (newDecorations) {
              console.log('[Grammar] Applying new decorations from meta, count:', newDecorations.find().length);
              return newDecorations;
            }

            // ВАЖНО: Сбрасываем декорации при изменении документа
            // Это предотвращает "застревание" старых подчеркиваний
            if (tr.docChanged) {
              console.log('[Grammar] Document changed, clearing old decorations');
              return DecorationSet.empty; // Возвращаем пустой набор, новые декорации будут созданы позже
            }

            return decorationSet;
          }
        },
        props: {
          decorations(state) {
            return this.getState(state);
          }
        },
        view(editorView) {
          // Listen for manual grammar check events
          const handleManualCheck = () => {
            console.log('[Grammar] Manual check triggered');
            checkGrammarAsync();
          };

          // Subscribe to manual check events
          let unsubscribe: (() => void) | undefined;
          try {
            unsubscribe = subscribe(EVENTS.GRAMMAR_MANUAL_CHECK, handleManualCheck);
          } catch (e) {
            console.warn('[Grammar] Failed to subscribe to manual check events:', e);
          }

          // Функция для асинхронной проверки грамматики
          const checkGrammarAsync = async () => {
            const text = editorView.state.doc.textContent;
            const currentTime = Date.now();
            
            console.log('[Grammar] checkGrammarAsync called with text length:', text.length);
            // console.log('[Grammar] Text preview:', text.slice(0, 100)); // Убираем для производительности
            console.log('[Grammar] Options enabled:', options.enabled);
            console.log('[Grammar] Options autoCheck:', options.autoCheck);
            
            // Проверки оптимизации
            if (!text.trim()) {
              console.log('[Grammar] Empty text, clearing decorations');
              // Очищаем декорации для пустого текста
              const emptyTr = editorView.state.tr.setMeta('grammarDecorations', DecorationSet.empty);
              editorView.dispatch(emptyTr);
              return;
            }
            if (text.length < options.minTextLength) {
              console.log('[Grammar] Text too short, clearing decorations');
              // Очищаем декорации для короткого текста
              const emptyTr = editorView.state.tr.setMeta('grammarDecorations', DecorationSet.empty);
              editorView.dispatch(emptyTr);
              return;
            }
            if (text.length > options.maxTextLength) {
              console.log('[Grammar] Text too long, skipping check');
              return;
            }
            if (text === lastCheckedText) {
              console.log('[Grammar] Text unchanged, skipping check');
              return;
            }
            if (currentTime - lastCheckTime < CHECK_COOLDOWN) {
              console.log('[Grammar] Check cooldown active, skipping');
              return;
            }

            lastCheckedText = text;
            lastCheckTime = currentTime;

            console.log('[Grammar] Processing text for decorations:', text.slice(0, 100));

            try {
              let errors: GrammarError[] = [];
              
              // ВРЕМЕННО: всегда используем оффлайн проверку для отладки
              console.log('[Grammar] Using offline fallback for testing');
              const offlineErrors = combineSpellAndGrammar(text, options.language);
              
              // Ограничиваем количество ошибок для производительности
              const limitedErrors = offlineErrors.slice(0, 20); // Максимум 20 ошибок
              
              errors = limitedErrors.map(error => ({
                offset: error.position,
                length: error.length,
                message: `Возможная ошибка: "${error.word}"`,
                suggestions: error.suggestions,
                type: 'spelling' as const,
              }));
              
              console.log('[Grammar] Found errors (limited):', errors.length, 'out of', offlineErrors.length);

              // Создаем декорации для ошибок - ОПТИМИЗИРОВАННАЯ ВЕРСИЯ
              const decorations: Decoration[] = [];

              console.log('[Grammar] Starting optimized decoration creation for', errors.length, 'errors');

              // Более эффективный подход: работаем напрямую с позициями ошибок
              errors.slice(0, 10).forEach((error, index) => { // Лимит на 10 ошибок
                const from = error.offset;
                const to = error.offset + error.length;
                
                // Проверяем что позиции валидны
                if (from >= 0 && to <= text.length && from < to) {
                  console.log('[Grammar] Creating decoration for error:', {
                    word: text.slice(from, to),
                    from,
                    to,
                    type: error.type
                  });
                  
                  decorations.push(
                    Decoration.inline(from, to, {
                      class: error.type === 'spelling' ? 'grammar-spelling-error' : 'grammar-grammar-error',
                      title: `${error.message}${error.suggestions.length > 0 ? `\nПредложения: ${error.suggestions.slice(0, 3).join(', ')}` : ''}`,
                      'data-word': text.slice(from, to),
                      'data-suggestions': JSON.stringify(error.suggestions),
                      'data-error-type': error.type,
                      'data-from': from.toString(),
                      'data-to': to.toString(),
                    })
                  );
                } else {
                  console.warn('[Grammar] Invalid decoration positions:', { from, to, textLength: text.length });
                }
              });

              console.log('[Grammar] Total decorations created:', decorations.length);
              
              // Обновляем декорации через новую транзакцию
              console.log('[Grammar] Applying decorations to view');
              const newTr = editorView.state.tr.setMeta('grammarDecorations', DecorationSet.create(editorView.state.doc, decorations));
              editorView.dispatch(newTr);
              
            } catch (error) {
              console.warn('[Grammar] Error during grammar check:', error);
            }
          };

          // Обработчик изменений документа
          const handleUpdate = () => {
            console.log('[Grammar] handleUpdate called, autoCheck:', options.autoCheck);
            // Проверяем только если включена автопроверка
            if (!options.autoCheck) {
              console.log('[Grammar] AutoCheck disabled, skipping');
              return;
            }
            
            console.log('[Grammar] Scheduling grammar check with debounce:', options.debounceMs);
            if (timeoutId) {
              clearTimeout(timeoutId);
            }
            timeoutId = setTimeout(checkGrammarAsync, options.debounceMs);
          };

          // Инициальная проверка только если включена автопроверка
          if (options.autoCheck) {
            console.log('[Grammar] Scheduling initial check');
            setTimeout(checkGrammarAsync, 100);
          }

          return {
            update: handleUpdate,
            destroy() {
              if (timeoutId) {
                clearTimeout(timeoutId);
              }
              if (unsubscribe) {
                unsubscribe();
              }
            }
          };
        }
      })
    ];
  }
});

export default GrammarExtension;
// === Простое и быстрое грамматическое расширение ===
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import './simpleGrammar.css';

// Простой словарь ошибок
const ERRORS: Record<string, string[]> = {
  'хачу': ['хочу'],
  'хотчу': ['хочу'],
  'чясто': ['часто'],
  'кросивый': ['красивый'],
  'йолка': ['ёлка'],
  'придти': ['прийти'],
  'ложить': ['класть'],
  'ихний': ['их'],
  'евоный': ['его'],
  'компьютор': ['компьютер'],
  'интернэт': ['интернет'],
  'професия': ['профессия'],
  'дивушка': ['девушка'],
  'девачка': ['девочка'],
  'мальчег': ['мальчик'],
  'спосибо': ['спасибо'],
  'извени': ['извини'],
  'лутше': ['лучше'],
  'кагда': ['когда'],
  'што': ['что'],
  'чё': ['что'],
  'ваще': ['вообще'],
  'токо': ['только'],
  'щас': ['сейчас'],
  'оч': ['очень'],
  'норм': ['нормально'],
  'крч': ['короче'],
  'прив': ['привет'],
  'пока': ['пока'],
  'здарова': ['здравствуй'],
  'превед': ['привет']
};

// Создание контекстного меню
function createGrammarMenu(word: string, suggestions: string[], from: number, to: number, view: any) {
  const menu = document.createElement('div');
  menu.className = 'grammar-menu';
  menu.style.cssText = `
    position: fixed;
    background: white;
    border: 1px solid #ccc;
    border-radius: 4px;
    padding: 4px 0;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    z-index: 1000;
    font-size: 13px;
    min-width: 120px;
  `;
  
  suggestions.forEach(suggestion => {
    const item = document.createElement('div');
    item.textContent = suggestion;
    item.style.cssText = `
      padding: 4px 12px;
      cursor: pointer;
      background: white;
    `;
    
    item.addEventListener('mouseenter', () => {
      item.style.background = '#007acc';
      item.style.color = 'white';
    });
    
    item.addEventListener('mouseleave', () => {
      item.style.background = 'white';
      item.style.color = 'black';
    });
    
    item.addEventListener('click', () => {
      const tr = view.state.tr.replaceWith(from, to, view.state.schema.text(suggestion));
      view.dispatch(tr);
      document.body.removeChild(menu);
    });
    
    menu.appendChild(item);
  });
  
  document.body.appendChild(menu);
  
  // Закрываем меню при клике вне его
  const closeMenu = () => {
    if (document.body.contains(menu)) {
      document.body.removeChild(menu);
    }
    document.removeEventListener('click', closeMenu);
  };
  
  setTimeout(() => document.addEventListener('click', closeMenu), 100);
  
  return menu;
}

export const SimpleGrammarExtension = Extension.create({
  name: 'simpleGrammar',

  addOptions() {
    return {
      enabled: true,
      debounce: 800,
    };
  },

  onCreate() {
    console.log('[SimpleGrammarExtension] Extension created with options:', this.options);
  },

  addProseMirrorPlugins() {
    const options = this.options;
    let timeout: NodeJS.Timeout | null = null;
    let lastText = '';

    console.log('[SimpleGrammarExtension] Adding ProseMirror plugins with options:', options);

    return [
      new Plugin({
        key: new PluginKey('simpleGrammar'),
        
        state: {
          init() {
            console.log('[SimpleGrammarExtension] Plugin state initialized');
            return DecorationSet.empty;
          },
          
          apply(tr, decorationSet) {
            if (!options.enabled) return DecorationSet.empty;
            
            const newDecorations = tr.getMeta('grammarDecorations');
            if (newDecorations) {
              return newDecorations;
            }
            
            if (tr.docChanged) {
              return DecorationSet.empty;
            }
            
            return decorationSet;
          }
        },
        
        props: {
          decorations(state) {
            return this.getState(state);
          },
          
          handleClick(view, pos, event) {
            const decorations = this.getState(view.state);
            if (!decorations) return false;
            
            const found = decorations.find(pos, pos + 1);
            
            if (found.length > 0) {
              const dec = found[0];
              const spec = dec.spec;
              
              if (spec['data-suggestions']) {
                event.preventDefault();
                const word = spec['data-word'];
                const suggestions = JSON.parse(spec['data-suggestions']);
                const from = parseInt(spec['data-from']);
                const to = parseInt(spec['data-to']);
                
                const menu = createGrammarMenu(word, suggestions, from, to, view);
                menu.style.left = event.clientX + 'px';
                menu.style.top = event.clientY + 'px';
                
                return true;
              }
            }
            
            return false;
          }
        },
        
        view(editorView) {
          console.log('[SimpleGrammarExtension] View created for editor');
          
          const checkSpelling = () => {
            console.log('[SimpleGrammarExtension] checkSpelling called, enabled:', options.enabled);
            if (!options.enabled) return;
            
            const { state } = editorView;
            const doc = state.doc;
            const currentText = doc.textContent;
            
            // Не проверяем, если текст не изменился
            if (currentText === lastText) {
              console.log('[SimpleGrammarExtension] Text unchanged, skipping check');
              return;
            }
            lastText = currentText;
            
            if (!doc || currentText.length < 3) {
              const tr = state.tr.setMeta('grammarDecorations', DecorationSet.empty);
              editorView.dispatch(tr);
              return;
            }
            
            const decorations: Decoration[] = [];
            
            // Правильный обход документа с учётом позиций ProseMirror
            doc.descendants((node, pos) => {
              if (node.isText && node.text) {
                const text = node.text;
                console.log('Checking text node:', text, 'at pos:', pos);
                
                // ПРАВИЛЬНОЕ регулярное выражение для русского текста
                const wordRegex = /[а-яёА-ЯЁ]+/gi;
                let match;
                
                while ((match = wordRegex.exec(text)) !== null) {
                  const word = match[0];
                  const lowerWord = word.toLowerCase();
                  const startPos = pos + match.index;
                  const endPos = startPos + word.length;
                  
                  console.log('Found word:', word, 'lowercase:', lowerWord, 'pos:', startPos, '-', endPos);
                  console.log('ERRORS keys:', Object.keys(ERRORS));
                  console.log('Checking if', lowerWord, 'is in ERRORS:', ERRORS.hasOwnProperty(lowerWord));
                  console.log('Direct check ERRORS[lowerWord]:', ERRORS[lowerWord]);
                  console.log('Type of lowerWord:', typeof lowerWord);
                  console.log('lowerWord length:', lowerWord.length);
                  console.log('First char code:', lowerWord.charCodeAt(0));
                  
                  if (ERRORS[lowerWord]) {
                    console.log('FOUND ERROR:', word, 'at ProseMirror pos:', startPos, '-', endPos);
                    
                    decorations.push(
                      Decoration.inline(startPos, endPos, {
                        class: 'grammar-spelling-error',
                        style: 'background-color: yellow !important; text-decoration: underline wavy red !important;',
                        title: `Предлагаем: ${ERRORS[lowerWord].join(', ')}`,
                        'data-word': word,
                        'data-suggestions': JSON.stringify(ERRORS[lowerWord]),
                        'data-from': startPos.toString(),
                        'data-to': endPos.toString(),
                      })
                    );
                  } else {
                    console.log('Word', lowerWord, 'not found in errors dictionary');
                  }
                }
              }
              return true;
            });
            
            console.log('Created decorations:', decorations.length);
            const decorationSet = DecorationSet.create(doc, decorations);
            const tr = state.tr.setMeta('grammarDecorations', decorationSet);
            editorView.dispatch(tr);
          };
          
          const scheduleCheck = () => {
            if (timeout) clearTimeout(timeout);
            timeout = setTimeout(checkSpelling, options.debounce);
          };
          
          const handleUpdate = (viewUpdate: any) => {
            // ИСПРАВЛЕНО: проверяем только если документ изменился
            if (viewUpdate.docChanged) {
              scheduleCheck();
            }
          };
          
          // Первоначальная проверка
          setTimeout(checkSpelling, 100);
          
          return {
            update: handleUpdate,
            destroy() {
              if (timeout) clearTimeout(timeout);
            }
          };
        }
      })
    ];
  }
});

export default SimpleGrammarExtension;
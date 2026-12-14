import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { subscribe, EVENTS } from '../utils/eventBus';
import { proofreadingText, issueRange, localGrammarIssues, type GrammarIssue, type GrammarStatus } from './proofreading';
import './grammarDecorations.css';

const key = new PluginKey<DecorationSet>('proofreading');

export const ProofreadingExtension = Extension.create<{
  enabled: boolean; language: 'ru' | 'en'; autoCheck: boolean; onStatus: (status: GrammarStatus) => void;
}>({
  name: 'proofreading',
  addOptions: () => ({ enabled: true, language: 'ru', autoCheck: false, onStatus: () => {} }),
  addProseMirrorPlugins() {
    const options = this.options;
    const editor = this.editor;
    let request = 0;
    let destroyed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closeMenu = () => {};
    return [new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, value) => tr.getMeta(key) ?? (tr.docChanged ? DecorationSet.empty : value),
      },
      props: {
        decorations: state => key.getState(state),
        handleDOMEvents: {
          contextmenu(view, event) {
            const element = (event.target as HTMLElement).closest<HTMLElement>('.proofreading-issue');
            if (!element) return false;
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
            const from = Number(element.dataset.from), to = Number(element.dataset.to);
            const menu = document.createElement('div');
            menu.className = 'grammar-context-menu';
            menu.setAttribute('role', 'menu');
            Object.assign(menu.style, { position: 'fixed', left: Math.min(event.clientX, window.innerWidth - 260) + 'px',
              top: Math.min(event.clientY, window.innerHeight - 200) + 'px', zIndex: '10000', padding: '8px',
              background: 'var(--panel-bg)', color: 'var(--text-color)', border: '1px solid var(--panel-border)', borderRadius: '6px', maxWidth: '250px' });
            const description = document.createElement('div');
            description.textContent = element.title;
            menu.appendChild(description);
            const originalDoc = view.state.doc;
            for (const suggestion of JSON.parse(element.dataset.suggestions || '[]').slice(0, 8)) {
              const button = document.createElement('button');
              button.type = 'button'; button.setAttribute('role', 'menuitem'); button.textContent = suggestion;
              button.style.display = 'block';
              button.onclick = () => {
                if (view.state.doc === originalDoc) view.dispatch(view.state.tr.insertText(suggestion, from, to).scrollIntoView());
                closeMenu(); view.focus();
              };
              menu.appendChild(button);
            }
            const outside = (e: Event) => { if (!menu.contains(e.target as Node)) closeMenu(); };
            const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMenu(); };
            closeMenu = () => { menu.remove(); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
            document.body.appendChild(menu);
            document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
            return true;
          },
        },
      },
      view(view) {
        // Loading a scene recreates plugin views when the undo history is reset.
        destroyed = false;
        const check = async (online: boolean) => {
          if (!options.enabled || destroyed || !editor.isEditable) return;
          const currentRequest = ++request;
          const doc = view.state.doc;
          const selection = online && !view.state.selection.empty ? view.state.selection : undefined;
          const { text, positions } = proofreadingText(doc, selection);
          options.onStatus({ state: 'checking' });
          try {
            let issues: GrammarIssue[] = [];
            if (text.trim()) {
              if (online) {
                if (new TextEncoder().encode(text).length > 20000) throw new Error('Выделите фрагмент до 20 КБ для онлайн-проверки / Select a passage up to 20 KB');
                const response = await window.api.checkGrammarLanguageTool(text, options.language);
                if (!response.success) throw new Error(response.error || 'LanguageTool unavailable');
                issues = response.data || [];
              } else issues = localGrammarIssues(text);
            }
            if (destroyed || currentRequest !== request || view.state.doc !== doc) return;
            const decorations = issues.flatMap(issue => {
              const range = issueRange(issue, positions);
              return range ? [Decoration.inline(range.from, range.to, {
                class: 'proofreading-issue ' + (issue.type === 'spelling' ? 'grammar-spelling-error' : 'grammar-grammar-error'),
                title: issue.message, 'data-from': String(range.from), 'data-to': String(range.to),
                'data-suggestions': JSON.stringify(issue.suggestions || []),
              })] : [];
            });
            view.dispatch(view.state.tr.setMeta(key, DecorationSet.create(doc, decorations)));
            options.onStatus({ state: 'done', count: decorations.length });
          } catch (error) {
            if (!destroyed && currentRequest === request && view.state.doc === doc) {
              options.onStatus({ state: 'error', message: error instanceof Error ? error.message : String(error) });
            }
          }
        };
        const unsubscribe = subscribe(EVENTS.GRAMMAR_MANUAL_CHECK, () => { void check(true); });
        return {
          update(updated, previous) {
            if (updated.state.doc === previous.doc) return;
            request++; closeMenu();
            if (timer) clearTimeout(timer);
            options.onStatus({ state: 'idle' });
            if (options.enabled && options.autoCheck) timer = setTimeout(() => { void check(false); }, 3000);
          },
          destroy() { destroyed = true; request++; if (timer) clearTimeout(timer); closeMenu(); unsubscribe(); },
        };
      },
    })];
  },
});

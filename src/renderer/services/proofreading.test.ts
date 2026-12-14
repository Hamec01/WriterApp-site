import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { proofreadingText, issueRange, localGrammarIssues } from './proofreading';
import { ProofreadingExtension } from './proofreadingExtension';
import { emit, EVENTS } from '../utils/eventBus';
import { setSceneContent } from './sceneEditor';

let editor: Editor;
afterEach(() => editor?.destroy());

describe('proofreading', () => {
  it('maps UTF-16 offsets across paragraphs, inline formatting and emoji', () => {
    editor = new Editor({ extensions: [StarterKit], content: '<p>Hello <strong>dragon</strong></p><p>😀 ошибка</p>' });
    const { text, positions } = proofreadingText(editor.state.doc);
    expect(text).toBe('Hello dragon\n😀 ошибка');
    const offset = text.indexOf('ошибка');
    const range = issueRange({ offset, length: 6, message: '', suggestions: [], type: 'spelling' }, positions)!;
    expect(editor.state.doc.textBetween(range.from, range.to)).toBe('ошибка');
    expect(proofreadingText(editor.state.doc, range).text).toBe('ошибка');
  });

  it('applies manual results and replaces the exact marked passage from the menu', async () => {
    window.api = { checkGrammarLanguageTool: vi.fn().mockResolvedValue({ success: true, data: [
      { offset: 2, length: 4, message: 'Исправьте слово', suggestions: ['хочу'], type: 'spelling' },
    ] }) } as any;
    const statuses = vi.fn();
    editor = new Editor({ element: document.createElement('div'), extensions: [StarterKit, ProofreadingExtension.configure({ onStatus: statuses })], content: '<p>Я <strong>хачу</strong> писать.</p>' });
    setSceneContent(editor, '<p>Я <strong>хачу</strong> писать.</p>');
    emit(EVENTS.GRAMMAR_MANUAL_CHECK);
    await vi.waitFor(() => expect(statuses).toHaveBeenLastCalledWith({ state: 'done', count: 1 }));
    expect(editor.view.dom.querySelector('.proofreading-issue')?.textContent).toBe('хачу');
    expect(window.api.checkGrammarLanguageTool).toHaveBeenCalledWith('Я хачу писать.', 'ru');
    editor.view.dom.querySelector('.proofreading-issue')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    (document.querySelector('[role="menuitem"]') as HTMLButtonElement).click();
    expect(editor.getHTML()).toBe('<p>Я <strong>хочу</strong> писать.</p>');
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it('ignores a delayed result after a different scene loads', async () => {
    let finish!: (value: any) => void;
    window.api = { checkGrammarLanguageTool: vi.fn().mockImplementation(() => new Promise(resolve => { finish = resolve; })) } as any;
    const statuses = vi.fn();
    editor = new Editor({ extensions: [StarterKit, ProofreadingExtension.configure({ onStatus: statuses })], content: '<p>Wrong text.</p>' });
    emit(EVENTS.GRAMMAR_MANUAL_CHECK);
    setSceneContent(editor, '<p>Another scene.</p>');
    finish({ success: true, data: [{ offset: 0, length: 5, message: 'old', suggestions: ['new'], type: 'grammar' }] });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(editor.view.dom.querySelector('.proofreading-issue')).toBeNull();
    expect(statuses).not.toHaveBeenCalledWith({ state: 'done', count: 1 });
  });

  it('shows service failures and keeps automatic local checks offline', async () => {
    window.api = { checkGrammarLanguageTool: vi.fn().mockResolvedValue({ success: false, error: 'Offline' }) } as any;
    const statuses = vi.fn();
    editor = new Editor({ extensions: [StarterKit, ProofreadingExtension.configure({ onStatus: statuses })], content: '<p>Text.</p>' });
    emit(EVENTS.GRAMMAR_MANUAL_CHECK);
    await vi.waitFor(() => expect(statuses).toHaveBeenLastCalledWith({ state: 'error', message: 'Offline' }));
    expect(localGrammarIssues('Я я пишу. The the book.')).toHaveLength(2);
  });
});

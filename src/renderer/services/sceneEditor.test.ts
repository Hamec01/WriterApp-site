import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setSceneContent } from './sceneEditor';

let editor: Editor;
afterEach(() => editor?.destroy());

describe('scene editor history', () => {
  it('cannot undo back into a previous scene, but keeps undo within the current scene', () => {
    editor = new Editor({ extensions: [StarterKit] });
    setSceneContent(editor, '<p>First scene</p>');
    editor.commands.insertContent('edited ');
    expect(editor.can().undo()).toBe(true);

    setSceneContent(editor, '<p>Second scene</p>');
    expect(editor.commands.undo()).toBe(false);
    expect(editor.getHTML()).toBe('<p>Second scene</p>');
    editor.commands.insertContent('new ');
    expect(editor.commands.undo()).toBe(true);
    expect(editor.getHTML()).toBe('<p>Second scene</p>');
  });

  it('does not report loading a scene as an edit', () => {
    const onUpdate = vi.fn();
    editor = new Editor({ extensions: [StarterKit], onUpdate });
    setSceneContent(editor, '<p>Loaded scene</p>');
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

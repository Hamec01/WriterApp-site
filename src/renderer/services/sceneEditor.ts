import type { Editor } from '@tiptap/core';
import { EditorState } from 'prosemirror-state';

/** Load a different scene without carrying over the previous scene's undo stack. */
export function setSceneContent(editor: Editor, html: string) {
  editor.commands.setContent(html, { emitUpdate: false });
  editor.view.updateState(EditorState.create({
    schema: editor.schema,
    doc: editor.state.doc,
    plugins: editor.state.plugins,
  }));
}

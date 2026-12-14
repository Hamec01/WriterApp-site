import type { Node as ProseMirrorNode } from 'prosemirror-model';

export type GrammarIssue = { offset: number; length: number; message: string; suggestions: string[]; type: 'grammar' | 'spelling' };
export type GrammarStatus = { state: 'idle' | 'checking' | 'done' | 'error'; count?: number; message?: string };

/** UTF-16 offsets sent to the checker must map to actual document positions. */
export function proofreadingText(doc: ProseMirrorNode, selection?: { from: number; to: number }) {
  let text = '';
  const positions: Array<number | null> = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock && text && !text.endsWith('\n')) { text += '\n'; positions.push(null); }
    if (node.isText) {
      for (let index = 0; index < (node.text || '').length; index++) { text += node.text![index]; positions.push(pos + index); }
    } else if (node.type.name === 'hardBreak') { text += '\n'; positions.push(pos); }
  });
  if (selection) {
    const first = positions.findIndex(pos => pos !== null && pos >= selection.from);
    let last = positions.length;
    while (last > first && (positions[last - 1] === null || positions[last - 1]! >= selection.to)) last--;
    return first < 0 ? { text: '', positions: [] } : { text: text.slice(first, last), positions: positions.slice(first, last) };
  }
  return { text, positions };
}

export function issueRange(issue: GrammarIssue, positions: Array<number | null>) {
  const from = positions[issue.offset];
  const last = positions[issue.offset + issue.length - 1];
  return typeof from === 'number' && typeof last === 'number' && issue.length > 0 ? { from, to: last + 1 } : null;
}

export function localGrammarIssues(text: string): GrammarIssue[] {
  const issues: GrammarIssue[] = [];
  for (const match of text.matchAll(/(?<!\p{L})(\p{L}+)[ \t]+\1(?!\p{L})/giu)) {
    issues.push({ offset: match.index!, length: match[0].length, suggestions: [match[1]], message: 'Повтор слова / Repeated word', type: 'grammar' });
  }
  return issues;
}

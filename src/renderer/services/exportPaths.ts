export function exportScenePath(bookName: string, filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const prefix = `${bookName}/`;
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
}

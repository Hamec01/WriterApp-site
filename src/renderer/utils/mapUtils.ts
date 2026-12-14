export function recolorPath(paths: any[], id: string, color: string) {
  return paths.map(p => (p.id === id ? { ...p, color } : p));
}

export function resizePath(paths: any[], id: string, width: number) {
  return paths.map(p => (p.id === id ? { ...p, width } : p));
}

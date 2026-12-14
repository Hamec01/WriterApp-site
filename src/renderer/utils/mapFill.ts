type Path = { id: string; points: number[]; layerId?: number; isTexture?: boolean; closed?: boolean; fill?: string; width?: number; [key: string]: any };

/** Fill the topmost closed outline containing the click, or the selected layer's base. */
export function fillMapArea(paths: Path[], point: { x: number; y: number }, layerId: number, color: string, size: { w: number; h: number }): Path[] {
  const contains = (points: number[]) => {
    let inside = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const xi = points[i], yi = points[i + 1], xj = points[j], yj = points[j + 1];
      if ((yi > point.y) !== (yj > point.y) && point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const target = [...paths].reverse().find(path => {
    if ((path.layerId ?? 2) !== layerId || path.isTexture || !Array.isArray(path.points) || path.points.length < 6) return false;
    const p = path.points;
    const closed = path.closed || Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) <= Math.max(16, (path.width || 2) * 2);
    return closed && contains(p);
  });
  if (target) return paths.map(path => path === target ? { ...path, closed: true, fill: color } : path);
  return [{ id: 'fill-' + layerId, points: [0, 0, size.w, 0, size.w, size.h, 0, size.h], layerId, closed: true, fill: color, width: 0 }, ...paths.filter(path => path.id !== 'fill-' + layerId)];
}

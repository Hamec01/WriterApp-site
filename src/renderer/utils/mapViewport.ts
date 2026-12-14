export function fitMapToViewport(viewport: { width: number; height: number }, map: { width: number; height: number }, padding = 24) {
  const scale = Math.min(
    Math.max(1, viewport.width - padding * 2) / Math.max(1, map.width),
    Math.max(1, viewport.height - padding * 2) / Math.max(1, map.height),
  );
  return { scale, x: (viewport.width - map.width * scale) / 2, y: (viewport.height - map.height * scale) / 2 };
}

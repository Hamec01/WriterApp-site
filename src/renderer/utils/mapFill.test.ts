import { describe, expect, it } from 'vitest';
import { fillMapArea } from './mapFill';

describe('map fill', () => {
  it('fills only the containing closed outline on the selected layer', () => {
    const outline = { id: 'outline', points: [10, 10, 100, 10, 100, 100, 10, 100, 10, 10], layerId: 2 };
    const other = { ...outline, id: 'other', layerId: 3 };
    const result = fillMapArea([outline, other], { x: 50, y: 50 }, 2, '#123456', { w: 4096, h: 4096 });
    expect(result[0]).toMatchObject({ fill: '#123456', closed: true });
    expect(result[1]).toBe(other);
    expect(outline).not.toHaveProperty('fill');
  });

  it('fills the base without closing open strokes, and reuses the base on recoloring', () => {
    const open = { id: 'open', points: [100, 100, 200, 100, 200, 200], layerId: 2 };
    const result = fillMapArea([open], { x: 150, y: 120 }, 2, 'red', { w: 4096, h: 4096 });
    expect(result[0]).toMatchObject({ id: 'fill-2', width: 0, fill: 'red' });
    expect(result[1]).toBe(open);
    const recolored = fillMapArea(result, { x: 500, y: 500 }, 2, 'blue', { w: 4096, h: 4096 });
    expect(recolored).toHaveLength(2);
    expect(recolored[0].fill).toBe('blue');
  });
});

import { describe, it, expect } from 'vitest';
import { recolorPath, resizePath } from './mapUtils';

describe('mapUtils', () => {
  it('recolorPath changes only target path', () => {
    const paths = [
      { id: 'p1', color: '#000', width: 2 },
      { id: 'p2', color: '#111', width: 3 },
    ];
    const out = recolorPath(paths, 'p2', '#ff0000');
    expect(out[0].color).toBe('#000');
    expect(out[1].color).toBe('#ff0000');
  });

  it('resizePath changes only target path', () => {
    const paths = [
      { id: 'p1', color: '#000', width: 2 },
      { id: 'p2', color: '#111', width: 3 },
    ];
    const out = resizePath(paths, 'p1', 10);
    expect(out[0].width).toBe(10);
    expect(out[1].width).toBe(3);
  });
});

import { describe, expect, it } from 'vitest';
import { fitMapToViewport } from './mapViewport';

describe('fit map viewport', () => {
  it('fits a complete map with margins and centers it in a wide viewport', () => {
    const view = fitMapToViewport({ width: 1200, height: 600 }, { width: 4096, height: 4096 });
    expect(view.scale * 4096).toBe(552);
    expect(view.x).toBe(324);
    expect(view.y).toBe(24);
  });
  it('also fits portrait viewports and produces finite values for a collapsed panel', () => {
    const view = fitMapToViewport({ width: 300, height: 900 }, { width: 1000, height: 500 });
    expect(view.x).toBe(24);
    expect(view.y).toBe(387);
    expect(Number.isFinite(fitMapToViewport({ width: 0, height: 0 }, { width: 0, height: 0 }).scale)).toBe(true);
  });
});

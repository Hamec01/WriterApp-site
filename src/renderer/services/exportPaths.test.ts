import { describe, expect, it } from 'vitest';
import { exportScenePath } from './exportPaths';

describe('export scene paths', () => {
  it('normalizes Windows paths without retaining the book folder', () => {
    expect(exportScenePath('My Book', 'My Book\\chapters\\Scene.html')).toBe('chapters/Scene.html');
  });
  it('keeps already relative paths and nested chapter folders', () => {
    expect(exportScenePath('Book', 'chapters/Chapter/Scene.html')).toBe('chapters/Chapter/Scene.html');
    expect(exportScenePath('Book', 'Book/chapters/Scene.html')).toBe('chapters/Scene.html');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMap, saveMap } from './mapService';

vi.mock('../utils/eventBus', () => ({ emit: vi.fn(), EVENTS: { MAP_UPDATED: 'map-updated' } }));

beforeEach(() => {
  window.api = { readJson: vi.fn() } as any;
});

describe('map persistence', () => {
  it('preserves map objects, text, textures and visibility when reading a saved map', async () => {
    const saved = {
      version: 1, canvas: { x: 12, y: 34, scale: 2 }, layers: [],
      markers: [{ id: 'm1', x: 50, y: 60 }],
      lines: [{ id: 'l1', points: [0, 0, 50, 50], textureUrl: 'data:image/png;base64,test' }],
      textElements: [{ id: 't1', text: 'City' }], layerVisibility: { markers: false },
      background: { type: 'dataUrl', src: 'data:image/png;base64,bg' },
    };
    vi.mocked(window.api.readJson).mockResolvedValue({ success: true, data: saved });
    const loaded = await loadMap('Book');
    expect(loaded).toMatchObject(saved);
  });

  it('returns an empty map only for a missing file', async () => {
    vi.mocked(window.api.readJson).mockResolvedValue({ success: false, error: 'ENOENT: file missing' });
    expect((await loadMap('New book')).layers).toEqual([]);
  });

  it('does not turn a corrupt or unreadable map into an empty map', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(window.api.readJson).mockResolvedValue({ success: false, error: 'Unexpected token: corrupt JSON' });
    await expect(loadMap('Book')).rejects.toThrow('corrupt JSON');
    log.mockRestore();
  });

  it('serializes map writes and waits for pending saves before reloading', async () => {
    let finish!: (value: any) => void;
    window.api.writeJson = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue({ success: true, data: 'ok' });
    const base = { version: 1, canvas: { x: 0, y: 0, scale: 1 }, layers: [] };
    const first = saveMap('Queued', base);
    const second = saveMap('Queued', { ...base, canvas: { x: 20, y: 30, scale: 0.5 } });
    vi.mocked(window.api.readJson).mockResolvedValue({ success: true, data: base });
    const reading = loadMap('Queued');
    await vi.waitFor(() => expect(window.api.writeJson).toHaveBeenCalledTimes(1));
    expect(window.api.readJson).not.toHaveBeenCalled();
    finish({ success: true, data: 'ok' });
    await Promise.all([first, second, reading]);
    expect(window.api.writeJson).toHaveBeenCalledTimes(2);
    expect(vi.mocked(window.api.writeJson).mock.calls[1][1].canvas.scale).toBe(0.5);
  });
});

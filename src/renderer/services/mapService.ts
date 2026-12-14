// === src/renderer/services/mapService.ts ===
// Service for loading/saving/exporting map data for a book

import { emit, EVENTS } from "../utils/eventBus";
const pendingWrites = new Map<string, Promise<void>>();

export type MapObject = {
  id: string;
  type: string; // 'point'|'label'|'region'|'path' etc.
  x: number;
  y: number;
  props?: Record<string, any>;
};

export type MapLayer = {
  id: string;
  name: string;
  visible?: boolean;
  locked?: boolean;
  objects?: MapObject[];
};

export type MapData = {
  version: number;
  canvas: { x: number; y: number; scale: number };
  background?: { type: 'asset' | 'dataUrl'; src?: string } | null;
  layers: MapLayer[];
  meta?: { createdAt?: string; updatedAt?: string };
};

const DEFAULT: MapData = {
  version: 1,
  canvas: { x: 0, y: 0, scale: 1 },
  background: null,
  layers: [],
  meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
};

function mapPath(bookName: string) {
  return `books/${bookName}/map.json`;
}

/** Load map.json for a book. If missing, returns DEFAULT (cloned). */
export async function loadMap(bookName: string): Promise<MapData> {
  try {
    await pendingWrites.get(bookName);
    const path = mapPath(bookName);
    const res = await window.api.readJson(path);
    if (!res.success) {
      if (!/ENOENT|not found/i.test(res.error || '')) throw new Error(res.error || 'Failed to read map');
      console.warn('[mapService] loadMap: readJson returned failure', res.error);
      const copy = JSON.parse(JSON.stringify(DEFAULT));
      emit(EVENTS.MAP_UPDATED, { bookName, map: copy });
      return copy;
    }

    const data = res.data as Partial<MapData>;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid map data');
    const normalized: MapData = {
      ...data,
      version: typeof data.version === 'number' ? data.version : 1,
      canvas: data.canvas ? { x: data.canvas.x || 0, y: data.canvas.y || 0, scale: data.canvas.scale || 1 } : { x: 0, y: 0, scale: 1 },
      background: data.background || null,
      layers: Array.isArray(data.layers) ? data.layers as MapLayer[] : [],
      meta: { ...(data.meta || {}), updatedAt: new Date().toISOString() },
    };

    emit(EVENTS.MAP_UPDATED, { bookName, map: normalized });
    return normalized;
  } catch (err) {
    console.error('[mapService] loadMap error:', err);
    throw err;
  }
}

/** Save map.json for a book. Emits MAP_UPDATED on success. */
export async function saveMap(bookName: string, map: MapData): Promise<void> {
  const toWrite = { ...map, meta: { ...(map.meta || {}), updatedAt: new Date().toISOString() } };
  const operation = (pendingWrites.get(bookName) || Promise.resolve()).catch(() => {}).then(async () => {
    const res = await window.api.writeJson(mapPath(bookName), toWrite);
    if (!res.success) throw new Error(res.error || 'Failed to write map.json');
    emit(EVENTS.MAP_UPDATED, { bookName, map: toWrite });
  });
  pendingWrites.set(bookName, operation);
  try {
    await operation;
  } catch (err) {
    console.error('[mapService] saveMap error:', err);
    throw err;
  } finally {
    if (pendingWrites.get(bookName) === operation) pendingWrites.delete(bookName);
  }
}

/** Save a timestamped snapshot to books/<book>/map-history/<timestamp>.json */
export async function saveMapHistory(bookName: string, map: MapData): Promise<string> {
  try {
    const dir = `books/${bookName}/map-history`;
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const file = `${dir}/map-${ts}.json`;
    // writeJson ensures parent dir exists in main.js
    const snapshot = { ...map, meta: { ...(map.meta || {}), savedAt: new Date().toISOString() } };
    const res = await window.api.writeJson(file, snapshot);
    if (!res.success) throw new Error(res.error || 'Failed to write history snapshot');
    return file;
  } catch (err) {
    console.error('[mapService] saveMapHistory error', err);
    throw err;
  }
}

/** List history files (calls main handler 'list-map-history') */
export async function listMapHistory(bookName: string): Promise<string[]> {
  try {
    const res = await window.api.invoke('list-map-history', bookName);
    if (!res || !res.success) return [];
    return Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    console.warn('[mapService] listMapHistory error', err);
    return [];
  }
}

/** Read a specific history file path (absolute/relative to books/) */
export async function readMapHistory(bookName: string, filename: string): Promise<MapData | null> {
  try {
    const res = await window.api.invoke('read-map-history', bookName, filename);
    if (!res || !res.success) return null;
    return res.data as MapData;
  } catch (err) {
    console.warn('[mapService] readMapHistory error', err);
    return null;
  }
}

/**
 * Export a dataURL (base64 PNG) of the map to the book's export folder.
 * Returns the path where the asset was saved (relative to books/<book>/export) when available.
 */
export async function exportMapPNG(bookName: string, dataUrl: string, filename?: string): Promise<string | null> {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:')) throw new Error('Invalid dataUrl');
    const [, metaAndData] = dataUrl.split(',');
    if (!metaAndData) throw new Error('Malformed dataUrl');

    const base64 = metaAndData;
    const name = filename || `map-${Date.now()}.png`;

    // Use preload saveAsset helper which saves base64 under book's assets or export
    const res = await window.api.saveAsset(bookName, `export/${name}`, base64);
    if (!res.success) {
      console.warn('[mapService] exportMapPNG: saveAsset failed', res.error);
      return null;
    }
    // res.data may contain saved path
    return res.data || null;
  } catch (err) {
    console.error('[mapService] exportMapPNG error:', err);
    throw err;
  }
}

/** Path for map settings file (stored under books/<book>/map/mapSettings.json) */
function mapSettingsPath(bookName: string) {
  return `books/${bookName}/map/mapSettings.json`;
}

export type MapSettings = {
  showTooltips?: boolean;
  autoSave?: boolean;
  backgroundOpacity?: number;
  [k: string]: any;
};

// add tooltipSize to default MapSettings type (optional)
export type MapSettingsExtended = MapSettings & { tooltipSize?: 'small'|'normal'|'large' | number };

/** Load map settings for a book. Returns defaults when missing. */
export async function loadMapSettings(bookName: string): Promise<MapSettings> {
  try {
    const p = mapSettingsPath(bookName);
    const res = await window.api.readJson(p);
    if (!res.success) {
      return { showTooltips: true, autoSave: true, backgroundOpacity: 1, tooltipSize: 'normal' } as MapSettingsExtended;
    }
    return { showTooltips: res.data.showTooltips ?? true, autoSave: res.data.autoSave ?? true, backgroundOpacity: res.data.backgroundOpacity ?? 1, ...(res.data || {}) };
  } catch (err) {
    console.warn('[mapService] loadMapSettings failed', err);
    return { showTooltips: true, autoSave: true, backgroundOpacity: 1, tooltipSize: 'normal' } as MapSettingsExtended;
  }
}

/** Save map settings for a book. */
export async function saveMapSettings(bookName: string, settings: MapSettings): Promise<void> {
  try {
    const p = mapSettingsPath(bookName);
    const res = await window.api.writeJson(p, settings);
    if (!res.success) throw new Error(res.error || 'Failed to write map settings');
  } catch (err) {
    console.warn('[mapService] saveMapSettings failed', err);
    throw err;
  }
}

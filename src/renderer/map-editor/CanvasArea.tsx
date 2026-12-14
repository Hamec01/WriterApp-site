import React, { useEffect, useRef, useState } from 'react';
import { Stage, Layer, Line, Circle, Text, Group, Image as KonvaImage } from 'react-konva';
import { subscribe, EVENTS, emit } from '../utils/eventBus';
import { saveMap, loadMap, loadMapSettings, MapData, MapLayer } from '../services/mapService';
import { getKB } from '../services/knowledgeService';
import { showToast } from '../components/Toast';

type Tool = 'draw' | 'marker' | 'text' | 'select' | 'erase' | 'pan';

// normalize color strings: expand 3-digit hex (#abc) to 6-digit (#aabbcc)
function normalizeColor(c?: string | null) {
  if (!c) return undefined;
  const s = String(c).trim();
  const m = /^#([0-9a-fA-F]{3})$/.exec(s);
  if (m) {
    const a = m[1];
    return '#' + a[0] + a[0] + a[1] + a[1] + a[2] + a[2];
  }
  return s;
}

function genId(prefix = 'id') { return `${prefix}-${Date.now()}-${Math.floor(Math.random()*1000)}`; }

export default function CanvasArea({ bookName }: { bookName?: string | null }) {
  const stageRef = useRef<any>(null);
  const [tool, setTool] = useState<Tool>('draw');
  const [strokeColor, setStrokeColor] = useState('#000');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [markerColor, setMarkerColor] = useState('#33aaff');
  const [markerSize, setMarkerSize] = useState(10);

  // Map model: single active layer for now
  const [layers, setLayers] = useState<MapLayer[]>(() => [{ id: 'draw', name: 'Draw', visible: true, locked: false, objects: [] }]);
  const [background, setBackground] = useState<MapData['background'] | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // context menu state
  const [contextMenu, setContextMenu] = useState<{ visible: boolean; x: number; y: number; targetId?: string | null }>({ visible: false, x: 0, y: 0, targetId: null });

  // text edit overlay
  const [textEdit, setTextEdit] = useState<{ visible: boolean; id?: string | null; x?: number; y?: number; value?: string }>({ visible: false });
  // stage transform state
  const [stageScale, setStageScale] = useState<number>(1);
  const [stagePos, setStagePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // tooltip state
  const [tooltip, setTooltip] = useState<{ visible: boolean; x: number; y: number; title?: string; desc?: string }>({ visible: false, x: 0, y: 0 });

  const minScale = 0.5;
  const maxScale = 3;

  // map settings state (loaded from mapSettings.json)
  const [mapSettings, setMapSettings] = useState<{ showTooltips?: boolean; tooltipSize?: number | string; autoSave?: boolean; autoSaveInterval?: number }>({ showTooltips: true, tooltipSize: 240, autoSave: true, autoSaveInterval: 12 });

  // temporary drawing points
  const drawingRef = useRef<number[] | null>(null);

  // history for undo/redo
  const undoStack = useRef<any[]>([]);
  const redoStack = useRef<any[]>([]);

  // pan mode state (hold space)
  const panning = useRef(false);

  // middle mouse button panning state
  const middleButtonPanning = useRef<{ active: boolean; startX: number; startY: number; startPosX: number; startPosY: number }>({ active: false, startX: 0, startY: 0, startPosX: 0, startPosY: 0 });

  // autosave timer
  const autosaveRef = useRef<any>(null);

  // load existing map if bookName provided
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!bookName) return;
      try {
        const data = await loadMap(bookName);
        if (!mounted) return;
        setBackground(data.background || null);
        if (Array.isArray(data.layers) && data.layers.length) setLayers(data.layers as MapLayer[]);
        // restore canvas transform
        if (data.canvas) { setStagePos({ x: data.canvas.x || 0, y: data.canvas.y || 0 }); setStageScale(data.canvas.scale || 1); }
      } catch (e) { console.warn('[CanvasArea] loadMap failed', e); }
    })();
    return () => { mounted = false; };
  }, [bookName]);

  // load map settings (tooltips etc)
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!bookName) return;
      try {
        const s = await loadMapSettings(bookName);
        if (!mounted) return;
        const tooltipSizeVal = typeof s.tooltipSize === 'number' ? s.tooltipSize : (s.tooltipSize === 'small' ? 160 : s.tooltipSize === 'large' ? 320 : 240);
        const next = { showTooltips: s.showTooltips ?? true, tooltipSize: tooltipSizeVal, autoSave: s.autoSave ?? true, autoSaveInterval: (s as any).autoSaveInterval ?? 12 };
        setMapSettings(next);
        if (s.showTooltips === false) setTooltip((t) => ({ ...t, visible: false }));
      } catch (err) { /* ignore */ }
    })();
    return () => { mounted = false; };
  }, [bookName]);

  // load background image when background data changes
  useEffect(() => {
    if (!background || background.type !== 'dataUrl' || !background.src) {
      setBgImage(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      setBgImage(img);
      console.debug('[CanvasArea] background image loaded', img.width, 'x', img.height);
    };
    img.onerror = () => {
      console.warn('[CanvasArea] failed to load background image');
      setBgImage(null);
    };
    img.src = background.src;
  }, [background]);

  // subscribe toolbar events
  useEffect(() => {
    const unsubTool = subscribe(EVENTS.MAP_TOOL_CHANGE, (e: any) => { if (e.detail?.mode) setTool(e.detail.mode); });
    const unsubSettings = subscribe('map-tool-settings', (e: any) => {
      const d = e.detail || {};
      if (d.drawColor) setStrokeColor(d.drawColor);
      if (typeof d.drawWidth === 'number') setStrokeWidth(Number(d.drawWidth));
      if (d.markerColor) setMarkerColor(d.markerColor);
      if (typeof d.markerSize === 'number') setMarkerSize(Number(d.markerSize));
    });
    const unsubAction = subscribe('map-tool-action', (e:any) => {
      const a = e.detail?.action;
      if (a === 'undo') doUndo();
      if (a === 'redo') doRedo();
      if (a === 'clear') doClear();
    });
    return () => { unsubTool(); unsubSettings(); unsubAction(); };
  }, []);

  // handle background upload
  useEffect(() => {
    const unsubBg = subscribe('map-background-data', (e: any) => {
      try {
        const dataUrl = e.detail?.dataUrl;
        console.debug('[CanvasArea] map-background-data received', !!dataUrl);
        if (!dataUrl) return;
        setBackground({ type: 'dataUrl', src: dataUrl });
        // persist to map.json if bookName is provided
        if (bookName) {
          (async () => {
            try {
              const map = await loadMap(bookName);
              map.background = { type: 'dataUrl', src: dataUrl };
              await saveMap(bookName, map);
              console.debug('[CanvasArea] background saved');
            } catch (err) { console.warn('[CanvasArea] Failed to save background', err); }
          })();
        }
      } catch (_) {}
    });

    const unsubReset = subscribe('map-reset-view', () => {
      try {
        console.debug('[CanvasArea] reset-view triggered');
        setStageScale(1);
        setStagePos({ x: 0, y: 0 });
      } catch (_) {}
    });

    const unsubClear = subscribe('map-clear-map', () => {
      try {
        console.debug('[CanvasArea] clear-map triggered');
        setBackground(null);
        setLayers([{ id: 'draw', name: 'Draw', visible: true, locked: false, objects: [] }]);
        setSelectedIds([]);
        setStageScale(1);
        setStagePos({ x: 0, y: 0 });
        // persist
        if (bookName) {
          (async () => {
            try {
              const map: MapData = { version: 1, canvas: { x: 0, y: 0, scale: 1 }, background: null, layers: [{ id: 'draw', name: 'Draw', visible: true, locked: false, objects: [] }], meta: { updatedAt: new Date().toISOString() } };
              await saveMap(bookName, map);
            } catch (err) { console.warn('[CanvasArea] Failed to clear map', err); }
          })();
        }
      } catch (_) {}
    });

    return () => { unsubBg(); unsubReset(); unsubClear(); };
  }, [bookName]);

  // keyboard handlers for space (pan) and undo/redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // pan by holding Space
      if (e.code === 'Space') { panning.current = true; }
      // undo/redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase()==='z'))) { e.preventDefault(); doRedo(); }
      // escape: clear UI overlays
      if (e.key === 'Escape') { clearSelection(); setTooltip((t)=>({ ...t, visible: false })); setContextMenu({ visible: false, x:0, y:0, targetId: null }); setTextEdit({ visible: false }); }
      // Ctrl+0 -> reset view
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); setStageScale(1); setStagePos({ x: 0, y: 0 }); }
      // Ctrl+F -> fit to view
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); fitToView(); }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') panning.current = false; };
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, []);

  // autosave controlled by mapSettings (autoSave + interval)
  useEffect(() => {
    if (!bookName) return;
    // clear existing timer first
    if (autosaveRef.current) { clearInterval(autosaveRef.current); autosaveRef.current = null; }
    if (!mapSettings.autoSave) return;
    const intervalMs = (mapSettings.autoSaveInterval || 12) * 1000;
    autosaveRef.current = setInterval(async () => {
      try {
        const map: MapData = { version: 1, canvas: { x: stagePos.x, y: stagePos.y, scale: stageScale }, background, layers, meta: { updatedAt: new Date().toISOString() } };
        await saveMap(bookName, map);
        // console.log('[CanvasArea] autosaved map');
      } catch (err) { console.warn('[CanvasArea] autosave failed', err); }
    }, intervalMs);
    return () => { if (autosaveRef.current) clearInterval(autosaveRef.current); };
  }, [bookName, background, layers, stagePos.x, stagePos.y, stageScale, mapSettings.autoSave, mapSettings.autoSaveInterval]);

  // listen for settings changes emitted by UI
  useEffect(() => {
    const unsub = subscribe('map-settings-changed', (e:any) => {
      const s = e.detail || {};
      const tooltipSizeVal = typeof s.tooltipSize === 'number' ? s.tooltipSize : (s.tooltipSize === 'small' ? 160 : s.tooltipSize === 'large' ? 320 : 240);
      setMapSettings({ showTooltips: s.showTooltips ?? true, tooltipSize: tooltipSizeVal, autoSave: s.autoSave ?? true, autoSaveInterval: s.autoSaveInterval ?? 12 });
      if (s.showTooltips === false) setTooltip((t) => ({ ...t, visible: false }));
    });
    return () => unsub();
  }, []);

  // KB auto-sync: subscribe to KB updates and sync markers by kbId
  const kbSyncTimer = useRef<any>(null);
  useEffect(() => {
    const handler = (_e: any) => {
      try {
        const kb = getKB();
        if (!kb) return;
        const mapById = new Map<string, any>();
        for (const it of kb.items || []) mapById.set(it.id as string, it);

        let changed = false;
        const newLayer = { ...layers[0], objects: (layers[0].objects || []).map((o:any) => {
          if (!o.kbId) return o;
          const kbItem = mapById.get(o.kbId);
          if (kbItem) {
            // update title and color
            const next = { ...o, kbTitle: kbItem.title, missing: false };
            // apply color if present
            if (kbItem.color && next.props) {
              if (next.props.fill !== kbItem.color) { next.props = { ...next.props, fill: kbItem.color }; changed = true; }
            }
            if (next.kbTitle !== o.kbTitle) changed = true;
            return next;
          } else {
            // mark missing
            const next = { ...o, missing: true };
            // dim color
            if (next.props) {
              if (next.props.fill !== '#888888') { next.props = { ...next.props, fill: '#888888' }; changed = true; }
            }
            if (!o.missing) changed = true;
            return next;
          }
        }) };

        if (changed) {
          setLayers([newLayer, ...layers.slice(1)]);
        }

        // if tooltip is open for a kb item, refresh its content
        if (tooltip.visible && tooltip.title) {
          // try to refresh from kb map
          const target = (layers[0].objects || []).find((o:any)=>o.kbTitle === tooltip.title || ((o as any).kbId && mapById.has((o as any).kbId)));
          if (target && (target as any).kbId) {
            const updated = mapById.get((target as any).kbId as string);
            if (updated) setTooltip({ visible: true, x: tooltip.x, y: tooltip.y, title: updated.title, desc: updated.description });
          }
        }

        // debounce map save after sync
        if (kbSyncTimer.current) clearTimeout(kbSyncTimer.current);
        kbSyncTimer.current = setTimeout(async () => {
          if (!bookName) return;
          try {
            const map: MapData = { version: 1, canvas: { x: stagePos.x, y: stagePos.y, scale: stageScale }, background, layers: [newLayer, ...layers.slice(1)], meta: { updatedAt: new Date().toISOString() } };
            await saveMap(bookName, map);
            try { showToast({ message: 'Синхронизация базы знаний завершена', type: 'success' }); } catch (_) {}
          } catch (err) { console.warn('[CanvasArea] KB sync save failed', err); }
        }, 3500);
      } catch (err) { console.warn('[CanvasArea] KB_UPDATED handler error', err); }
    };

    const unsub = subscribe(EVENTS.KB_UPDATED, handler);
    return () => { unsub(); if (kbSyncTimer.current) clearTimeout(kbSyncTimer.current); };
  }, [layers, tooltip, bookName, stagePos.x, stagePos.y, stageScale, background]);

  function pushHistory() {
    undoStack.current.push(JSON.stringify({ layers }));
    // limit to 50
    if (undoStack.current.length > 50) undoStack.current.shift();
    // clear redo
    redoStack.current = [];
  }

  function doUndo() {
    if (!undoStack.current.length) return;
    const last = undoStack.current.pop();
    redoStack.current.push(JSON.stringify({ layers }));
    try { const parsed = JSON.parse(last); setLayers(parsed.layers || []); } catch { }
  }

  function doRedo() {
    if (!redoStack.current.length) return;
    const next = redoStack.current.pop();
    undoStack.current.push(JSON.stringify({ layers }));
    try { const parsed = JSON.parse(next); setLayers(parsed.layers || []); } catch { }
  }

  function doClear() {
    pushHistory();
    setLayers([{ id: 'draw', name: 'Draw', visible: true, locked: false, objects: [] }]);
  }

  // fit to view: compute bounding box of objects and center
  function fitToView(pad = 40) {
    const objs = layers[0].objects || [];
    if (!objs.length) { // center
      setStageScale(1); setStagePos({ x: 0, y: 0 }); return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const o of objs) {
      minX = Math.min(minX, o.x || 0);
      minY = Math.min(minY, o.y || 0);
      maxX = Math.max(maxX, o.x || 0);
      maxY = Math.max(maxY, o.y || 0);
    }
    const width = Math.max(10, maxX - minX);
    const height = Math.max(10, maxY - minY);
    const container = stageRef.current && stageRef.current.container ? stageRef.current.container() : null;
    const rect = container ? container.getBoundingClientRect() : { width: 800, height: 600 } as any;
    const availableW = rect.width - pad * 2;
    const availableH = rect.height - pad * 2;
    const scaleX = availableW / width;
    const scaleY = availableH / height;
    let s = Math.min(scaleX, scaleY);
    s = Math.max(minScale, Math.min(maxScale, s));
    // center the bounding box in container
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const posX = rect.width / 2 - centerX * s;
    const posY = rect.height / 2 - centerY * s;
    setStageScale(s); setStagePos({ x: posX, y: posY });
  }

  // helpers to add objects
  function addPath(points: number[]) {
    pushHistory();
    const layer = { ...layers[0] };
    const obj = { id: genId('path'), type: 'path', x: 0, y: 0, props: { points, stroke: strokeColor, strokeWidth } };
    layer.objects = [...(layer.objects||[]), obj];
    setLayers([layer, ...layers.slice(1)]);
  }

  function addMarker(x:number,y:number) {
    pushHistory();
    const layer = { ...layers[0] };
    const obj = { id: genId('m'), type: 'point', x, y, props: { r: markerSize, fill: markerColor } };
    layer.objects = [...(layer.objects||[]), obj];
    setLayers([layer, ...layers.slice(1)]);
  }

  // add marker with KB link
  function addMarkerWithKB(x:number,y:number, kb:any) {
    pushHistory();
    const layer = { ...layers[0] };
    const obj = { id: genId('m'), type: 'point', x, y, props: { r: kb?.r || markerSize, fill: kb?.color || markerColor }, kbId: kb?.id, kbTitle: kb?.title };
    layer.objects = [...(layer.objects||[]), obj];
    setLayers([layer, ...layers.slice(1)]);
  }

  function addText(x:number,y:number, text:string) {
    pushHistory();
    const layer = { ...layers[0] };
    const obj = { id: genId('t'), type: 'label', x, y, props: { text, fontSize: 16, fill: '#000' } };
    layer.objects = [...(layer.objects||[]), obj];
    setLayers([layer, ...layers.slice(1)]);
  }

  // event handlers for Stage
  function handleMouseDown(e:any) {
    const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
    const pos = stage ? stage.getPointerPosition() : null;
    if (!pos) return;
    
    // middle mouse button: start panning
    if (e.evt?.button === 1) {
      console.debug('[CanvasArea] middle button pan start');
      middleButtonPanning.current = {
        active: true,
        startX: pos.x,
        startY: pos.y,
        startPosX: stagePos.x,
        startPosY: stagePos.y,
      };
      return;
    }
    
    if (panning.current) {
      // Space-based panning handled separately
      return;
    }
    
  // clear context menu on any mouse down
    setContextMenu({ visible: false, x: 0, y: 0, targetId: null });
    if (tool === 'draw') {
      drawingRef.current = [pos.x, pos.y];
    } else if (tool === 'marker') {
      addMarker(pos.x, pos.y);
    } else if (tool === 'text') {
      // open inline text editor
      const tmpId = genId('t');
      addText(pos.x, pos.y, '');
      // select it and open editor
      setTimeout(() => {
        setSelectedIds([tmpId]);
        setTextEdit({ visible: true, id: tmpId, x: pos.x, y: pos.y, value: '' });
      }, 50);
    } else if (tool === 'erase') {
      // find object under pointer (simple nearest by distance)
      const objs = layers[0].objects || [];
      const idx = objs.findIndex((o:any) => Math.hypot((o.x||0)-pos.x, (o.y||0)-pos.y) < 16 || (o.props && o.props.points && pointNearPath(pos, o.props.points, 6)) );
      if (idx !== -1) { pushHistory(); const layer = { ...layers[0] }; layer.objects = objs.slice(); layer.objects.splice(idx,1); setLayers([layer, ...layers.slice(1)]); }
    }
  }

  // wheel zoom: smooth zoom with limits
  function handleWheel(e:any) {
    e.evt.preventDefault();
    const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
    if (!stage) return;
    const oldScale = stageScale;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const scaleBy = e.evt.deltaY > 0 ? 0.95 : 1.05;
    let newScale = oldScale * scaleBy;
    newScale = Math.max(minScale, Math.min(maxScale, newScale));
    // calculate mouse position relative to stage content
    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    const newPos = {
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    };
    setStageScale(newScale);
    setStagePos(newPos);
  }

  function handleMouseMove(e:any) {
    // handle middle button panning
    if (middleButtonPanning.current.active) {
      const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
      const pos = stage ? stage.getPointerPosition() : null;
      if (!pos) return;
      const deltaX = pos.x - middleButtonPanning.current.startX;
      const deltaY = pos.y - middleButtonPanning.current.startY;
      const newPosX = middleButtonPanning.current.startPosX + deltaX;
      const newPosY = middleButtonPanning.current.startPosY + deltaY;
      setStagePos({ x: newPosX, y: newPosY });
      return;
    }

    if (tool !== 'draw' || !drawingRef.current) return;
    const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
    const pos = stage ? stage.getPointerPosition() : null;
    if (!pos) return;
    drawingRef.current.push(pos.x, pos.y);
    // update temporary last object in state
    const tempPoints = drawingRef.current.slice();
    const layer = { ...layers[0] };
    const objs = (layer.objects||[]).filter((o:any)=>o.id!=='__temp__');
    objs.push({ id: '__temp__', type: 'path', x:0, y:0, props: { points: tempPoints, stroke: strokeColor, strokeWidth } });
    layer.objects = objs;
    setLayers([layer, ...layers.slice(1)]);
  }

  function handleMouseUp(e:any) {
    // end middle button panning
    if (middleButtonPanning.current.active) {
      console.debug('[CanvasArea] middle button pan end');
      middleButtonPanning.current.active = false;
      return;
    }
    
    if (tool === 'draw' && drawingRef.current) {
      addPath(drawingRef.current.slice());
      drawingRef.current = null;
    }
  }

  // selection helpers
  function selectObject(id:string, additive=false) {
    setSelectedIds((prev) => {
      let next = additive ? Array.from(new Set([...prev, id])) : [id];
      emit('map-selection-changed', (layers[0].objects || []).find((o:any)=>o.id===id) || null);
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds([]);
    emit('map-selection-changed', null);
  }

  function pointNearPath(pos:{x:number,y:number}, points:number[], tol:number) {
    for (let i=0;i<points.length-2;i+=2) {
      const x1=points[i], y1=points[i+1], x2=points[i+2], y2=points[i+3];
      const dist = pointToSegmentDistance(pos.x,pos.y,x1,y1,x2,y2);
      if (dist <= tol) return true;
    }
    return false;
  }

  function pointToSegmentDistance(px:number,py:number,x1:number,y1:number,x2:number,y2:number) {
    const A = px - x1; const B = py - y1; const C = x2 - x1; const D = y2 - y1;
    const dot = A * C + B * D; const len_sq = C * C + D * D; let param = -1;
    if (len_sq !== 0) param = dot / len_sq;
    let xx, yy;
    if (param < 0) { xx = x1; yy = y1; }
    else if (param > 1) { xx = x2; yy = y2; }
    else { xx = x1 + param * C; yy = y1 + param * D; }
    const dx = px - xx; const dy = py - yy; return Math.sqrt(dx*dx + dy*dy);
  }

  // context menu (right click)
  function handleContextMenu(e:any) {
    e.evt.preventDefault();
    const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
    const pos = stage ? stage.getPointerPosition() : null;
    if (!pos) return;
    // find object
    const objs = layers[0].objects || [];
    const idx = objs.findIndex((o:any) => Math.hypot((o.x||0)-pos.x, (o.y||0)-pos.y) < 12 || (o.props && o.props.points && pointNearPath(pos, o.props.points, 6)) );
    if (idx === -1) return;
    const obj = objs[idx];
    // show custom context menu
    const containerRect = stage.container().getBoundingClientRect();
    setContextMenu({ visible: true, x: containerRect.left + pos.x, y: containerRect.top + pos.y, targetId: obj.id });
  }

  function contextDelete(targetId?:string|null) {
    const id = targetId || contextMenu.targetId;
    if (!id) return;
    pushHistory();
    const objs = layers[0].objects || [];
    const idx = objs.findIndex((o:any)=>o.id===id);
    if (idx!==-1) { const layer = { ...layers[0] }; layer.objects = objs.slice(); layer.objects.splice(idx,1); setLayers([layer, ...layers.slice(1)]); }
    setContextMenu({ visible: false, x:0, y:0, targetId: null });
    clearSelection();
  }

  function contextDuplicate(targetId?:string|null) {
    const id = targetId || contextMenu.targetId; if (!id) return;
    const objs = layers[0].objects || [];
    const orig = objs.find((o:any)=>o.id===id); if (!orig) return;
    pushHistory();
    const copy = JSON.parse(JSON.stringify(orig)); copy.id = genId('dup'); copy.x = (copy.x||0)+20; copy.y = (copy.y||0)+20;
    const layer = { ...layers[0] }; layer.objects = [...(layer.objects||[]), copy]; setLayers([layer, ...layers.slice(1)]);
    setContextMenu({ visible: false, x:0, y:0, targetId: null });
  }

  function contextChangeColor(targetId?:string|null) {
    const id = targetId || contextMenu.targetId; if (!id) return;
    const color = window.prompt('Новый цвет (hex):', '#ff0000'); if (!color) return;
    pushHistory();
    const objs = layers[0].objects || [];
    const idx = objs.findIndex((o:any)=>o.id===id); if (idx===-1) return;
  const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx] }; obj.props = { ...obj.props, fill: color, stroke: color }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]);
    setContextMenu({ visible: false, x:0, y:0, targetId: null });
  }

  function contextLinkToKB(targetId?:string|null) {
    const id = targetId || contextMenu.targetId; if (!id) return;
    const kbId = window.prompt('Введите id элемента БЗ для привязки:'); if (!kbId) return;
  pushHistory(); const objs = layers[0].objects || []; const idx = objs.findIndex((o:any)=>o.id===id); if (idx===-1) return; const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx], kbId }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]); setContextMenu({ visible: false, x:0, y:0, targetId: null });
  }

  // handle external edit requests from props panel
  useEffect(() => {
    const unsub = subscribe('map-edit-props', (e:any) => {
      const { id, patch } = e.detail || {};
      if (!id || !patch) return;
      const objs = layers[0].objects || [];
      const idx = objs.findIndex((o:any)=>o.id===id);
      if (idx===-1) return;
    pushHistory(); const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx], ...patch }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]);
    });
    return () => unsub();
  }, [layers]);

  // handle save request from UI
  useEffect(() => {
    const unsub = subscribe('map-save-request', async () => {
      if (!bookName) return;
      try { const map: MapData = { version: 1, canvas: { x: 0, y: 0, scale: 1 }, background, layers, meta: { updatedAt: new Date().toISOString() } }; await saveMap(bookName, map); console.log('[CanvasArea] manual save done'); }
      catch (err) { console.warn('[CanvasArea] manual save failed', err); }
    });
    return () => unsub();
  }, [bookName, background, layers]);

  // keyboard: delete and save
  useEffect(() => {
    const onKey = (e:KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length) {
          pushHistory(); const layer = { ...layers[0] }; layer.objects = (layer.objects||[]).filter((o:any)=>!selectedIds.includes(o.id)); setLayers([layer, ...layers.slice(1)]); clearSelection();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); emit('map-save-request');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIds, layers, bookName]);

  return (
    <div className="me-canvas-area" style={{ height: '100%', position: 'relative' }}>
  <div className="me-canvas-stage" style={{ flex: 1, height: '100%', cursor: tool === 'draw' ? 'crosshair' : tool === 'marker' ? 'pointer' : tool === 'text' ? 'text' : tool === 'erase' ? 'not-allowed' : 'default' }} onDragOver={(e)=>e.preventDefault()} onDrop={(e)=>{
        e.preventDefault();
        const data = e.dataTransfer.getData('application/kb-item');
        if (!data) return;
        try {
          const kb = JSON.parse(data);
          console.debug('[CanvasArea] drop detected, kb:', kb);
          const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
          const rect = stage.container().getBoundingClientRect();
          // Get mouse position relative to container
          const mouseX = e.clientX - rect.left;
          const mouseY = e.clientY - rect.top;
          // Convert to canvas coordinates accounting for stage position and scale
          const x = (mouseX - stagePos.x) / stageScale;
          const y = (mouseY - stagePos.y) / stageScale;
          console.debug('[CanvasArea] drop coords - mouse:', { mouseX, mouseY }, 'canvas:', { x, y }, 'stagePos:', stagePos, 'scale:', stageScale);
          addMarkerWithKB(x, y, kb);
        } catch (err) { console.warn('[CanvasArea] drop handler error:', err); }
      }}>
        <Stage
          width={800}
          height={600}
          scaleX={stageScale}
          scaleY={stageScale}
          x={stagePos.x}
          y={stagePos.y}
          draggable={panning.current}
          onWheel={handleWheel}
          onMouseDown={(evt:any)=>{
            // if clicked on empty area clear selection
            const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
            const pointer = stage ? stage.getPointerPosition() : null;
            const objs = layers[0].objects || [];
            const hit = objs.find((o:any)=>{
              if (o.type==='point') return Math.hypot((o.x||0)-pointer.x, (o.y||0)-pointer.y) < Math.max(12,(o.props?.r||6));
              if (o.type==='label') return Math.hypot((o.x||0)-pointer.x, (o.y||0)-pointer.y) < 12;
              if (o.type==='path') return pointNearPath(pointer, o.props?.points||[], 6);
              return false;
            });
            if (!hit) clearSelection();
            handleMouseDown(evt);
          }}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onContextMenu={handleContextMenu}
          ref={stageRef}
        >
          <Layer>
            {bgImage && (
              <KonvaImage
                image={bgImage}
                x={0}
                y={0}
                width={800}
                height={600}
                scaleX={1}
                scaleY={1}
              />
            )}
          </Layer>
          <Layer>
            {layers[0].objects && layers[0].objects.map((o:any) => {
              if (o.type === 'path') return (
                <Line
                  key={o.id}
                  x={o.x||0}
                  y={o.y||0}
                  points={o.props.points || []}
                  stroke={o.props.stroke}
                  strokeWidth={o.props.strokeWidth}
                  lineJoin="round"
                  lineCap="round"
                  draggable={selectedIds.includes(o.id)}
                  onClick={(e:any)=>{ if (e.evt.shiftKey) selectObject(o.id, true); else selectObject(o.id, false); }}
                  onDragEnd={(e:any)=>{
                    const nx = e.target.x(); const ny = e.target.y(); const objs = layers[0].objects || [];
                    const idx = objs.findIndex((it:any)=>it.id===o.id); if (idx!==-1) { pushHistory(); const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx], x: nx, y: ny }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]); }
                  }}
                />
              );
              if (o.type === 'point') return (
                <Circle
                  key={o.id}
                  x={o.x}
                  y={o.y}
                  radius={o.props.r || 6}
                  fill={o.props.fill || '#3aa'}
                  draggable={selectedIds.includes(o.id)}
                  onClick={(e:any)=>{ if (e.evt.shiftKey) selectObject(o.id, true); else selectObject(o.id, false); if (o.kbId) { emit('kb-open-item', { id: o.kbId }); emit('open-right-kb', { id: o.kbId }); } }}
                  onMouseEnter={(e:any)=>{
                    try {
                      const kb = o.kbId ? getKB()?.items?.find((it:any)=>it.id===o.kbId) : null;
                      if (kb) setTooltip({ visible: true, x: e.evt.clientX+12, y: e.evt.clientY+12, title: kb.title, desc: kb.description });
                      else if (o.kbTitle) setTooltip({ visible: true, x: e.evt.clientX+12, y: e.evt.clientY+12, title: o.kbTitle, desc: '' });
                    } catch (err) { }
                  }}
                  onMouseLeave={()=>{ setTooltip((t)=>({ ...t, visible: false })); }}
                  onDragEnd={(e:any)=>{ const nx = e.target.x(); const ny = e.target.y(); const objs = layers[0].objects || []; const idx = objs.findIndex((it:any)=>it.id===o.id); if (idx!==-1) { pushHistory(); const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx], x: nx, y: ny }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]); } }}
                />
              );
              if (o.type === 'point') return (
                <React.Fragment key={o.id}>
                  <Circle
                    x={o.x}
                    y={o.y}
                    radius={o.props.r || 6}
                    fill={o.props.fill || '#3aa'}
                    stroke={o.missing ? '#666' : undefined}
                    strokeWidth={o.missing ? 2 : 0}
                    dash={o.missing ? [6,4] : undefined}
                    draggable={selectedIds.includes(o.id)}
                    onClick={(e:any)=>{ if (e.evt.shiftKey) selectObject(o.id, true); else selectObject(o.id, false); if (o.kbId) { emit('kb-open-item', { id: o.kbId }); emit('open-right-kb', { id: o.kbId }); } }}
                    onMouseEnter={(e:any)=>{
                      try {
                        const kb = o.kbId ? getKB()?.items?.find((it:any)=>it.id===o.kbId) : null;
                        if (kb) setTooltip({ visible: true, x: e.evt.clientX+12, y: e.evt.clientY+12, title: kb.title, desc: kb.description });
                        else if (o.kbTitle) setTooltip({ visible: true, x: e.evt.clientX+12, y: e.evt.clientY+12, title: o.kbTitle, desc: '' });
                      } catch (err) { }
                    }}
                    onMouseLeave={()=>{ setTooltip((t)=>({ ...t, visible: false })); }}
                    onDragEnd={(e:any)=>{ const nx = e.target.x(); const ny = e.target.y(); const objs = layers[0].objects || []; const idx = objs.findIndex((it:any)=>it.id===o.id); if (idx!==-1) { pushHistory(); const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx], x: nx, y: ny }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]); } }}
                  />
                  {o.missing && (
                    <Group x={o.x + (o.props?.r || 6) + 6} y={o.y - (o.props?.r || 6) - 6}>
                      <Circle radius={8} fill="#c33" />
                      <Text text="!" fontSize={12} fill="#fff" offsetX={6} offsetY={8} />
                    </Group>
                  )}
                </React.Fragment>
              );
              if (o.type === 'label') return (
                <Text
                  key={o.id}
                  x={o.x}
                  y={o.y}
                  text={o.props.text || ''}
                  fontSize={o.props.fontSize || 14}
                  fill={o.props.fill || '#000'}
                  draggable={selectedIds.includes(o.id)}
                  onClick={(e:any)=>{ if (e.evt.shiftKey) selectObject(o.id, true); else selectObject(o.id, false); }}
                  onDblClick={(e:any)=>{
                    // open inline editor
                    const stage = stageRef.current && stageRef.current.getStage ? stageRef.current.getStage() : stageRef.current;
                    const rect = stage.container().getBoundingClientRect();
                    setTextEdit({ visible: true, id: o.id, x: rect.left + (o.x||0), y: rect.top + (o.y||0), value: o.props.text || '' });
                  }}
                  onDragEnd={(e:any)=>{ const nx = e.target.x(); const ny = e.target.y(); const objs = layers[0].objects || []; const idx = objs.findIndex((it:any)=>it.id===o.id); if (idx!==-1) { pushHistory(); const layer = { ...layers[0], objects: (layers[0].objects || []) }; const obj = { ...layer.objects[idx], x: nx, y: ny }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]); } }}
                />
              );
              return null;
            })}
          </Layer>
        </Stage>

        {/* tooltip element (parchment style) */}
        {tooltip.visible && (
          <div className={"me-tooltip show"} style={{ position: 'fixed', left: tooltip.x, top: tooltip.y, zIndex: 20000, maxWidth: mapSettings.tooltipSize || 320 }}>
            <div style={{ fontWeight: '600', marginBottom: 6 }}>{tooltip.title}</div>
            <div style={{ fontSize: 12, color: '#333' }}>{tooltip.desc}</div>
          </div>
        )}

        {/* context menu */}
        {contextMenu.visible && (
          <div style={{ position: 'fixed', left: contextMenu.x, top: contextMenu.y, background: '#fff', border: '1px solid #ccc', borderRadius: 6, boxShadow: '0 6px 18px rgba(0,0,0,0.12)', padding: 6, zIndex: 9999 }}>
            <div style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={()=>contextDelete()}>Удалить</div>
            <div style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={()=>contextDuplicate()}>Дублировать</div>
            <div style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={()=>contextChangeColor()}>Изменить цвет</div>
            <div style={{ padding: '6px 12px', cursor: 'pointer' }} onClick={()=>contextLinkToKB()}>Привязать к БЗ</div>
          </div>
        )}

        {/* inline text editor overlay */}
        {textEdit.visible && (
          <input
            autoFocus
            style={{ position: 'fixed', left: textEdit.x, top: textEdit.y, zIndex: 10000 }}
            value={textEdit.value}
            onChange={(e)=>setTextEdit({...textEdit, value: e.target.value})}
            onKeyDown={(e)=>{
              if (e.key === 'Enter') {
                // save
                const objs = layers[0].objects || [];
                const idx = objs.findIndex((it:any)=>it.id===textEdit.id);
                if (idx!==-1) { pushHistory(); const layer = { ...layers[0], objects: (layers[0].objects||[]) }; const obj = { ...layer.objects[idx], props: { ...layer.objects[idx].props, text: textEdit.value } }; layer.objects = layer.objects.slice(); layer.objects[idx] = obj; setLayers([layer, ...layers.slice(1)]); }
                setTextEdit({ visible: false });
              }
              if (e.key === 'Escape') { setTextEdit({ visible: false }); }
            }}
          />
        )}
      </div>
    </div>
  );
}

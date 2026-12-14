import React, { useState, useRef, useEffect, forwardRef, useImperativeHandle, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Stage, Layer, Line, Circle, Image as KonvaImage, Text, Rect, Group, Shape } from 'react-konva';
import { saveMap as saveMapService, loadMap as loadMapService } from '../services/mapService';
import { fitMapToViewport } from '../utils/mapViewport';
import MaterialIcon from './MapIcon';
import { fillMapArea } from '../utils/mapFill';

// Layer system types
export const LAYERS = {
  BACKGROUND: { id: 0, name: 'Background', label: 'Фон' },
  TERRAIN: { id: 1, name: 'Terrain', label: 'Земля' },
  OBJECTS: { id: 2, name: 'Objects', label: 'Объекты' },
  VEGETATION: { id: 3, name: 'Vegetation', label: 'Растительность' },
  STRUCTURES: { id: 4, name: 'Structures', label: 'Строения' },
  OVERLAY: { id: 5, name: 'Overlay', label: 'Верхний слой' }
} as const;

type LayerId = typeof LAYERS[keyof typeof LAYERS]['id'];

// Material Symbols component

// Default texture mapping
const DEFAULT_TEXTURES = {
  'Earth': { color: '#8B7355', pattern: 'earth' },
  'Water': { color: '#4A90E2', pattern: 'water' },
  'Snow': { color: '#F0F8FF', pattern: 'snow' }
};

const MapCanvasComponent = forwardRef<any, any>(
  ({ bookName, onSelectMarker, onUpdateMarker, initialBgDataUrl, selectedLayerId = 2, onLayersChange, onVisibilityChange }, ref: any) => {
  const stageRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef<number[] | null>(null);
  const isDrawing = useRef(false);
  const isPanning = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [mapSaveError, setMapSaveError] = useState<string | null>(null);
  const flushMapRef = useRef<() => Promise<boolean>>(async () => true);
  const [viewportRevision, setViewportRevision] = useState(0);
  // Temporary storage for texture tiles during drawing (to avoid constant state updates)
  const textureTilesRef = useRef<{ tiles: Array<{ x: number; y: number }>; lastX: number; lastY: number; textureId: string; textureUrl: string } | null>(null);
  const updateScheduledRef = useRef(false);

  // Expose updateMarker method to parent
  useImperativeHandle(ref, () => ({
    updateMarker: (updatedMarker: any) => {
      if (!updatedMarker || !updatedMarker.id) return;
      setMarkers(prev => prev.map(m => m.id === updatedMarker.id ? updatedMarker : m));
      setSaveStatus('unsaved');
    },
    setLayerVisibility: (layerName: string, visible: boolean) => {
      setLayerVisibility(prev => ({ ...prev, [layerName]: visible }));
    },
    setLayerOpacity: (layerId: LayerId, opacity: number) => {
      setLayers(prev => ({ ...prev, [layerId]: { ...prev[layerId], opacity } }));
    },
    toggleLayerVisibility: (layerId: LayerId) => {
      setLayers(prev => ({ ...prev, [layerId]: { ...prev[layerId], visible: !prev[layerId].visible } }));
    },
    toggleLayerLock: (layerId: LayerId) => {
      setLayers(prev => ({ ...prev, [layerId]: { ...prev[layerId], locked: !prev[layerId].locked } }));
    },
    fitScreen: () => fitScreen(),
    clear: () => clear(),
    setTextureMode: (textureName: string | number) => {
      if (typeof textureName === 'number') { setCurrentLayerId(textureName as LayerId); setMode('textureBrush'); return; }
      // Activate texture brush mode
      setMode('textureBrush');
      
      // Try to find matching texture in assets
      const matchingTexture = textureAssets.find(asset => 
        asset.name.toLowerCase().includes(textureName.toLowerCase())
      );
      
      if (matchingTexture) {
        setSelectedTexture({ id: matchingTexture.id, url: matchingTexture.image?.src || matchingTexture.path, image: matchingTexture.image });
      } else {
        // Create a default texture if not found
        const defaultConfig = DEFAULT_TEXTURES[textureName as keyof typeof DEFAULT_TEXTURES];
        if (defaultConfig) {
          // Create a simple canvas-based texture
          const canvas = document.createElement('canvas');
          canvas.width = 32;
          canvas.height = 32;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = defaultConfig.color;
            ctx.fillRect(0, 0, 32, 32);
            // Add some pattern
            ctx.fillStyle = 'rgba(0,0,0,0.1)';
            for (let i = 0; i < 32; i += 4) {
              ctx.fillRect(i, i, 2, 2);
            }
          }
          const img = new window.Image();
          img.src = canvas.toDataURL();
          setSelectedTexture({ id: textureName, url: canvas.toDataURL(), image: img });
        }
      }
    },
    selectTextureAsset: (asset: any) => {
      // Select a texture asset from the assets list
      if (asset && asset.dataUrl) {
        const img = new window.Image();
        img.src = asset.dataUrl;
        
        const setTextureAndMode = () => {
          // Also add to textureAssets state so it's available for rendering
          setTextureAssets(prev => {
            const exists = prev.find(a => a.id === asset.id);
            if (!exists) {
              return [...prev, {
                id: asset.id,
                path: asset.path || asset.id,
                name: asset.name,
                image: img
              }];
            }
            return prev;
          });
          
          setSelectedTexture({ 
            id: asset.id, 
            url: asset.dataUrl, 
            image: img
          });
          setMode('textureBrush');
        };
        
        img.onload = setTextureAndMode;
        img.onerror = setTextureAndMode; // Set anyway even if load fails
        
        // Try immediate set (image might be cached)
        if (img.complete) {
          setTextureAndMode();
        }
      }
    }
  }));

  const [mode, setMode] = useState<'draw' | 'marker' | 'erase' | 'pan' | 'text' | 'fill' | 'select' | 'textureBrush' | 'scatter' | 'replace'>('select');
  const [paths, setPaths] = useState<any[]>([]);
  const [markers, setMarkers] = useState<any[]>([]);
  const [strokeColor, setStrokeColor] = useState('#000000');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [markerColor, setMarkerColor] = useState('#3399ff');
  const [markerSize, setMarkerSize] = useState(8);
  const [markerOpacity, setMarkerOpacity] = useState(1);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [mapSize] = useState({ w: 4096, h: 4096 }); // Fixed map size
  const [bgDataUrl, setBgDataUrl] = useState<string | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [tooltip, setTooltip] = useState({ visible: false, x: 0, y: 0, text: '' });
  const [markerMiniView, setMarkerMiniView] = useState<{ x: number; y: number; marker: any } | null>(null);
  const [markerImages, setMarkerImages] = useState<{ [markerId: string]: HTMLImageElement }>({});
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  // Selection state for markers
  const [selectedMarkers, setSelectedMarkers] = useState<string[]>([]);
  
  // Texture Brush state
  const [selectedTexture, setSelectedTexture] = useState<{ id: string; url: string; image?: HTMLImageElement } | null>(null);
  const [textureAssets, setTextureAssets] = useState<{ id: string; path: string; name: string; image?: HTMLImageElement }[]>([]);
  const [pathTextureImages, setPathTextureImages] = useState<Record<string, HTMLImageElement>>({});
  const loadingTextures = useRef(new Set<string>());
  useEffect(() => {
    for (const path of paths) {
      const url = path.textureUrl;
      if (!url || loadingTextures.current.has(url)) continue;
      loadingTextures.current.add(url);
      const image = new window.Image();
      image.onload = () => setPathTextureImages(previous => ({ ...previous, [url]: image }));
      image.src = url;
    }
  }, [paths]);
  const [textureBrushSize, setTextureBrushSize] = useState(32); // Tile size for texture brush (16-128px, should be multiple of gridSize)
  // Store start positions when beginning a drag to move groups
  const dragStartPositionsRef = useRef<{ [id: string]: { x: number; y: number } }>({});
  // Whether marker dragging is in progress (used to prevent stage panning)
  const isDraggingMarkers = useRef(false);
  // Selection box state for box-select
  const [selectionBox, setSelectionBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const selectionStartRef = useRef<{ x: number; y: number } | null>(null);
  
  // Text elements state
  const [textElements, setTextElements] = useState<any[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  
  // Layers system
  const [layers, setLayers] = useState<Record<number, { visible: boolean; locked: boolean; opacity: number }>>({
    0: { visible: true, locked: false, opacity: 1 },
    1: { visible: true, locked: false, opacity: 1 },
    2: { visible: true, locked: false, opacity: 1 },
    3: { visible: true, locked: false, opacity: 1 },
    4: { visible: true, locked: false, opacity: 1 },
    5: { visible: true, locked: false, opacity: 1 }
  });
  const [currentLayerId, setCurrentLayerId] = useState<LayerId>(2); // Default to Objects layer
  useEffect(() => { onLayersChange?.(layers); }, [layers, onLayersChange]);
  useEffect(() => {
    if (Number.isInteger(selectedLayerId) && selectedLayerId >= 0 && selectedLayerId <= 5) setCurrentLayerId(selectedLayerId as LayerId);
  }, [selectedLayerId]);
  
  // Grid system
  const [gridVisible, setGridVisible] = useState(true);
  const [gridSize, setGridSize] = useState(16); // 8, 16, or 32
  const [gridColor, setGridColor] = useState('#d2c198');
  const [gridOpacity, setGridOpacity] = useState(0.3);
  
  // Scatter system parameters
  const [scatterCount, setScatterCount] = useState(5);
  const [scatterRadius, setScatterRadius] = useState(50);
  const [scatterSizeVariation, setScatterSizeVariation] = useState(0.2);
  const [scatterRotationVariation, setScatterRotationVariation] = useState(0.3);
  
  // Replace mode parameters
  const [replaceBrushSize, setReplaceBrushSize] = useState(30);
  const [replaceBlendMode, setReplaceBlendMode] = useState<'normal' | 'multiply' | 'overlay' | 'screen'>('multiply');
  const [replaceOpacity, setReplaceOpacity] = useState(0.8);
  
  const [editingTextValue, setEditingTextValue] = useState('');
  const [textFontSize, setTextFontSize] = useState(14);
  const [textColor, setTextColor] = useState('#000000');
  
  // Layer visibility state
  const [layerVisibility, setLayerVisibility] = useState({
    lines: true,
    markers: true,
    textElements: true,
    background: true,
  });
  useEffect(() => { onVisibilityChange?.(layerVisibility); }, [layerVisibility, onVisibilityChange]);

  // Undo/Redo state - stores snapshots of canvas state
  const [history, setHistory] = useState<Array<{ paths: any[]; markers: any[]; textElements: any[]; background: string | null }>>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const MAX_HISTORY = 50;

  // Helper: Add state snapshot to history
  const addToHistory = (newPaths: any[], newMarkers: any[], newTextElements: any[], background = bgDataUrl) => {
    setHistory(prev => {
      const newHistory = prev.slice(0, historyIndex + 1);
      newHistory.push({ paths: newPaths, markers: newMarkers, textElements: newTextElements, background });
      if (newHistory.length > MAX_HISTORY) newHistory.shift();
      return newHistory;
    });
    setHistoryIndex(prev => {
      const newIdx = prev + 1;
      return Math.min(newIdx, MAX_HISTORY - 1);
    });
  };

  // Undo: restore previous state
  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIdx = historyIndex - 1;
      const snapshot = history[newIdx];
      if (snapshot) {
        setPaths(snapshot.paths);
        setMarkers(snapshot.markers);
        setTextElements(snapshot.textElements);
        setBgDataUrl(snapshot.background);
        setHistoryIndex(newIdx);
        setSaveStatus('unsaved');
      }
    }
  };

  // Redo: restore next state
  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIdx = historyIndex + 1;
      const snapshot = history[newIdx];
      if (snapshot) {
        setPaths(snapshot.paths);
        setMarkers(snapshot.markers);
        setTextElements(snapshot.textElements);
        setBgDataUrl(snapshot.background);
        setHistoryIndex(newIdx);
        setSaveStatus('unsaved');
      }
    }
  };

  useEffect(() => {
    const h = () => {
      if (containerRef.current) {
        const r = containerRef.current.getBoundingClientRect();
        const w = r.width || 800, h = r.height || 600;
        setSize(previous => previous.w === w && previous.h === h ? previous : { w, h });
      }
    };
    h();
    const observer = new ResizeObserver(h);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener('resize', h);
    return () => { observer.disconnect(); window.removeEventListener('resize', h); };
  }, []);

  useEffect(() => {
    const handleDocMouseUp = () => {
      if (isPanning.current) setViewportRevision(value => value + 1);
      isPanning.current = false;
      if (mode === 'erase') isDrawing.current = false;
    };
    document.addEventListener('mouseup', handleDocMouseUp);
    return () => document.removeEventListener('mouseup', handleDocMouseUp);
  }, [mode]);

  // Keyboard shortcuts for Undo/Redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, [contenteditable="true"]')) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [historyIndex, history]);

  useEffect(() => {
    if (initialBgDataUrl) {
      setBgDataUrl(initialBgDataUrl);
      addToHistory(paths, markers, textElements, initialBgDataUrl);
    }
  }, [initialBgDataUrl]);

  useEffect(() => {
    if (!bgDataUrl) {
    setBgImage(null);
    return;
    }
    const img = new window.Image();
    img.src = bgDataUrl;
    img.onload = () => setBgImage(img);
    img.onerror = () => setBgImage(null);
  }, [bgDataUrl]);

  // Load map data from file
  useEffect(() => {
    let cancelled = false;
    setMapLoaded(false);
    setMapLoadError(null);
    const loadExistingMap = async () => {
      if (!bookName) return;
      try {
        const mapData = await loadMapService(bookName);
        if (cancelled) return;
        const loadedMarkers = (mapData as any).markers || [];
        const loadedPaths = ((mapData as any).lines || []).map((line: any) => ({
          ...line, color: line.color ?? line.strokeColor, width: line.width ?? line.strokeWidth,
        }));
        const loadedTexts = (mapData as any).textElements || [];
        setMarkers(loadedMarkers);
        setPaths(loadedPaths);
        setTextElements(loadedTexts);
        setHistory([{ paths: loadedPaths, markers: loadedMarkers, textElements: loadedTexts, background: mapData.background?.src || null }]);
        setHistoryIndex(0);
        setBgDataUrl(mapData.background?.src || null);
        if ((mapData as any).layerSettings) {
          setLayers(previous => Object.fromEntries(Object.entries(previous).map(([id, value]) => [id, {
            ...value, ...((mapData as any).layerSettings[id] || {}),
          }])) as typeof previous);
        }
        if (mapData && (mapData as any).layerVisibility) {
          setLayerVisibility((mapData as any).layerVisibility);
        }
        // Restore canvas state (zoom, pan)
        if (mapData && (mapData as any).canvas && stageRef.current) {
          const stage = stageRef.current;
          const canvas = (mapData as any).canvas;
          stage.position({ x: canvas.x, y: canvas.y });
          stage.scale({ x: canvas.scale, y: canvas.scale });
          stage.batchDraw();
        }
        setMapLoaded(true);
      } catch (err) {
        if (!cancelled) {
          console.warn('[MapCanvas] Failed to load map:', err);
          setMapLoadError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    loadExistingMap();
    
    // Load texture assets
    const loadTextures = async () => {
      if (!bookName) return;
      try {
        const res = await (window.api as any).invoke('list-assets', bookName, 'textures');
        if (res?.success && Array.isArray(res.data)) {
          const assets = await Promise.all(res.data.map(async (path: string) => {
            const imgRes = await (window.api as any).invoke('read-asset', bookName, 'assets/textures/' + path);
            if (imgRes?.success && imgRes.data) {
              const img = new window.Image();
              img.src = imgRes.data;
              await new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              });
              return {
                id: path,
                path,
                name: path.split('/').pop() || path,
                image: img
              };
            }
            return null;
          }));
          setTextureAssets(assets.filter(Boolean) as any);
        }
      } catch (err) {
        console.log('[MapCanvas] No textures loaded:', err);
      }
    };
    loadTextures();
    return () => { cancelled = true; };
  }, [bookName]);

  // Load marker images
  useEffect(() => {
    const loadImages = async () => {
      const newImages: { [markerId: string]: HTMLImageElement } = {};
      
      for (const marker of markers) {
        if (marker.kbItem?.image && marker.id && bookName) {
          if (!markerImages[marker.id]) {
            try {
              const imagePath = marker.kbItem.image;
              console.log('[MapCanvas] Loading marker image:', marker.id, 'path:', imagePath);
              
              // Use IPC to load image as base64 (like TextEditor does)
              const res = await (window.api as any).invoke('read-asset', bookName, imagePath);
              if (res && res.success && res.data) {
                const img = new window.Image();
                img.src = res.data; // base64 data URL
                await new Promise<void>((resolve, reject) => {
                  img.onload = () => {
                    console.log('[MapCanvas] Image loaded successfully:', marker.id);
                    resolve();
                  };
                  img.onerror = () => {
                    console.error('[MapCanvas] Image load failed:', marker.id);
                    reject(new Error('Image load failed'));
                  };
                });
                newImages[marker.id] = img;
              } else {
                console.warn('[MapCanvas] IPC read-asset failed:', marker.id, res);
              }
            } catch (err) {
              console.warn('[MapCanvas] Failed to load marker image:', marker.id, err);
            }
          } else {
            newImages[marker.id] = markerImages[marker.id];
          }
        }
      }
      
      setMarkerImages(newImages);
    };
    
    if (markers.length > 0) {
      loadImages();
    }
  }, [markers]);

  // Handle marker updates from RightPanel
  useEffect(() => {
    // This effect isn't needed - we update markers directly in RightPanel callbacks
  }, [onUpdateMarker]);

  // Helper: получить координаты в canvas без учета трансформации stage
  const getCanvasPos = (stagePos: any) => {
    if (!stagePos) return null;
    const stage = stageRef.current;
    if (!stage) return stagePos;
    const scale = stage.scaleX();
    return {
      x: (stagePos.x - stage.x()) / scale,
      y: (stagePos.y - stage.y()) / scale
    };
  };

  // Ensure handleMouseDown respects selection and drag state
  const handleMouseDown = (e: any) => {
    if (!mapLoaded) return;
    if (mode !== 'pan' && e.evt.button !== 1 && (layers[currentLayerId]?.locked || !layers[currentLayerId]?.visible)) return;
    const stage = stageRef.current;
    if (!stage) return;

    // If we're currently dragging markers, don't start pan
    if (isDraggingMarkers.current) return;

    // Check if we clicked on a draggable element - if so, let it handle the drag
    const clickedNode = e.target;
    if (clickedNode) {
      const className = clickedNode.getClassName?.();
      const isDraggable = clickedNode.draggable?.();
      // If clicked on an Image or draggable Circle, don't activate pan
      if ((mode === 'select' || mode === 'marker') && (className === 'Image' || className === 'Circle')) {
        // Check if this element is draggable
        if (isDraggable) {
          return; // Let the element handle its own drag
        }
      }
    }
    
    const stagePos = stage.getPointerPosition();
    if (!stagePos) return;
    const pos = getCanvasPos(stagePos);
    if (!pos) return;

    // Средняя кнопка мыши - панинг (всегда работает)
    if (e.evt.button === 1) {
      isPanning.current = true;
      panStartRef.current = { x: stagePos.x, y: stagePos.y };
      return;
    }

    // ЛКМ (button === 0) - зависит от режима
    if (e.evt.button !== 0) return;

    // В режиме select готовимся к box-select
    if (mode === 'select') {
      // Если кликнули на пустое место, начинаем обводку
      if (clickedNode?.getClassName?.() === 'Stage' || clickedNode?.getClassName?.() === 'Line') {
        const stagePos = stage.getPointerPosition();
        if (stagePos) {
          selectionStartRef.current = { x: stagePos.x, y: stagePos.y };
        }
      }
      return;
    }

    if (mode === 'pan') {
      isPanning.current = true;
      panStartRef.current = { x: stagePos.x, y: stagePos.y };
    } else if (mode === 'draw') {
      drawingRef.current = [pos.x, pos.y];
      isDrawing.current = true;
    } else if (mode === 'fill') {
      const filled = fillMapArea(paths, pos, currentLayerId, strokeColor, mapSize);
      setPaths(filled);
      addToHistory(filled, markers, textElements);
      setSaveStatus('unsaved');
    } else if (mode === 'marker') {
      isDrawing.current = true; // Отмечаем что начали добавлять маркеры
      const id = `m-${Date.now()}-${Math.random()}`;
      // Базовый маркер
      let newMarker: any = { id, x: pos.x, y: pos.y, r: markerSize, color: markerColor, opacity: markerOpacity, title: 'Marker', layerId: currentLayerId };
      let newMarkersToAdd = [newMarker];
      
      // Уникальное поведение для слоя Vegetation (3): создать кластер 3-5 деревьев
      if (currentLayerId === 3) {
        const clusterCount = 3 + Math.floor(Math.random() * 3); // 3-5 деревьев
        newMarkersToAdd = [];
        for (let i = 0; i < clusterCount; i++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = Math.random() * 30; // Маленький радиус для плотного кластера
          const clusteredX = pos.x + Math.cos(angle) * dist;
          const clusteredY = pos.y + Math.sin(angle) * dist;
          const sizeVar = 1 + (Math.random() - 0.5) * 0.3;
          const clusteredR = Math.max(4, markerSize * sizeVar);
          
          const clusterId = `m-${Date.now()}-${Math.random()}`;
          newMarkersToAdd.push({
            id: clusterId,
            x: clusteredX,
            y: clusteredY,
            r: clusteredR,
            color: markerColor,
            opacity: markerOpacity,
            title: 'Tree',
            layerId: currentLayerId
          });
        }
      }
      
      // Для слоя Creatures (5): добавить rotation
      if (currentLayerId === 5) {
        newMarker.rotation = Math.random() * 360;
      }
      
      const newMarkers = [...markers, ...newMarkersToAdd];
      setMarkers(newMarkers);
      // Батчинг: не добавляем в историю каждый раз при клике на режиме marker
      // История будет добавлена при переключении режима или сохранении
      setSaveStatus('unsaved');
    } else if (mode === 'text') {
      const id = `t-${Date.now()}-${Math.random()}`;
      const newTextElement = { id, x: pos.x, y: pos.y, text: 'Text', fontSize: textFontSize, color: textColor, editing: true, layerId: currentLayerId };
      const newTextElements = [...textElements, newTextElement];
      setTextElements(newTextElements);
      addToHistory(paths, markers, newTextElements);
      setEditingTextId(id);
      setEditingTextValue('Text');
      setSaveStatus('unsaved');
    } else if (mode === 'textureBrush') {
      if (!selectedTexture) {
        alert('Пожалуйста, выберите текстуру');
        return;
      }
      isDrawing.current = true;
      // Place first texture tile - snapped to grid
      const effectiveSize = textureBrushSize;
      const snappedX = Math.round(pos.x / effectiveSize) * effectiveSize;
      const snappedY = Math.round(pos.y / effectiveSize) * effectiveSize;
      
      // Store in ref instead of state to avoid expensive re-renders
      textureTilesRef.current = {
        tiles: [{ x: snappedX, y: snappedY }],
        lastX: snappedX,
        lastY: snappedY,
        textureId: selectedTexture.id,
        textureUrl: selectedTexture.url
      };
    } else if (mode === 'scatter') {
      // Scatter: создать группу маркеров вокруг точки клика
      // Оптимизация: используем ref для батчинга, не добавляем в историю каждый раз
      isDrawing.current = true; // Отмечаем что начали рисовать
      const isVegetationLayer = currentLayerId === 3;
      const clusterCount = isVegetationLayer ? (3 + Math.random() * 2 | 0) : 1;
      const newMarkers: any[] = [];
      
      for (let cluster = 0; cluster < clusterCount; cluster++) {
        for (let i = 0; i < scatterCount; i++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = Math.random() * scatterRadius;
          const x = pos.x + Math.cos(angle) * dist;
          const y = pos.y + Math.sin(angle) * dist;
          
          const sizeVar = 1 + (Math.random() - 0.5) * scatterSizeVariation;
          const r = Math.max(4, markerSize * sizeVar);
          
          const id = `m-${Date.now()}-${Math.random()}`;
          newMarkers.push({
            id,
            x,
            y,
            r,
            color: markerColor,
            opacity: markerOpacity,
            title: 'Scattered',
            layerId: currentLayerId
          });
        }
      }
      // Добавляем маркеры БЕЗ сразу добавления в историю
      const updatedMarkers = [...markers, ...newMarkers];
      setMarkers(updatedMarkers);
      setSaveStatus('unsaved');

      // Добавляем в историю только после завершения (на mouseUp)
      // см. handleMouseUp ниже
    } else if (mode === 'replace') {
      // Replace mode: начать рисовать кистью текстуры
      if (!selectedTexture) {
        alert('Пожалуйста, выберите текстуру');
        return;
      }
      isDrawing.current = true;
      drawingRef.current = [pos.x, pos.y];
    } else if (mode === 'erase') {
      isDrawing.current = true;
    }
  };

  const handleMouseMove = (e: any) => {
    const stage = stageRef.current;
    if (!stage) return;
    const stagePos = stage.getPointerPosition();
    if (!stagePos) return;
    const pos = getCanvasPos(stagePos);
    if (!pos) return;

    // Box-select в режиме select
    if (mode === 'select' && selectionStartRef.current) {
      const x = Math.min(selectionStartRef.current.x, stagePos.x);
      const y = Math.min(selectionStartRef.current.y, stagePos.y);
      const width = Math.abs(stagePos.x - selectionStartRef.current.x);
      const height = Math.abs(stagePos.y - selectionStartRef.current.y);
      setSelectionBox({ x, y, width, height });
      return;
    }

    // Панинг - перемещение при зажатой средней кнопке или pan режиме
    if (isPanning.current) {
      const dx = stagePos.x - panStartRef.current.x;
      const dy = stagePos.y - panStartRef.current.y;
      stage.position({
        x: stage.x() + dx,
        y: stage.y() + dy
      });
      panStartRef.current = { x: stagePos.x, y: stagePos.y };
      stage.batchDraw();
      return;
    }

    // Рисование
    if (mode === 'draw' && isDrawing.current && drawingRef.current) {
      drawingRef.current.push(pos.x, pos.y);
      setPaths(prev => {
        const pts = drawingRef.current?.slice() || [];
        return [{ id: '__temp__', points: pts, color: strokeColor, width: strokeWidth }, ...prev.filter(p => p.id !== '__temp__')];
      });
    }
    // Текстурная кисть - размещаем текстурные плитки под курсором
    else if (mode === 'textureBrush' && isDrawing.current && selectedTexture && textureTilesRef.current) {
      // Place a single texture tile at cursor position, snapped to grid
      const effectiveSize = textureBrushSize;
      const snappedX = Math.round(pos.x / effectiveSize) * effectiveSize;
      const snappedY = Math.round(pos.y / effectiveSize) * effectiveSize;
      
      // Check if new position is different from last one
      if (textureTilesRef.current.lastX !== snappedX || textureTilesRef.current.lastY !== snappedY) {
        // Only add if this tile position doesn't already exist
        if (!textureTilesRef.current.tiles.some(t => t.x === snappedX && t.y === snappedY)) {
          textureTilesRef.current.tiles.push({ x: snappedX, y: snappedY });
          textureTilesRef.current.lastX = snappedX;
          textureTilesRef.current.lastY = snappedY;
          
          // Schedule state update only once per frame
          if (!updateScheduledRef.current) {
            updateScheduledRef.current = true;
            requestAnimationFrame(() => {
              if (textureTilesRef.current && isDrawing.current) {
                setPaths(prev => {
                  const hasTemp = prev.some(p => p.id === '__temp_texture__');
                  if (!hasTemp && textureTilesRef.current) {
                    return [{
                      id: '__temp_texture__',
                      points: [],
                      textureId: textureTilesRef.current.textureId,
                      textureUrl: textureTilesRef.current.textureUrl,
                      isTexture: true,
                      textureTiles: [...textureTilesRef.current.tiles],
                      tileSize: textureBrushSize,
                      layerId: currentLayerId
                    }, ...prev];
                  } else if (hasTemp) {
                    return prev.map(p => 
                      p.id === '__temp_texture__' 
                        ? { ...p, textureTiles: textureTilesRef.current ? [...textureTilesRef.current.tiles] : [] }
                        : p
                    );
                  }
                  return prev;
                });
              }
              updateScheduledRef.current = false;
            });
          }
        }
      }
    }
    // Replace mode - заменять текстуры на карте
    else if (mode === 'replace' && isDrawing.current && drawingRef.current && selectedTexture) {
      drawingRef.current.push(pos.x, pos.y);
      // Рисуем текстурой с указанными параметрами
      setPaths(prev => {
        const pts = drawingRef.current?.slice() || [];
        return [{ 
          id: '__temp__', 
          points: pts, 
          textureId: selectedTexture.id,
          textureUrl: selectedTexture.url,
          isTexture: true,
          isReplace: true,
          brushSize: replaceBrushSize,
          blendMode: replaceBlendMode,
          opacity: replaceOpacity,
          width: replaceBrushSize
        }, ...prev.filter(p => p.id !== '__temp__')];
      });
    }
    // Ластик - удаление точек из линий в области курсора
    else if (mode === 'erase' && isDrawing.current) {
      const eraserRadius = 20; // Радиус ластика - был 15, увеличим чтобы проще было
      
      setPaths(prev => {
        const result: typeof prev = [];
        
        prev.forEach(path => {
          if (layers[path.layerId ?? 2]?.locked || !layers[path.layerId ?? 2]?.visible) { result.push(path); return; }
          if (path.textureTiles) {
            result.push({ ...path, textureTiles: path.textureTiles.filter((tile: any) => Math.hypot(tile.x - pos.x, tile.y - pos.y) > eraserRadius + (path.tileSize || 32) / 2) });
            return;
          }
          if (!path.points || path.points.length < 4) {
            result.push(path); // Слишком короткая линия, не трогаем
            return;
          }
          
          // Разбиваем линию на сегменты: туда где нет стирания
          let segments: number[][] = [];
          let currentSegment: number[] = [];
          
          for (let i = 0; i < path.points.length; i += 2) {
            const px = path.points[i];
            const py = path.points[i + 1];
            const dx = px - pos.x;
            const dy = py - pos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > eraserRadius) {
              // Точка снаружи ластика - добавляем в текущий сегмент
              currentSegment.push(px, py);
            } else {
              // Точка внутри ластика - если есть текущий сегмент, сохраняем его
              if (currentSegment.length >= 4) { // Минимум 2 точки = 4 числа
                segments.push([...currentSegment]);
              }
              currentSegment = [];
            }
          }
          
          // Не забываем последний сегмент
          if (currentSegment.length >= 4) {
            segments.push(currentSegment);
          }
          
          // Добавляем все сегменты как отдельные линии
          segments.forEach((seg, idx) => {
            result.push({
              ...path,
              id: idx === 0 ? path.id : `${path.id}-seg${idx}`,
              points: seg
            });
          });
        });
        
        return result;
      });
      
      // Удаляем маркеры если они в радиусе
      const newMarkers = markers.filter(m => {
        if (layers[m.layerId ?? 2]?.locked || !layers[m.layerId ?? 2]?.visible) return true;
        const dx = m.x - pos.x;
        const dy = m.y - pos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        return dist > eraserRadius;
      });
      setMarkers(newMarkers);
      
      setTextElements(previous => previous.filter(t => layers[t.layerId ?? 2]?.locked || !layers[t.layerId ?? 2]?.visible || Math.hypot(t.x - pos.x, t.y - pos.y) > eraserRadius));
      
      setSaveStatus('unsaved');
    }
  };

  const handleMouseUp = () => {
    if (isPanning.current) setViewportRevision(value => value + 1);
    isPanning.current = false;

    // Box-select завершен - найти маркеры внутри прямоугольника
    if (mode === 'select' && selectionBox && selectionStartRef.current) {
      const { x, y, width, height } = selectionBox;
      const selectedIds = markers
        .filter(m => {
          if (!layerVisibility.markers || layers[m.layerId ?? 2]?.locked || !layers[m.layerId ?? 2]?.visible) return false;
          const mx = m.x;
          const my = m.y;
          return mx >= x && mx <= x + width && my >= y && my <= y + height;
        })
        .map(m => m.id);
      
      if (selectedIds.length > 0) {
        setSelectedMarkers(selectedIds);
      } else {
        // Если ничего не выбрано, очистить выделение
        setSelectedMarkers([]);
      }
      
      setSelectionBox(null);
      selectionStartRef.current = null;
      return;
    }

    // Scatter завершен - добавить в историю ОДИН РАЗ после отпускания кнопки
    if (mode === 'scatter' && isDrawing.current) {
      addToHistory(paths, markers, textElements);
      isDrawing.current = false;
      return;
    }

    // Marker завершен - добавить в историю после отпускания кнопки (батчинг)
    if (mode === 'marker' && isDrawing.current) {
      addToHistory(paths, markers, textElements);
      isDrawing.current = false;
      return;
    }

    if (mode === 'draw' && drawingRef.current && drawingRef.current.length > 2) {
      const pts = drawingRef.current.slice();
      
      // Поведение по слоям для paths:
      // Mountains (1): полупрозрачный (opacity 0.6)
      // Roads (4): тонкая линия с круглыми концами
      let pathConfig: any = { 
        id: `p-${Date.now()}`, 
        points: pts, 
        color: strokeColor, 
        width: strokeWidth, 
        layerId: currentLayerId 
      };
      
      if (currentLayerId === 1) {
        // Mountains: полупрозрачность
        pathConfig.opacity = 0.6;
      } else if (currentLayerId === 4) {
        // Roads: тонкая линия
        pathConfig.width = Math.max(1, strokeWidth * 0.5);
        pathConfig.lineCap = 'round';
      }
      
      const newPaths = [...paths.filter(p => p.id !== '__temp__'), pathConfig];
      setPaths(newPaths);
      addToHistory(newPaths, markers, textElements);
      drawingRef.current = null;
      isDrawing.current = false;
    } else if (mode === 'textureBrush' && isDrawing.current && textureTilesRef.current && textureTilesRef.current.tiles.length > 0) {
      // Finalize texture brush - save tiles as new permanent path (adds on top, doesn't replace)
      const permanentPath = {
        id: `p-${Date.now()}`,
        points: [],
        textureId: textureTilesRef.current.textureId,
        textureUrl: textureTilesRef.current.textureUrl,
        isTexture: true,
        textureTiles: textureTilesRef.current.tiles,
        tileSize: textureBrushSize,
        layerId: currentLayerId
      };
      
      // Add new path (don't filter out temp, just add directly)
      const newPaths = [...paths, permanentPath];
      setPaths(newPaths);
      addToHistory(newPaths, markers, textElements);
      textureTilesRef.current = null;
      isDrawing.current = false;
    } else if (mode === 'replace' && drawingRef.current && drawingRef.current.length > 2 && selectedTexture) {
      const pts = drawingRef.current.slice();
      const newPaths = [...paths.filter(p => p.id !== '__temp__'), { 
        id: `p-${Date.now()}`, 
        points: pts, 
        textureId: selectedTexture.id,
        textureUrl: selectedTexture.url,
        layerId: currentLayerId,
        isTexture: true,
        isReplace: true,
        brushSize: replaceBrushSize,
        blendMode: replaceBlendMode,
        opacity: replaceOpacity
      }];
      setPaths(newPaths);
      addToHistory(newPaths, markers, textElements);
      drawingRef.current = null;
      isDrawing.current = false;
    } else if (mode === 'erase') {
      addToHistory(paths, markers, textElements);
      isDrawing.current = false;
    }
  };

  const handleWheel = (e: any) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const scaleBy = 1.05;
    let newScale = e.evt.deltaY > 0 ? oldScale / scaleBy : oldScale * scaleBy;
    
    // Limit zoom: min 0.25x (see full 4096x4096 map), max 4x
    newScale = Math.max(0.25, Math.min(4, newScale));
    
    const mousePointTo = { x: (pointer.x - stage.x()) / oldScale, y: (pointer.y - stage.y()) / oldScale };
    const newPos = { x: pointer.x - mousePointTo.x * newScale, y: pointer.y - mousePointTo.y * newScale };
    stage.scale({ x: newScale, y: newScale });
    stage.position(newPos);
    stage.batchDraw();
    setViewportRevision(value => value + 1);
  };

  const undo = () => {
    handleUndo();
  };

  const fitScreen = () => {
    const stage = stageRef.current;
    if (!stage || !mapLoaded) return;
    const view = fitMapToViewport({ width: stage.width(), height: stage.height() }, { width: mapSize.w, height: mapSize.h });
    stage.scale({ x: view.scale, y: view.scale });
    stage.position({ x: view.x, y: view.y });
    stage.batchDraw();
    setViewportRevision(value => value + 1);
  };

  const clear = () => {
    addToHistory([], [], [], null);
    setPaths([]);
    setMarkers([]);
    setBgDataUrl(null);
    setTextElements([]);
    setSaveStatus('unsaved');
  };

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setBgDataUrl(String(ev.target?.result || ''));
      setSaveStatus('unsaved');
    };
    reader.readAsDataURL(f);
  };

  // Update a marker from RightPanel
  const updateMarkerData = (updatedMarker: any) => {
    if (!updatedMarker || !updatedMarker.id) return;
    setMarkers(prev => prev.map(m => m.id === updatedMarker.id ? updatedMarker : m));
    setSaveStatus('unsaved');
  };

  const saveMap = async () => {
    if (!mapLoaded) return true;
    setSaveStatus('saving');
    setMapSaveError(null);
    try {
      if (!bookName) throw new Error('bookName is required');
      
      // Prepare map data - extract essential fields from markers
      const stage = stageRef.current;
      const canvasState = {
        x: stage?.x() ?? 0,
        y: stage?.y() ?? 0,
        scale: stage?.scaleX() ?? 1
      };
      
      const mapData = {
        version: 1,
        mapSize: mapSize,
        canvas: canvasState,
        background: bgDataUrl ? { type: 'dataUrl' as const, src: bgDataUrl } : null,
        markers: markers.map(m => ({
          ...m,
          id: m.id,
          x: m.x,
          y: m.y,
          r: m.r || markerSize,
          color: m.color || markerColor,
          opacity: m.opacity ?? markerOpacity,
          title: m.title || '',
          description: m.description || '',
          kbItem: m.kbItem || null,
          layerId: m.layerId ?? 2, // Default to Objects layer if not set
        })),
        lines: paths.map(p => ({
          ...p,
          id: p.id,
          points: p.points,
          strokeColor: p.color || strokeColor,
          strokeWidth: p.width || strokeWidth,
          layerId: p.layerId ?? 2, // Default to Objects layer if not set
          textureId: p.textureId || null,
          textureUrl: p.textureUrl || null,
          isTexture: p.isTexture || false,
          isReplace: p.isReplace || false,
          brushSize: p.brushSize || strokeWidth,
          blendMode: p.blendMode || 'normal',
          opacity: p.opacity ?? 1,
        })),
        layers: [] as any, // Compatibility with mapService schema
        layerSettings: layers,
        meta: {
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      };
      
      // Add layerVisibility to custom property
      (mapData as any).layerVisibility = layerVisibility;
      
      // Add textElements to custom property (not in standard MapData but saved)
      (mapData as any).textElements = textElements.map(t => ({
        id: t.id,
        x: t.x,
        y: t.y,
        text: t.text || '',
        fontSize: t.fontSize || textFontSize,
        color: t.color || textColor,
        layerId: t.layerId ?? 2, // Default to Objects layer if not set
      }));
      
      await saveMapService(bookName, mapData as any);
      setSaveStatus('saved');
      return true;
    } catch (err) {
      console.error('Error saving map:', err);
      setMapSaveError(err instanceof Error ? err.message : String(err));
      setSaveStatus('unsaved');
      return false;
    }
  };
  flushMapRef.current = saveMap;
  useEffect(() => {
    const flush = async () => {
      if (!await flushMapRef.current()) throw new Error('Не удалось сохранить карту. Попробуйте сохранить её вручную.');
    };
    window.__writerFlushMap = flush;
    return () => { if (window.__writerFlushMap === flush) delete window.__writerFlushMap; };
  }, [bookName]);

  // Auto-save when paths or markers change
  useEffect(() => {
    if (!mapLoaded) return;
    // Only set to unsaved if we're not already unsaved (prevent excessive re-renders)
    if (saveStatus !== 'unsaved') {
      setSaveStatus('unsaved');
    }
    
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      saveMap();
    }, 2000);
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [paths, markers, bgDataUrl, textElements, layerVisibility, layers, viewportRevision, mapLoaded]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1 }}>
      {mapLoadError && <div role="alert" style={{ padding: 8, color: '#b91c1c' }}>Не удалось загрузить карту: {mapLoadError}</div>}
      {mapSaveError && <div role="alert" style={{ padding: 8, color: '#b91c1c' }}>Не удалось сохранить карту: {mapSaveError}</div>}
      <header className="map-canvas-toolbar" style={{ backgroundColor: '#e8dcc4', padding: '8px 10px', display: 'flex', gap: 0, alignItems: 'center', borderBottom: '1px solid #c9b8a8', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
        {/* Main tools group */}
        <div style={{ display: 'flex', gap: 0, alignItems: 'center' }}>
          <button onClick={() => setMode('select')} title="Select (move objects)" style={{ padding: '6px 8px', backgroundColor: mode === 'select' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'select' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="touch_app" size={24} active={mode === 'select'} />
          </button>
          <button onClick={() => setMode('pan')} title="Pan (move map)" style={{ padding: '6px 8px', backgroundColor: mode === 'pan' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'pan' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="pan_tool" size={24} active={mode === 'pan'} />
          </button>
          <button onClick={() => setMode('draw')} title="Draw" style={{ padding: '6px 8px', backgroundColor: mode === 'draw' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'draw' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="edit" size={24} active={mode === 'draw'} />
          </button>
          <button onClick={() => setMode('erase')} title="Erase" style={{ padding: '6px 8px', backgroundColor: mode === 'erase' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'erase' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="ink_eraser" size={24} active={mode === 'erase'} />
          </button>
          <button onClick={() => setMode('marker')} title="Marker" style={{ padding: '6px 8px', backgroundColor: mode === 'marker' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'marker' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="location_on" size={24} active={mode === 'marker'} />
          </button>
          <button onClick={() => setMode('text')} title="Text" style={{ padding: '6px 8px', backgroundColor: mode === 'text' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'text' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="title" size={24} active={mode === 'text'} />
          </button>
          <button onClick={() => setMode('fill')} title="Fill closed outline or layer" style={{ padding: '6px 8px', backgroundColor: mode === 'fill' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'fill' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="format_paint" size={24} active={mode === 'fill'} />
          </button>
          
          <button onClick={() => setMode('textureBrush')} title="Texture Brush" style={{ padding: '6px 8px', backgroundColor: mode === 'textureBrush' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'textureBrush' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="texture" size={24} active={mode === 'textureBrush'} />
          </button>
          
          <button onClick={() => setMode('scatter')} title="Scatter (spread objects)" style={{ padding: '6px 8px', backgroundColor: mode === 'scatter' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'scatter' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="blur_on" size={24} active={mode === 'scatter'} />
          </button>

          <button onClick={() => setMode('replace')} title="Replace (texture blend)" style={{ padding: '6px 8px', backgroundColor: mode === 'replace' ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (mode === 'replace' ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="brush" size={24} active={mode === 'replace'} />
          </button>

          {/* Undo/Redo buttons */}
          <button 
            onClick={handleUndo} 
            disabled={historyIndex <= 0}
            title="Undo (Ctrl+Z)" 
            style={{ padding: '6px 8px', backgroundColor: 'transparent', border: '1px solid transparent', borderRadius: 2, cursor: historyIndex <= 0 ? 'not-allowed' : 'pointer', opacity: historyIndex <= 0 ? 0.4 : 1 }}>
            <MaterialIcon name="undo" size={24} />
          </button>
          <button 
            onClick={handleRedo} 
            disabled={historyIndex >= history.length - 1}
            title="Redo (Ctrl+Y)" 
            style={{ padding: '6px 8px', backgroundColor: 'transparent', border: '1px solid transparent', borderRadius: 2, cursor: historyIndex >= history.length - 1 ? 'not-allowed' : 'pointer', opacity: historyIndex >= history.length - 1 ? 0.4 : 1 }}>
            <MaterialIcon name="redo" size={24} />
          </button>

          {/* Separator */}
          <div style={{ width: 1, height: 24, backgroundColor: '#c9b8a8', margin: '0 2px', opacity: 0.3 }} />

          {/* Color/width controls */}
          <label title="Stroke Color" style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <MaterialIcon name="palette" size={24} />
            <input type="color" value={strokeColor} onChange={(e) => setStrokeColor(e.target.value)} style={{ width: 30, height: 28, border: 'none', borderRadius: 2, cursor: 'pointer', padding: 0 }} />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 4px' }}>
            <MaterialIcon name="line_start" size={20} />
            <input type="range" min="1" max="20" value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} style={{ width: 60, cursor: 'pointer' }} />
            <MaterialIcon name="line_end" size={24} />
          </div>

          {/* Separator */}
          <div style={{ width: 1, height: 24, backgroundColor: '#c9b8a8', margin: '0 2px', opacity: 0.3 }} />

          {/* Marker controls */}
          <label title="Marker Color" style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <MaterialIcon name="location_on" size={24} />
            <input type="color" value={markerColor} onChange={(e) => setMarkerColor(e.target.value)} style={{ width: 30, height: 28, border: 'none', borderRadius: 2, cursor: 'pointer', padding: 0 }} />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 4px' }}>
            <MaterialIcon name="circle" size={16} />
            <input type="range" min="4" max="20" value={markerSize} onChange={(e) => setMarkerSize(Number(e.target.value))} style={{ width: 60, cursor: 'pointer' }} />
            <MaterialIcon name="panorama_wide_angle" size={24} />
          </div>

          {/* Marker opacity control */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 4px' }}>
            <MaterialIcon name="visibility" size={16} />
            <input type="range" min="0" max="1" step="0.1" value={markerOpacity} onChange={(e) => setMarkerOpacity(Number(e.target.value))} style={{ width: 60, cursor: 'pointer' }} />
            <span style={{ fontSize: 12, color: '#704214', minWidth: 28 }}>{Math.round(markerOpacity * 100)}%</span>
          </div>
          
          {/* Texture Brush controls */}
          {mode === 'textureBrush' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', borderLeft: '1px solid #d2c198' }}>
              <MaterialIcon name="texture" size={20} />
              <select 
                value={selectedTexture?.id || ''} 
                onChange={(e) => {
                  const asset = textureAssets.find(a => a.id === e.target.value);
                  if (asset) setSelectedTexture({ id: asset.id, url: asset.path, image: asset.image });
                }}
                style={{
                  padding: '6px 8px',
                  border: '1px solid #d2c198',
                  borderRadius: 2,
                  backgroundColor: '#f5f3ed',
                  color: '#704214',
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                <option value="">-- Выбрать текстуру --</option>
                {textureAssets.map(asset => (
                  <option key={asset.id} value={asset.id}>{asset.name}</option>
                ))}
              </select>
              {selectedTexture && (
                <div style={{
                  width: 28,
                  height: 28,
                  border: '1px solid #d2c198',
                  borderRadius: 2,
                  backgroundImage: `url(${selectedTexture.url})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center'
                }} />
              )}
              {/* Texture size control */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
                <MaterialIcon name="fit_screen" size={18} />
                <input 
                  type="range" 
                  min="16" 
                  max="128" 
                  step="8"
                  value={textureBrushSize} 
                  onChange={(e) => setTextureBrushSize(Number(e.target.value))} 
                  style={{ width: 70, cursor: 'pointer' }} 
                  title="Размер текстурной плитки"
                />
                <span style={{ fontSize: 11, color: '#704214', minWidth: 32 }}>{textureBrushSize}px</span>
              </div>
            </div>
          )}
          
          {/* Scatter controls */}
          {mode === 'scatter' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', borderLeft: '1px solid #d2c198' }}>
              <MaterialIcon name="blur_on" size={20} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 10, color: '#704214', minWidth: 50 }}>
                <span>Кол:</span>
                <input 
                  type="number" 
                  min="1" 
                  max="20" 
                  value={scatterCount} 
                  onChange={(e) => setScatterCount(Number(e.target.value))}
                  style={{ width: 30, padding: '2px', border: '1px solid #d2c198', borderRadius: 2 }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 10, color: '#704214', minWidth: 60 }}>
                <span>Радиус:</span>
                <input 
                  type="range" 
                  min="10" 
                  max="200" 
                  value={scatterRadius} 
                  onChange={(e) => setScatterRadius(Number(e.target.value))}
                  style={{ width: 40 }}
                />
              </div>
            </div>
          )}

          {/* Replace mode controls */}
          {mode === 'replace' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', borderLeft: '1px solid #d2c198' }}>
              <MaterialIcon name="brush" size={20} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 10, color: '#704214', minWidth: 70 }}>
                <span>Размер:</span>
                <input 
                  type="range" 
                  min="20" 
                  max="100" 
                  value={replaceBrushSize} 
                  onChange={(e) => setReplaceBrushSize(Number(e.target.value))}
                  style={{ width: 50 }}
                />
                <span style={{ minWidth: 25 }}>{replaceBrushSize}px</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 10, color: '#704214', minWidth: 70 }}>
                <span>Режим:</span>
                <select 
                  value={replaceBlendMode} 
                  onChange={(e) => setReplaceBlendMode(e.target.value as any)}
                  style={{ padding: '2px', fontSize: 10, border: '1px solid #d2c198', borderRadius: 2 }}
                >
                  <option value="normal">Normal</option>
                  <option value="multiply">Multiply</option>
                  <option value="overlay">Overlay</option>
                  <option value="screen">Screen</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 10, color: '#704214', minWidth: 60 }}>
                <span>Прозр:</span>
                <input 
                  type="range" 
                  min="0" 
                  max="1" 
                  step="0.1" 
                  value={replaceOpacity} 
                  onChange={(e) => setReplaceOpacity(Number(e.target.value))}
                  style={{ width: 40 }}
                />
              </div>
            </div>
          )}

          {/* Text controls */}
          <label title="Text Color" style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <MaterialIcon name="text_fields" size={24} />
            <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} style={{ width: 30, height: 28, border: 'none', borderRadius: 2, cursor: 'pointer', padding: 0 }} />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 4px' }}>
            <span style={{ fontSize: 12, color: '#704214', minWidth: 16 }}>A</span>
            <input type="range" min="8" max="32" value={textFontSize} onChange={(e) => setTextFontSize(Number(e.target.value))} style={{ width: 60, cursor: 'pointer' }} />
            <span style={{ fontSize: 14, color: '#704214', minWidth: 16 }}>A</span>
          </div>

          {/* Separator */}
          <div style={{ width: 1, height: 24, backgroundColor: '#c9b8a8', margin: '0 2px', opacity: 0.3 }} />
          
          {/* Grid controls */}
          <button 
            onClick={() => setGridVisible(!gridVisible)} 
            title="Toggle Grid" 
            style={{ padding: '6px 8px', backgroundColor: gridVisible ? 'rgba(112, 66, 20, 0.1)' : 'transparent', border: '1px solid ' + (gridVisible ? '#704214' : 'transparent'), borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}
          >
            <MaterialIcon name="grid_on" size={24} active={gridVisible} />
          </button>
          {gridVisible && (
            <>
              <select 
                value={gridSize} 
                onChange={(e) => setGridSize(Number(e.target.value))}
                style={{
                  padding: '6px 8px',
                  border: '1px solid #d2c198',
                  borderRadius: 2,
                  backgroundColor: '#f5f3ed',
                  color: '#704214',
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                <option value={8}>8px</option>
                <option value={16}>16px</option>
                <option value={32}>32px</option>
              </select>
              <label title="Grid Color" style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <MaterialIcon name="palette" size={20} />
                <input 
                  type="color" 
                  value={gridColor} 
                  onChange={(e) => setGridColor(e.target.value)} 
                  style={{ width: 28, height: 24, border: 'none', borderRadius: 2, cursor: 'pointer', padding: 0 }} 
                />
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 4px' }}>
                <MaterialIcon name="opacity" size={16} />
                <input 
                  type="range" 
                  min="0" 
                  max="1" 
                  step="0.1" 
                  value={gridOpacity} 
                  onChange={(e) => setGridOpacity(Number(e.target.value))} 
                  style={{ width: 50, cursor: 'pointer' }} 
                />
                <span style={{ fontSize: 11, color: '#704214', minWidth: 28 }}>{Math.round(gridOpacity * 100)}%</span>
              </div>
            </>
          )}
          
          <div style={{ width: 1, height: 24, backgroundColor: '#c9b8a8', margin: '0 2px', opacity: 0.3 }} />
          <button onClick={undo} title="Undo" style={{ padding: '6px 8px', backgroundColor: 'transparent', border: '1px solid transparent', borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="undo" size={24} />
          </button>
          <button onClick={handleRedo} title="Redo" style={{ padding: '6px 8px', backgroundColor: 'transparent', border: '1px solid transparent', borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s' }}>
            <MaterialIcon name="redo" size={24} />
          </button>
        </div>

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* Right side buttons */}
        <div style={{ display: 'flex', gap: 0, alignItems: 'center' }}>
          <button onClick={fitScreen} disabled={!mapLoaded} title="Fit screen" style={{ padding: '6px 8px', backgroundColor: 'transparent', border: '1px solid transparent', borderRadius: 2, cursor: 'pointer' }}>
            <MaterialIcon name="fit_screen" size={24} />
          </button>
          <button onClick={clear} title="Reset" style={{ padding: '6px 8px', backgroundColor: 'transparent', border: '1px solid transparent', borderRadius: 2, cursor: 'pointer' }}>
            <MaterialIcon name="restart_alt" size={24} />
          </button>
          <button 
            onClick={saveMap}
            disabled={!mapLoaded || saveStatus === 'saved'}
            style={{ padding: '8px 12px', backgroundColor: saveStatus === 'saving' ? '#a89a8f' : '#704214', color: '#f5f3ed', border: 'none', borderRadius: 2, cursor: saveStatus === 'saved' ? 'default' : 'pointer', fontWeight: '600', fontSize: '13px', display: 'flex', gap: 4, alignItems: 'center', boxShadow: '0 2px 4px rgba(0,0,0,0.2)', transition: 'all 0.2s', opacity: saveStatus === 'saved' ? 0.7 : 1 }}>
            <MaterialIcon name="save" size={20} />
            {saveStatus === 'saving' ? 'Saving...' : 'Save Map'}
          </button>
        </div>

        <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept="image/*" onChange={handleBgUpload} />
      </header>
      <div 
        style={{ flex: 1, overflow: 'hidden', backgroundColor: '#fff' }} 
        ref={containerRef}
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
        onDrop={(e) => {
          e.preventDefault();
          if (!mapLoaded || layers[currentLayerId]?.locked || !layers[currentLayerId]?.visible) return;
          try {
            const data = JSON.parse(e.dataTransfer.getData('application/json'));
            const stage = stageRef.current;
            if (!stage || !containerRef.current) return;
            
            // Get position relative to container
            const rect = containerRef.current.getBoundingClientRect();
            const clientX = e.clientX - rect.left;
            const clientY = e.clientY - rect.top;
            
            // Convert to stage coordinates (accounting for scale and position)
            const scale = stage.scaleX();
            const stageX = (clientX - stage.x()) / scale;
            const stageY = (clientY - stage.y()) / scale;
            
            // Add marker at drop position
            const id = `m-${Date.now()}-${Math.random()}`;
            const newMarker = { 
              id, 
              x: stageX, 
              y: stageY, 
              r: markerSize, 
              color: data.color || '#3399ff',
              opacity: markerOpacity,
              title: data.title || data.name,
              // Prioritize description, then fall back to term, category:name
              description: data.description || data.term || (data.category ? `${data.category}: ${data.name}` : data.name),
              kbItem: data,
              layerId: currentLayerId,
            };
            const newMarkers = [...markers, newMarker];
            setMarkers(newMarkers);
            addToHistory(paths, newMarkers, textElements);
            setSaveStatus('unsaved');
          } catch (err) {
            console.error('Error parsing drag data:', err);
          }
        }}
      >
        <Stage width={size.w} height={size.h} draggable={false} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onWheel={handleWheel} ref={stageRef} style={{ backgroundColor: '#f5f3ed' }}>
          <Layer>
            {layerVisibility.background && layers[0]?.visible && bgImage && <KonvaImage image={bgImage} x={0} y={0} opacity={layers[0]?.opacity ?? 1} listening={false} />}
          </Layer>
          <Layer>
            {layerVisibility.lines && paths.filter(p => layers[p.layerId ?? 2]?.visible !== false).map(p => {
              // Handle texture paths - render texture tiles
              if (p.isTexture && p.textureUrl && p.textureTiles && Array.isArray(p.textureTiles)) {
                // Find the matching texture asset for rendering
                const textureImage = pathTextureImages[p.textureUrl] || textureAssets.find(ta => ta.id === p.textureId)?.image;
                if (textureImage) {
                  // Render texture tiles
                  const tileSize = p.tileSize || 32;
                  const images: React.ReactElement[] = [];
                  
                  for (let i = 0; i < p.textureTiles.length; i++) {
                    const tile = p.textureTiles[i];
                    images.push(
                      <KonvaImage
                        key={`${p.id}-tile-${i}`}
                        image={textureImage}
                        x={tile.x - tileSize / 2}
                        y={tile.y - tileSize / 2}
                        width={tileSize}
                        height={tileSize}
                        opacity={0.85}
                      />
                    );
                  }
                  return <Group key={p.id} opacity={layers[p.layerId ?? 2]?.opacity ?? 1} listening={!layers[p.layerId ?? 2]?.locked}>{images}</Group>;
                } else {
                  // Fallback if texture not found - render simple tiles
                  const tileSize = p.tileSize || 32;
                  const rects: React.ReactElement[] = [];
                  
                  for (let i = 0; i < p.textureTiles.length; i++) {
                    const tile = p.textureTiles[i];
                    rects.push(
                      <Rect
                        key={`${p.id}-rect-${i}`}
                        x={tile.x - tileSize / 2}
                        y={tile.y - tileSize / 2}
                        width={tileSize}
                        height={tileSize}
                        fill={'rgba(200,180,150,0.5)'}
                        stroke={'rgba(150,120,80,0.7)'}
                        strokeWidth={1}
                      />
                    );
                  }
                  return <Group key={p.id} opacity={layers[p.layerId ?? 2]?.opacity ?? 1} listening={!layers[p.layerId ?? 2]?.locked}>{rects}</Group>;
                }
              }
              
              // Handle old-style texture paths (with points) for backwards compatibility
              if (!p.isReplace && p.isTexture && p.textureUrl && (!p.textureTiles || p.textureTiles.length === 0) && p.points && Array.isArray(p.points)) {
                return null; // Skip old paths
              }
              
              // Check if this is a regular path
              if (!p?.points || !Array.isArray(p.points)) return null;
              
              // Handle replace paths
              if (p.isReplace) {
                const texture = pathTextureImages[p.textureUrl];
                if (!texture) return null;
                return (
                  <Shape
                    key={p.id}
                    id={p.id}
                    listening={false}
                    sceneFunc={context => {
                      const ctx = context._context;
                      const pattern = ctx.createPattern(texture, 'repeat');
                      if (!pattern || p.points.length < 4) return;
                      ctx.save();
                      ctx.beginPath(); ctx.moveTo(p.points[0], p.points[1]);
                      for (let i = 2; i < p.points.length; i += 2) ctx.lineTo(p.points[i], p.points[i + 1]);
                      ctx.strokeStyle = pattern; ctx.lineWidth = p.brushSize || 30;
                      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
                    }}
                    opacity={(p.opacity ?? 0.8) * (layers[p.layerId ?? 2]?.opacity ?? 1)}
                    globalCompositeOperation={p.blendMode === 'normal' ? 'source-over' : p.blendMode || 'source-over'}
                  />
                );
              }
              
              // Regular path
              return (
                <Line
                  key={p.id}
                  id={p.id}
                  points={p.points}
                  stroke={p.color || '#000'}
                  strokeWidth={p.width ?? 2}
                  fill={p.fill}
                  closed={p.closed || false}
                  lineCap={p.lineCap || 'round'}
                  lineJoin="round"
                  opacity={(p.opacity ?? 1) * (layers[p.layerId ?? 2]?.opacity ?? 1)}
                />
              );
            })}
            {layerVisibility.markers && markers.map((m) => {
              const markerImg = markerImages[m.id];
              const markerRadius = m.r || 8;
              const markerId = m.id;
              
              return (
              <Group key={markerId} visible={layers[m.layerId ?? 2]?.visible !== false} opacity={layers[m.layerId ?? 2]?.opacity ?? 1} listening={!layers[m.layerId ?? 2]?.locked}>
                {markerImg ? (
                  // Render image if available
                  <>
                    {/* Invisible hitbox for better clickability */}
                    <Circle
                      x={m.x}
                      y={m.y}
                      radius={Math.max(markerRadius + 4, 12)}
                      fill="transparent"
                      draggable={false}
                      onMouseEnter={() => {
                        const stage = stageRef.current;
                        if (stage && containerRef.current) {
                          const rect = containerRef.current.getBoundingClientRect();
                          const scale = stage.scaleX();
                          const currentMarker = markers.find(mk => mk.id === markerId);
                          if (!currentMarker) return;
                          const screenX = rect.left + (currentMarker.x - stage.x()) * scale;
                          const screenY = rect.top + (currentMarker.y - stage.y()) * scale;
                          setMarkerMiniView({ x: screenX, y: screenY, marker: currentMarker });
                        }
                      }}
                      onMouseLeave={() => setMarkerMiniView(null)}
                      pointerEvents="none"
                    />
                    {/* Selection highlight for image markers */}
                    {selectedMarkers.includes(markerId) && (
                      <Circle
                        x={m.x}
                        y={m.y}
                        radius={Math.max(markerRadius + 6, 14)}
                        fill="none"
                        stroke="#ff9800"
                        strokeWidth={2}
                        pointerEvents="none"
                      />
                    )}
                    {/* Actual image */}
                    <KonvaImage
                      id={m.id}
                      image={markerImg}
                      x={m.x - markerRadius}
                      y={m.y - markerRadius}
                      width={markerRadius * 2}
                      height={markerRadius * 2}
                      opacity={m.opacity !== undefined ? m.opacity : 1}
                      rotation={m.rotation || 0}
                      draggable={mode === 'marker' || mode === 'select'}
                      onClick={(e) => {
                        e.evt.stopPropagation?.();
                        const domEvt = e.evt as MouseEvent;
                        const currentMarker = markers.find(mk => mk.id === markerId);
                        if (!currentMarker) return;
                        if (domEvt.shiftKey) {
                          setSelectedMarkers(prev => prev.includes(markerId) ? prev.filter(id => id !== markerId) : [...prev, markerId]);
                        } else {
                          setSelectedMarkers([markerId]);
                        }
                        onSelectMarker?.(currentMarker);
                      }}
                      onMouseDown={(e) => {
                        e.evt.stopPropagation?.();
                      }}
                      onDragStart={(e) => {
                        isDraggingMarkers.current = true;
                        // Если маркер не выбран, выбираем только его
                        if (!selectedMarkers.includes(markerId)) {
                          setSelectedMarkers([markerId]);
                        }
                        // Сохраняем стартовые позиции всех выбранных маркеров
                        const map: { [id: string]: { x: number; y: number } } = {};
                        (selectedMarkers.includes(markerId) ? selectedMarkers : [markerId]).forEach(id => {
                          const mk = markers.find(x => x.id === id);
                          if (mk) map[id] = { x: mk.x, y: mk.y };
                        });
                        dragStartPositionsRef.current = map;
                      }}
                      onDragMove={(e) => {
                        const curX = e.target.x() + markerRadius;
                        const curY = e.target.y() + markerRadius;
                        const startPos = dragStartPositionsRef.current[markerId];
                        if (!startPos) return;
                        
                        const dx = curX - startPos.x;
                        const dy = curY - startPos.y;
                        
                        // Перемещаем все выбранные маркеры на ту же дельту
                        setMarkers(prev => prev.map(mk => {
                          const mkStart = dragStartPositionsRef.current[mk.id];
                          if (mkStart) {
                            return { ...mk, x: mkStart.x + dx, y: mkStart.y + dy };
                          }
                          return mk;
                        }));
                      }}
                      onDragEnd={(e) => {
                        isDraggingMarkers.current = false;
                        dragStartPositionsRef.current = {};
                        addToHistory(paths, markers, textElements);
                      }}
                    />
                  </>
                ) : (
                  // Render circle if no image
                  <>
                    {/* Selection highlight */}
                    {selectedMarkers.includes(markerId) && (
                      <Circle
                        x={m.x}
                        y={m.y}
                        radius={markerRadius + 3}
                        fill="none"
                        stroke="#ff9800"
                        strokeWidth={2}
                        pointerEvents="none"
                      />
                    )}
                    <Circle
                    id={markerId}
                    x={m.x}
                    y={m.y}
                    radius={markerRadius}
                    fill={m.color}
                    stroke="#5a3a1a"
                    strokeWidth={2}
                    opacity={m.opacity !== undefined ? m.opacity : 1}
                    rotation={m.rotation || 0}
                    draggable={mode === 'marker' || mode === 'select'}
                    onClick={(e) => {
                      e.evt.stopPropagation?.();
                      const domEvt = (e as any).evt as MouseEvent;
                      const currentMarker = markers.find(mk => mk.id === markerId);
                      if (!currentMarker) return;
                      if (domEvt.shiftKey) {
                        setSelectedMarkers(prev => prev.includes(markerId) ? prev.filter(id => id !== markerId) : [...prev, markerId]);
                      } else {
                        setSelectedMarkers([markerId]);
                      }
                      onSelectMarker?.(currentMarker);
                    }}
                    onMouseDown={(e) => {
                      e.evt.stopPropagation?.();
                    }}
                    onDragStart={(e) => {
                      isDraggingMarkers.current = true;
                      setSelectedMarkers([markerId]);
                    }}
                    onDragMove={(e) => {
                      const curX = e.target.x();
                      const curY = e.target.y();
                      const startPos = dragStartPositionsRef.current[markerId];
                      if (!startPos) return;
                      
                      const dx = curX - startPos.x;
                      const dy = curY - startPos.y;
                      
                      // Перемещаем все выбранные маркеры на ту же дельту
                      setMarkers(prev => {
                        const updated = prev.map(mk => {
                          const mkStart = dragStartPositionsRef.current[mk.id];
                          if (mkStart) {
                            return { ...mk, x: mkStart.x + dx, y: mkStart.y + dy };
                          }
                          return mk;
                        });
                        return updated;
                      });
                    }}
                    onDragEnd={(e) => {
                      isDraggingMarkers.current = false;
                      dragStartPositionsRef.current = {};
                      addToHistory(paths, markers, textElements);
                    }}
                    onMouseEnter={() => {
                      const stage = stageRef.current;
                      if (stage && containerRef.current) {
                        const rect = containerRef.current.getBoundingClientRect();
                        const scale = stage.scaleX();
                        const currentMarker = markers.find(mk => mk.id === markerId);
                        if (!currentMarker) return;
                        const screenX = rect.left + (currentMarker.x - stage.x()) * scale;
                        const screenY = rect.top + (currentMarker.y - stage.y()) * scale;
                        setMarkerMiniView({ x: screenX, y: screenY, marker: currentMarker });
                      }
                    }}
                    onMouseLeave={() => setMarkerMiniView(null)}
                    />
                  </>
                )}
                {/* Show text label only if no image */}
                {!markerImg && (
                  <Text
                    x={m.x - markerRadius / 2}
                    y={m.y - markerRadius / 2}
                    width={markerRadius * 2}
                    height={markerRadius * 2}
                    text={(m.title || 'M')[0]}
                    fontSize={markerRadius * 1.2}
                    fontStyle="bold"
                    fontFamily="Arial"
                    fill="#fff"
                    align="center"
                    verticalAlign="middle"
                    pointerEvents="none"
                  />
                )}
              </Group>
            );
            })}
            {/* Text Elements */}
            {layerVisibility.textElements && textElements.map(txt => (
              <Group key={txt.id} visible={layers[txt.layerId ?? 2]?.visible !== false} opacity={layers[txt.layerId ?? 2]?.opacity ?? 1} listening={!layers[txt.layerId ?? 2]?.locked}>
                <Text
                  id={txt.id}
                  x={txt.x}
                  y={txt.y}
                  text={txt.text || 'Text'}
                  fontSize={txt.fontSize || textFontSize}
                  fill={txt.color || textColor}
                  fontFamily="Arial"
                  draggable
                  onMouseDown={(e) => {
                    // Prevent multi-select - only this text should be draggable
                    e.cancelBubble = true;
                    if (e.evt.shiftKey) {
                      // Allow multi-select with Shift
                    } else {
                      // Deselect other elements
                      const stage = stageRef.current;
                      if (stage) {
                        stage.getChildren()[0]?.getChildren().forEach((layer: any) => {
                          layer.getChildren().forEach((child: any) => {
                            if (child.id && child.id !== txt.id) {
                              child.opacity(1);
                            }
                          });
                        });
                      }
                    }
                  }}
                  onDblClick={() => {
                    // Double-click to edit
                    setEditingTextId(txt.id);
                    setEditingTextValue(txt.text || '');
                  }}
                  onDragEnd={(e) => {
                    // Update position
                    const newTextElements = textElements.map(t =>
                      t.id === txt.id ? { ...t, x: e.target.x(), y: e.target.y() } : t
                    );
                    setTextElements(newTextElements);
                    // Only add to history after a short delay (when dragging stops)
                    setSaveStatus('unsaved');
                  }}
                  onContextMenu={(e) => {
                    // Right-click to delete
                    e.evt.preventDefault();
                    const newTextElements = textElements.filter(t => t.id !== txt.id);
                    setTextElements(newTextElements);
                    addToHistory(paths, markers, newTextElements);
                    setSaveStatus('unsaved');
                  }}
                />
              </Group>
            ))}
            {/* Selection box */}
            {selectionBox && (
              <Rect
                x={selectionBox.x}
                y={selectionBox.y}
                width={selectionBox.width}
                height={selectionBox.height}
                fill="rgba(100, 200, 255, 0.1)"
                stroke="#4a9eff"
                strokeWidth={2}
                dash={[5, 5]}
              />
            )}
            {/* Grid */}
            {gridVisible && (
              <>
                {Array.from({ length: Math.ceil(size.h / gridSize) + 1 }).map((_, i) => (
                  <Line
                    key={`grid-h-${i}`}
                    points={[0, i * gridSize, size.w, i * gridSize]}
                    stroke={gridColor}
                    strokeWidth={1}
                    opacity={gridOpacity}
                  />
                ))}
                {Array.from({ length: Math.ceil(size.w / gridSize) + 1 }).map((_, i) => (
                  <Line
                    key={`grid-v-${i}`}
                    points={[i * gridSize, 0, i * gridSize, size.h]}
                    stroke={gridColor}
                    strokeWidth={1}
                    opacity={gridOpacity}
                  />
                ))}
              </>
            )}
          </Layer>
        </Stage>
        {tooltip.visible && <div style={{ position: 'fixed', left: 100, top: 100, background: '#fff8e1', border: '1px solid #d2c198', borderRadius: '6px', padding: '8px 10px', fontSize: 12, fontWeight: 'bold', color: '#333', zIndex: 1000 }}>{tooltip.text}</div>}
        
        {/* Text editing modal (via Portal) */}
        {editingTextId && createPortal(
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              backgroundColor: 'rgba(0,0,0,0.3)',
              pointerEvents: 'auto'
            }}
            onMouseDown={(e) => {
              // Prevent any interaction with canvas behind modal
              e.stopPropagation();
            }}
            onClick={(e) => {
              // Don't close modal on clicks - only on explicit Save/Cancel buttons
              e.stopPropagation();
            }}
          >
            <div
              style={{
                background: 'var(--panel-bg)',
                border: '2px solid var(--accent)',
                borderRadius: 8,
                padding: 16,
                minWidth: 400,
                boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                zIndex: 10000,
                pointerEvents: 'auto'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--text-color)' }}>Edit Text</label>
              <input
                type="text"
                value={editingTextValue}
                onChange={(e) => setEditingTextValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    // Save on Enter
                    const textElem = textElements.find(t => t.id === editingTextId);
                    if (textElem && editingTextValue) {
                      const newTextElements = textElements.map(t =>
                        t.id === editingTextId ? { ...t, text: editingTextValue, editing: false } : t
                      );
                      setTextElements(newTextElements);
                      addToHistory(paths, markers, newTextElements);
                      setSaveStatus('unsaved');
                    }
                    setEditingTextId(null);
                    setEditingTextValue('');
                  } else if (e.key === 'Escape') {
                    // Cancel on Escape
                    setEditingTextId(null);
                    setEditingTextValue('');
                  }
                }}
                autoFocus
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  border: '1px solid var(--panel-border)',
                  borderRadius: 4,
                  fontSize: 14,
                  fontFamily: 'Arial',
                  boxSizing: 'border-box',
                  marginBottom: 12
                }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => {
                    if (editingTextValue) {
                      const newTextElements = textElements.map(t =>
                        t.id === editingTextId ? { ...t, text: editingTextValue, editing: false } : t
                      );
                      setTextElements(newTextElements);
                      addToHistory(paths, markers, newTextElements);
                      setSaveStatus('unsaved');
                    }
                    setEditingTextId(null);
                    setEditingTextValue('');
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    backgroundColor: 'var(--accent)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 4,
                    cursor: 'pointer',
                    fontWeight: 600
                  }}
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    setEditingTextId(null);
                    setEditingTextValue('');
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    backgroundColor: 'transparent',
                    color: 'var(--text-color)',
                    border: '1px solid var(--panel-border)',
                    borderRadius: 4,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const newTextElements = textElements.filter(t => t.id !== editingTextId);
                    setTextElements(newTextElements);
                    addToHistory(paths, markers, newTextElements);
                    setEditingTextId(null);
                    setEditingTextValue('');
                    setSaveStatus('unsaved');
                  }}
                  style={{
                    padding: '8px 12px',
                    backgroundColor: '#d32f2f',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 4,
                    cursor: 'pointer'
                  }}
                  title="Delete"
                >
                  🗑️
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
        
        {/* Mini-popup for markers (via Portal) */}
        {markerMiniView && createPortal(
          <div
            style={{
              position: 'fixed',
              left: markerMiniView.x + 8,
              top: markerMiniView.y + 8,
              zIndex: 9999,
              pointerEvents: 'none'
            }}
          >
            <div style={{
              width: 320,
              background: 'var(--panel-bg)',
              color: 'var(--text-color)',
              border: '1px solid var(--panel-border)',
              borderRadius: 6,
              padding: 10,
              boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
              position: 'relative',
              pointerEvents: 'auto'
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <strong style={{ fontSize: 14 }}>{markerMiniView.marker.title || 'Маркер'}</strong>
                <div style={{ 
                  fontSize: 12, 
                  color: 'var(--muted-text)', 
                  maxHeight: 150, 
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap',
                  wordWrap: 'break-word',
                  lineHeight: 1.4
                }}>
                  {markerMiniView.marker.description || '(без описания)'}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
});

MapCanvasComponent.displayName = 'MapCanvas';
export default MapCanvasComponent;

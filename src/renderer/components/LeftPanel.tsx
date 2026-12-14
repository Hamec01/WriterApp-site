import React, { useState, useEffect } from 'react';
import { loadTextureAssets, organizeAssets, Asset, AssetCategory } from '../services/assetsService';

interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
}

interface LeftPanelProps {
  bookName?: string;
  layers?: Layer[];
  onUploadBackground?: (file: File) => void;
  onLayerVisibilityToggle?: (layerName: string, visible: boolean) => void;
  onSelectTexture?: (textureName: string) => void;
  selectedLayerId?: number;
  onLayerSelect?: (layerId: number) => void;
  mapCanvasRef?: any;
  visibility?: Record<string, boolean>;
}

export default function LeftPanel({ bookName = 'World of Eldoria', layers = [], onUploadBackground, onLayerVisibilityToggle, onSelectTexture, selectedLayerId = 2, onLayerSelect, mapCanvasRef, visibility = {} }: LeftPanelProps) {
  const [layersExpanded, setLayersExpanded] = useState(true);
  const [bgExpanded, setBgExpanded] = useState(false);
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [assetsExpanded, setAssetsExpanded] = useState(false);
  const [textures, setTextures] = useState<Asset[]>([]);
  const [assetCategories, setAssetCategories] = useState<AssetCategory[]>([]);
  const bgFileInputRef = React.useRef<HTMLInputElement>(null);

  // Map editor layers (for map visibility toggle)
  const mapLayersVisibility = {
    lines: true,
    markers: true,
    textElements: true,
    background: true,
    ...visibility,
  };

  // Load textures when component mounts or bookName changes
  useEffect(() => {
    const effectiveBookName = bookName || 'World of Eldoria';
    const loadAssets = async () => {
      const loaded = await loadTextureAssets(effectiveBookName);
      setTextures(loaded);
      setAssetCategories(organizeAssets(loaded));
    };
    loadAssets().catch(err => console.error('[LeftPanel] Failed to load textures:', err));
  }, [bookName]);

  const displayLayers = layers;

  return (
    <aside style={{ width: 240, minWidth: 240, maxWidth: 240, height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#e8dcc4', borderRight: '1px solid #d2c198', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
      {/* Header */}
      <div style={{ padding: 16, borderBottom: '1px solid #d2c198', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', backgroundColor: '#d2c198', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', color: '#704214' }}>🗺️</div>
          <div style={{ flex: 1 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#704214' }}>{bookName}</h3>
            <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#9a7d6f' }}>Current Project</p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px' }}>
        {/* Layers */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 0', borderTop: '1px solid #d2c198' }}>
          <div
            onClick={() => setLayersExpanded(!layersExpanded)}
            style={{ cursor: 'pointer', padding: '8px 12px', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', userSelect: 'none' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(112, 66, 20, 0.05)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <p style={{ margin: 0, fontSize: 12, fontWeight: 'bold', color: '#704214', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Layers</p>
            <span style={{ transform: layersExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', fontSize: 18 }}>⋁</span>
          </div>
          {layersExpanded && (
            <div style={{ paddingLeft: 8, paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {/* Map layers visibility toggle */}
              {[
                { id: 'lines', name: '📍 Lines', icon: '📍' },
                { id: 'markers', name: '🎯 Markers', icon: '🎯' },
                { id: 'textElements', name: '📝 Text', icon: '📝' },
                { id: 'background', name: '🖼️ Background', icon: '🖼️' },
              ].map((layer) => (
                <div key={layer.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 4, backgroundColor: 'rgba(112, 66, 20, 0.05)', fontSize: 12, color: '#704214' }}>
                  <span>{layer.name}</span>
                  <button
                    onClick={() => {
                      const newVisibility = !mapLayersVisibility[layer.id as keyof typeof mapLayersVisibility];
                      onLayerVisibilityToggle?.(layer.id, newVisibility);
                    }}
                    title={mapLayersVisibility[layer.id as keyof typeof mapLayersVisibility] ? 'Hide' : 'Show'}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, padding: 0 }}
                  >
                    {mapLayersVisibility[layer.id as keyof typeof mapLayersVisibility] ? '👁️' : '🚫'}
                  </button>
                </div>
              ))}
              {/* Original layers if provided */}
              {displayLayers.length > 0 && displayLayers.map((layer) => (
                <div key={layer.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 4, backgroundColor: 'rgba(112, 66, 20, 0.05)', fontSize: 12, color: '#704214' }}>
                  <span>{layer.name}</span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      onClick={() => mapCanvasRef?.current?.toggleLayerVisibility(Number(layer.id))}
                      aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`}
                      title={layer.visible ? 'Hide' : 'Show'}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, padding: 0 }}
                    >
                      {layer.visible ? '👁️' : '🚫'}
                    </button>
                    <button
                      onClick={() => mapCanvasRef?.current?.toggleLayerLock(Number(layer.id))}
                      aria-label={`${layer.locked ? 'Unlock' : 'Lock'} ${layer.name}`}
                      title={layer.locked ? 'Unlock' : 'Lock'}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, padding: 0 }}
                    >
                      {layer.locked ? '🔒' : '🔓'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Background */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 0', borderTop: '1px solid #d2c198' }}>
          <div
            onClick={() => setBgExpanded(!bgExpanded)}
            style={{ cursor: 'pointer', padding: '8px 12px', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', userSelect: 'none' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(112, 66, 20, 0.05)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <p style={{ margin: 0, fontSize: 12, fontWeight: 'bold', color: '#704214', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Background</p>
            <span style={{ transform: bgExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', fontSize: 18 }}>⋁</span>
          </div>
          {bgExpanded && (
            <div style={{ padding: '8px 12px' }}>
              <button
                onClick={() => bgFileInputRef.current?.click()}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '2px dashed #d2c198',
                  borderRadius: 4,
                  backgroundColor: 'transparent',
                  color: '#704214',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(112, 66, 20, 0.05)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                📤 Upload Image
              </button>
              <input
                ref={bgFileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && onUploadBackground) {
                    onUploadBackground(file);
                  }
                }}
              />
            </div>
          )}
        </div>

        {/* Layer Selection & Textures */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 0', borderTop: '1px solid #d2c198' }}>
          <div
            onClick={() => setControlsExpanded(!controlsExpanded)}
            style={{ cursor: 'pointer', padding: '8px 12px', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', userSelect: 'none' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(112, 66, 20, 0.05)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <p style={{ margin: 0, fontSize: 12, fontWeight: 'bold', color: '#704214', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Layer & Textures</p>
            <span style={{ transform: controlsExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', fontSize: 18 }}>⋁</span>
          </div>
          {controlsExpanded && (
            <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Select Target Layer */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#704214', marginBottom: 6, display: 'block' }}>Target Layer:</label>
                <select
                  value={selectedLayerId}
                  onChange={(e) => onLayerSelect?.(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    border: '1px solid #d2c198',
                    borderRadius: 4,
                    backgroundColor: '#f5f3ed',
                    color: '#704214',
                    fontSize: 12,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  <option value={0}>🖼️ Background (Фон)</option>
                  <option value={1}>🌍 Terrain (Земля)</option>
                  <option value={2}>📍 Objects (Объекты)</option>
                  <option value={3}>🌲 Vegetation (Растительность)</option>
                  <option value={4}>🏠 Structures (Строения)</option>
                  <option value={5}>☁️ Overlay (Верхний слой)</option>
                </select>
              </div>

              {/* Loaded Textures */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#704214', marginBottom: 6, display: 'block' }}>Loaded Textures:</label>
                {assetCategories.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {assetCategories.map((category) => (
                      <details key={category.name} style={{ cursor: 'pointer' }}>
                        <summary 
                          style={{ 
                            fontSize: 11, 
                            fontWeight: 600, 
                            color: '#704214', 
                            padding: '4px 8px', 
                            borderRadius: 3, 
                            backgroundColor: 'rgba(112, 66, 20, 0.05)',
                            userSelect: 'none', 
                            listStylePosition: 'inside',
                            cursor: 'pointer'
                          }}
                        >
                          📁 {category.name} ({category.assets.length})
                        </summary>
                        <div style={{ paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                          {category.assets.map((asset) => (
                            <div 
                              key={asset.id}
                              onClick={() => {
                                if (mapCanvasRef?.current?.selectTextureAsset) {
                                  mapCanvasRef.current.selectTextureAsset(asset);
                                }
                                onLayerSelect?.(selectedLayerId);
                              }}
                              style={{ 
                                fontSize: 11, 
                                padding: '6px 8px', 
                                border: '1px solid #d2c198', 
                                borderRadius: 3, 
                                backgroundColor: '#f5f3ed', 
                                color: '#704214', 
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                transition: 'all 0.2s'
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = '#e8dcc4';
                                e.currentTarget.style.borderColor = '#704214';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = '#f5f3ed';
                                e.currentTarget.style.borderColor = '#d2c198';
                              }}
                            >
                              {asset.dataUrl && (
                                <img 
                                  src={asset.dataUrl} 
                                  alt={asset.name} 
                                  style={{ width: 16, height: 16, borderRadius: 2, objectFit: 'cover', flexShrink: 0 }}
                                />
                              )}
                              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {asset.name}
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: '#9a7d6f', padding: '8px 0' }}>
                    📤 Upload textures in the right panel
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Assets (kept for compatibility) */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 0', borderTop: '1px solid #d2c198' }}>
          <div
            onClick={() => setAssetsExpanded(!assetsExpanded)}
            style={{ cursor: 'pointer', padding: '8px 12px', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', userSelect: 'none' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(112, 66, 20, 0.05)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <p style={{ margin: 0, fontSize: 12, fontWeight: 'bold', color: '#704214', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Quick Tools</p>
            <span style={{ transform: assetsExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', fontSize: 18 }}>⋁</span>
          </div>
          {assetsExpanded && (
            <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                onClick={() => mapCanvasRef?.current?.fitScreen()}
                style={{
                  width: '100%',
                  padding: '6px 12px',
                  border: 'none',
                  borderRadius: 4,
                  backgroundColor: 'transparent',
                  color: '#704214',
                  fontSize: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(112, 66, 20, 0.05)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                ↔ Fit screen
              </button>
              <button
                onClick={() => { if (confirm('Очистить карту? Действие можно отменить.')) mapCanvasRef?.current?.clear(); }}
                style={{
                  width: '100%',
                  padding: '6px 12px',
                  border: 'none',
                  borderRadius: 4,
                  backgroundColor: 'transparent',
                  color: '#d9534f',
                  fontSize: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(217, 83, 79, 0.1)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                🗑️ Clear All
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

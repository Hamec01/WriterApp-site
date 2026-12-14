import React, { useState, useEffect } from 'react';
import { loadTextureAssets, saveAsset, deleteAsset, organizeAssets, Asset, AssetCategory } from '../services/assetsService';

interface RightPanelProps {
  selectedItem?: any | null;
  bookName?: string;
  onUpdateMarker?: (marker: any) => void;
  mapCanvasRef?: any;
  layers?: { id: string; name: string; visible: boolean; locked: boolean; opacity: number }[];
  onLayerSelect?: (id: number) => void;
}

export default function RightPanel({ selectedItem = null, bookName = 'Дети Арталона', onUpdateMarker, mapCanvasRef, layers = [], onLayerSelect }: RightPanelProps) {
  const [activeTab, setActiveTab] = useState<'properties' | 'knowledge' | 'layers' | 'assets'>('properties');
  const [kbData, setKbData] = useState<{ categories: any[]; items: any[] } | null>(null);
  const [editedMarker, setEditedMarker] = useState<any>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetCategories, setAssetCategories] = useState<AssetCategory[]>([]);
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);
  const [uploadLayerId, setUploadLayerId] = useState<number>(2); // Default to Objects layer
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Ensure bookName has a value
  const effectiveBookName = bookName || 'Дети Арталона';

  // When selectedItem changes, update editedMarker
  React.useEffect(() => {
    setEditedMarker(selectedItem);
  }, [selectedItem]);

  useEffect(() => {
    // Load knowledge base from API
    const loadKB = async () => {
      try {
        const res = await window.api.readFile(`books/${effectiveBookName}/knowledge.json`);
        if (res.success && res.data) {
          setKbData(JSON.parse(res.data));
        }
      } catch (e) {
        console.error('[RightPanel] Failed to load KB:', e);
      }
    };
    loadKB();
  }, [effectiveBookName]);

  // Load assets
  useEffect(() => {
    const loadAssets = async () => {
      const loaded = await loadTextureAssets(effectiveBookName);
      setAssets(loaded);
      setAssetCategories(organizeAssets(loaded));
    };
    if (effectiveBookName) {
      loadAssets().catch(err => console.error('[RightPanel] Failed to load assets:', err));
    }
  }, [effectiveBookName]);

  // Handle asset upload
  const handleAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.currentTarget.files;
    const inputElement = e.currentTarget; // Save reference before async operations
    if (!files || files.length === 0) return;
    
    setIsUploadingAsset(true);
    try {
      for (let i = 0; i < files.length; i++) {
        await saveAsset(effectiveBookName, files[i], 'textures');
      }
      // Reload assets
      const loaded = await loadTextureAssets(effectiveBookName);
      setAssets(loaded);
      setAssetCategories(organizeAssets(loaded));
      
      // Set the texture mode on MapCanvas if available
      if (mapCanvasRef?.current?.selectTextureAsset && loaded.length > 0) {
        onLayerSelect?.(uploadLayerId);
        mapCanvasRef.current.selectTextureAsset(loaded[loaded.length - 1]);
      }
    } catch (err) {
      console.error('[RightPanel] Asset upload failed:', err);
    } finally {
      setIsUploadingAsset(false);
      // Reset input with saved reference
      if (inputElement) {
        inputElement.value = '';
      }
    }
  };

  // Handle asset delete
  const handleDeleteAsset = async (relPath: string) => {
    if (!confirm(`Delete asset ${relPath}?`)) return;
    
    try {
      const success = await deleteAsset(effectiveBookName, `assets/textures/${relPath}`);
      if (success) {
        const loaded = await loadTextureAssets(effectiveBookName);
        setAssets(loaded);
        setAssetCategories(organizeAssets(loaded));
      }
    } catch (err) {
      console.error('[RightPanel] Asset delete failed:', err);
    }
  };

  return (
    <aside style={{ width: 240, minWidth: 240, maxWidth: 240, height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#e8dcc4', borderLeft: '3px solid #704214', boxShadow: '-2px 0 8px rgba(0,0,0,0.15)', position: 'relative', zIndex: 10 }}>
      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid #d2c198', backgroundColor: '#d9cfc3', flexShrink: 0 }}>
        {(['properties', 'knowledge', 'layers', 'assets'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              flex: 1,
              padding: '12px 4px',
              border: 'none',
              backgroundColor: activeTab === tab ? '#e8dcc4' : 'transparent',
              borderBottom: activeTab === tab ? '3px solid #704214' : '3px solid transparent',
              color: '#704214',
              fontSize: 12,
              fontWeight: 'bold',
              cursor: 'pointer',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              transition: 'all 0.2s',
            }}
          >
            {tab === 'properties' && 'Props'}
            {tab === 'knowledge' && 'KB'}
            {tab === 'layers' && 'Layers'}
            {tab === 'assets' && 'Assets'}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minHeight: 0, height: '100%', overflowY: 'auto', padding: 16 }}>
        {activeTab === 'properties' && (
          <div>
            {editedMarker ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#704214' }}>
                  Selected: {editedMarker.title || editedMarker.name || 'Marker'}
                </h3>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#704214', marginBottom: 6 }}>Name</label>
                  <input
                    type="text"
                    value={editedMarker.title || ''}
                    onChange={(e) => {
                      const updated = { ...editedMarker, title: e.target.value };
                      setEditedMarker(updated);
                      onUpdateMarker?.(updated);
                    }}
                    style={{
                      width: '100%',
                      padding: '6px 10px',
                      border: '1px solid #d2c198',
                      borderRadius: 4,
                      backgroundColor: '#f5f3ed',
                      color: '#704214',
                      fontSize: 12,
                      fontFamily: 'inherit',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#704214', marginBottom: 6 }}>Description</label>
                  <textarea
                    value={editedMarker.description || ''}
                    onChange={(e) => {
                      const updated = { ...editedMarker, description: e.target.value };
                      setEditedMarker(updated);
                      onUpdateMarker?.(updated);
                    }}
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '6px 10px',
                      border: '1px solid #d2c198',
                      borderRadius: 4,
                      backgroundColor: '#f5f3ed',
                      color: '#704214',
                      fontSize: 12,
                      fontFamily: 'inherit',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#704214', marginBottom: 6 }}>Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="color"
                      value={editedMarker.color || '#3399ff'}
                      onChange={(e) => {
                        const updated = { ...editedMarker, color: e.target.value };
                        setEditedMarker(updated);
                        onUpdateMarker?.(updated);
                      }}
                      style={{
                        width: 40,
                        height: 40,
                        border: '1px solid #d2c198',
                        borderRadius: 4,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    />
                    <span style={{ fontSize: 12, color: '#704214', fontFamily: 'monospace' }}>{editedMarker.color || '#3399ff'}</span>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#704214', marginBottom: 6 }}>Size</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="range"
                      min="4"
                      max="500"
                      value={editedMarker.r || 8}
                      onChange={(e) => {
                        const updated = { ...editedMarker, r: Number(e.target.value) };
                        setEditedMarker(updated);
                        onUpdateMarker?.(updated);
                      }}
                      style={{ flex: 1, cursor: 'pointer' }}
                    />
                    <span style={{ fontSize: 12, color: '#704214', minWidth: '30px', textAlign: 'right' }}>{editedMarker.r || 8}px</span>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#704214', marginBottom: 6 }}>Visibility / Opacity</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.1"
                      value={editedMarker.opacity !== undefined ? editedMarker.opacity : 1}
                      onChange={(e) => {
                        const updated = { ...editedMarker, opacity: Number(e.target.value) };
                        setEditedMarker(updated);
                        onUpdateMarker?.(updated);
                      }}
                      style={{ flex: 1, cursor: 'pointer' }}
                    />
                    <span style={{ fontSize: 12, color: '#704214', minWidth: '40px', textAlign: 'right' }}>{Math.round((editedMarker.opacity !== undefined ? editedMarker.opacity : 1) * 100)}%</span>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 20, color: '#9a7d6f', fontSize: 12 }}>
                <p>No element selected</p>
                <p>Click on a marker or element on the map to see its properties</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'knowledge' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#704214' }}>Knowledge Base</h3>
            <p style={{ margin: 0, fontSize: 12, color: '#9a7d6f', fontStyle: 'italic' }}>Drag and drop items to the map</p>
            
            {kbData && kbData.categories.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {kbData.categories.map((category) => {
                  const itemsInCategory = kbData.items.filter((item: any) => item.category === category.name || item.category === category.id);
                  if (itemsInCategory.length === 0) return null;
                  
                  return (
                    <div key={category.id || category.name}>
                      <div style={{ fontSize: 11, fontWeight: 'bold', color: '#704214', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {category.name}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {itemsInCategory.map((item: any) => (
                          <div
                            key={item.id || item.title}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = 'copy';
                              e.dataTransfer.setData('application/json', JSON.stringify({ 
                                id: item.id || item.title, 
                                name: item.title, 
                                title: item.title,
                                type: item.type || 'item', 
                                category: category.name,
                                description: item.description,
                                image: item.image || null,
                                color: item.color || '#3399ff',
                                aliases: item.aliases || [],
                                term: item.term || item.title
                              }));
                            }}
                            style={{
                              padding: '6px 10px',
                              backgroundColor: '#f0e6d2',
                              border: '1px solid #d2c198',
                              borderRadius: 4,
                              fontSize: 12,
                              color: '#704214',
                              cursor: 'grab',
                              userSelect: 'none',
                              transition: 'all 0.2s',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = '#e8dcc4';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = '#f0e6d2';
                            }}
                          >
                            {item.title}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 20, color: '#9a7d6f', fontSize: 12 }}>
                <p>No knowledge base loaded</p>
                <p>Load a book to see its knowledge base items</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'layers' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#704214' }}>Layers</h3>
            <p style={{ margin: 0, fontSize: 11, color: '#9a7d6f' }}>Manage map layers and visibility</p>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/* Layer item - simplified for MVP */}
              {layers.map(layer => (
                <div key={layer.id} style={{
                  padding: '8px 10px',
                  backgroundColor: '#f0e6d2',
                  border: '1px solid #d2c198',
                  borderRadius: 4,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 12,
                  color: '#704214'
                }}>
                  <span style={{ flex: 1 }}>{layer.name}</span>
                  <input 
                    type="checkbox" 
                    checked={layer.visible}
                    aria-label={`Show ${layer.name}`}
                    onChange={(e) => {
                      if (mapCanvasRef?.current?.toggleLayerVisibility) {
                        mapCanvasRef.current.toggleLayerVisibility(Number(layer.id));
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  />
                  <button title={layer.locked ? 'Unlock' : 'Lock'} aria-label={`${layer.locked ? 'Unlock' : 'Lock'} ${layer.name}`} onClick={() => mapCanvasRef?.current?.toggleLayerLock(Number(layer.id))}>{layer.locked ? '🔒' : '🔓'}</button>
                  <input type="range" min="0" max="1" step="0.05" value={layer.opacity} aria-label={`Opacity ${layer.name}`} style={{ width: 45 }} onChange={event => mapCanvasRef?.current?.setLayerOpacity(Number(layer.id), Number(event.target.value))} />
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'assets' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#704214' }}>Textures & Assets</h3>
            
            {/* Layer Selection */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#704214' }}>Assign to Layer:</label>
              <select 
                value={uploadLayerId}
                onChange={(e) => setUploadLayerId(Number(e.target.value))}
                style={{
                  padding: '6px 10px',
                  border: '1px solid #d2c198',
                  borderRadius: 4,
                  backgroundColor: '#f5f3ed',
                  color: '#704214',
                  fontSize: 12,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  boxSizing: 'border-box'
                }}
              >
                <option value={0}>🖼️ Background (Фон)</option>
                <option value={1}>🌍 Terrain (Земля)</option>
                <option value={2}>📍 Objects (Объекты)</option>
                <option value={3}>🌲 Vegetation (Растительность)</option>
                <option value={4}>🏠 Structures (Строения)</option>
                <option value={5}>☁️ Overlay (Верхний слой)</option>
              </select>
              <p style={{ margin: 0, fontSize: 11, color: '#9a7d6f' }}>
                Textures will be tagged with the selected layer
              </p>
            </div>
            
            {/* Upload */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label 
                style={{
                  padding: '10px 12px',
                  backgroundColor: '#d0c5ac',
                  border: '2px dashed #704214',
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#704214',
                  cursor: isUploadingAsset ? 'wait' : 'pointer',
                  opacity: isUploadingAsset ? 0.6 : 1,
                  textAlign: 'center',
                  userSelect: 'none',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  if (!isUploadingAsset) e.currentTarget.style.backgroundColor = '#c1b59d';
                }}
                onMouseLeave={(e) => {
                  if (!isUploadingAsset) e.currentTarget.style.backgroundColor = '#d0c5ac';
                }}
              >
                {isUploadingAsset ? '⏳ Uploading...' : '📤 Upload Texture'}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.gif,.webp"
                  multiple
                  onChange={handleAssetUpload}
                  disabled={isUploadingAsset}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {/* Assets list */}
            {assetCategories.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {assetCategories.map((category) => (
                  <div key={category.name}>
                    <div style={{ fontSize: 11, fontWeight: 'bold', color: '#704214', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      {category.name} ({category.assets.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {category.assets.map((asset) => (
                        <div
                          key={asset.id}
                          style={{
                            padding: '8px 10px',
                            backgroundColor: '#f0e6d2',
                            border: '1px solid #d2c198',
                            borderRadius: 4,
                            fontSize: 12,
                            color: '#704214',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            transition: 'all 0.2s'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.backgroundColor = '#e8dcc4';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor = '#f0e6d2';
                          }}
                        >
                          {asset.image && (
                            <img
                              src={asset.dataUrl}
                              alt={asset.name}
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 2,
                                objectFit: 'cover',
                                flexShrink: 0
                              }}
                            />
                          )}
                          <button onClick={() => { onLayerSelect?.(uploadLayerId); mapCanvasRef?.current?.selectTextureAsset(asset); }} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer' }} title={asset.name}>
                            {asset.name}
                          </button>
                          <button
                            onClick={() => handleDeleteAsset(asset.path)}
                            style={{
                              padding: '2px 6px',
                              backgroundColor: 'transparent',
                              border: '1px solid #c41e3a',
                              borderRadius: 2,
                              color: '#c41e3a',
                              fontSize: 11,
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              flexShrink: 0
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = '#c41e3a';
                              e.currentTarget.style.color = '#fff';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = 'transparent';
                              e.currentTarget.style.color = '#c41e3a';
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 20, color: '#9a7d6f', fontSize: 12 }}>
                <p>No textures yet</p>
                <p>Upload images to get started</p>
              </div>
            )}
          </div>
        )}

      </div>

      {/* Footer */}
      <div style={{ padding: 12, borderTop: '1px solid #d2c198', backgroundColor: 'rgba(112, 66, 20, 0.05)', fontSize: 11, color: '#704214', textAlign: 'center' }}>
        <p style={{ margin: 0 }}>Changes are saved automatically.</p>
      </div>
    </aside>
  );
}

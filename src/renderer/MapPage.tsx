import React, { useState, useRef } from 'react';
import MapCanvas, { LAYERS } from './components/MapCanvas';
import LeftPanel from './components/LeftPanel';
import RightPanel from './components/RightPanel';
import './Map.css';

export default function MapPage({ bookName }: { bookName: string | null }) {
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [bgDataUrl, setBgDataUrl] = useState<string | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<number>(2); // Default to Objects layer
  const mapCanvasRef = useRef<any>(null);
  const [layerSettings, setLayerSettings] = useState<Record<number, { visible: boolean; locked: boolean; opacity: number }>>({});
  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean>>({});
  const displayLayers = Object.values(LAYERS).map(layer => ({
    id: String(layer.id), name: layer.label, ...(layerSettings[layer.id] || { visible: true, locked: false, opacity: 1 }),
  }));

  const handleUploadBackground = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      setBgDataUrl(String(e.target?.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateMarker = (updatedMarker: any) => {
    // Update selected item
    setSelectedItem(updatedMarker);
    // Also update in MapCanvas
    if (mapCanvasRef.current && mapCanvasRef.current.updateMarker) {
      mapCanvasRef.current.updateMarker(updatedMarker);
    }
  };

  const handleLayerVisibilityToggle = (layerName: string, visible: boolean) => {
    if (mapCanvasRef.current && mapCanvasRef.current.setLayerVisibility) {
      mapCanvasRef.current.setLayerVisibility(layerName, visible);
    }
  };

  return (
    <div className="map-page" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {!bookName ? (
        <div style={{ display: 'flex', flexDirection: 'row', flex: 1, minHeight: 0, height: '100%', width: '100%' }}>
          {/* EMPTY STATE WITH LAYOUT STILL VISIBLE */}
          <div style={{ flexShrink: 0, overflow: 'hidden', height: '100%', minHeight: 0 }}>
            <LeftPanel bookName="Дети Арталона" onUploadBackground={handleUploadBackground} onLayerVisibilityToggle={handleLayerVisibilityToggle} />
          </div>
          <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', backgroundColor: '#f5f3ed', alignItems: 'center', justifyContent: 'center' }}>
            <h2>Map</h2>
            <p>Select a book to edit the map.</p>
          </div>
          <div style={{ flexShrink: 0, overflow: 'hidden', height: '100%', minHeight: 0 }}>
            <RightPanel selectedItem={null} bookName="Дети Арталона" />
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'row', flex: 1, minHeight: 0, height: '100%', width: '100%' }}>
          {/* LEFT PANEL: Layers (240px fixed) */}
          <div style={{ flexShrink: 0, overflow: 'hidden', height: '100%', minHeight: 0 }}>
            <LeftPanel 
              bookName={bookName} 
              onUploadBackground={handleUploadBackground} 
              onLayerVisibilityToggle={handleLayerVisibilityToggle}
              onSelectTexture={(textureName) => {
                // Set Texture Brush mode and select texture
                mapCanvasRef.current?.setTextureMode?.(textureName);
              }}
              selectedLayerId={selectedLayerId}
              onLayerSelect={setSelectedLayerId}
              mapCanvasRef={mapCanvasRef}
              layers={displayLayers}
              visibility={layerVisibility}
            />
          </div>

          {/* CENTER: Canvas takes most of the space */}
          <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', backgroundColor: '#f5f3ed' }}>
            <MapCanvas ref={mapCanvasRef} bookName={bookName} selectedLayerId={selectedLayerId} onSelectMarker={setSelectedItem} onUpdateMarker={handleUpdateMarker} initialBgDataUrl={bgDataUrl} onLayersChange={setLayerSettings} onVisibilityChange={setLayerVisibility} />
          </div>

          {/* RIGHT PANEL: Properties/Knowledge Base (240px fixed) */}
          <div style={{ flexShrink: 0, overflow: 'hidden', height: '100%', minHeight: 0 }}>
            <RightPanel selectedItem={selectedItem} bookName={bookName} onUpdateMarker={handleUpdateMarker} mapCanvasRef={mapCanvasRef} layers={displayLayers} onLayerSelect={setSelectedLayerId} />
          </div>
        </div>
      )}
    </div>
  );
}

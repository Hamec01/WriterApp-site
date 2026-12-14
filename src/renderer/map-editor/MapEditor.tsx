import React from 'react';
import './map-editor.css';
import LeftPanel from './LeftPanel';
import CanvasArea from './CanvasArea';
import RightPanel from './RightPanel';

export default function MapEditor({ bookName }: { bookName?: string | null }) {
  return (
    <div className="map-editor-root">
      <div className="map-editor-left">
        <LeftPanel />
      </div>
      <div className="map-editor-center">
        <CanvasArea bookName={bookName} />
      </div>
      <div className="map-editor-right">
        <RightPanel bookName={bookName} />
      </div>
    </div>
  );
}

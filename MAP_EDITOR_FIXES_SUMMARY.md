# Map Editor Fixes - Summary

## Problem
When dragging markers on the map, all markers and elements moved together instead of moving independently. This made it impossible to reposition individual markers.

## Root Cause
The issue was multi-layered:
1. **Missing select mode**: There was no dedicated "select/cursor" mode for moving objects - only "marker" mode which was for creating new markers
2. **Conflicting drag handlers**: Both the hitbox Circle and actual KonvaImage had drag handlers that conflicted
3. **Stage pan interfering**: The stage's pan handler was activating when trying to drag markers, causing the entire map to pan

## Solution Implemented

### 1. Added New "Select" Mode
- Added `'select'` mode type alongside existing modes (draw, marker, erase, pan, text, fill)
- Created a new toolbar button with `pan_tool` icon between Pan and Draw modes
- In select mode:
  - All draggable elements (markers, images) can be moved
  - No new objects are created on click
  - No drawing or erasing occurs

### 2. Fixed Marker Dragging Logic
- **KonvaImage**: Made draggable in both `marker` and `select` modes
- **Circle markers**: Made draggable in both `marker` and `select` modes
- **Hitbox Circle**: Kept non-draggable, only used for hover tooltips and mouse enter/leave detection

### 3. Prevented Stage Pan Interference
- Added check in `handleMouseDown` to detect draggable elements and skip pan activation
- Added `stopPropagation()` to marker click and mouse down events
- Added `isDraggingMarkers` ref to track when marker drag is in progress

### 4. Proper State Synchronization
- On `onDragMove`, update React state to keep marker position in sync with Konva visual position
- On `onDragEnd`, commit final position and add to undo/redo history

## Changes Made

### File: `src/renderer/components/MapCanvas.tsx`

1. **Mode type**: Added `'select'` to the union type
   ```tsx
   const [mode, setMode] = useState<'draw' | 'marker' | 'erase' | 'pan' | 'text' | 'fill' | 'select'>('pan');
   ```

2. **Toolbar button**: Added select mode button
   ```tsx
   <button onClick={() => setMode('select')} title="Select (move objects)" ...>
     <MaterialIcon name="pan_tool" size={24} active={mode === 'select'} />
   </button>
   ```

3. **KonvaImage**: Made draggable in select and marker modes
   ```tsx
   draggable={mode === 'marker' || mode === 'select'}
   ```

4. **Circle markers**: Made draggable in select and marker modes
   ```tsx
   draggable={mode === 'marker' || mode === 'select'}
   ```

5. **handleMouseDown**: Added check to skip pan in select mode
   ```tsx
   if (mode === 'select') {
     return; // Only dragging allowed
   }
   ```

6. **Event propagation**: Added `stopPropagation()` to prevent pan activation

## Result
✅ Markers now drag independently in select mode
✅ All map elements can be repositioned without panning the entire map
✅ Proper undo/redo support for marker movements
✅ No conflicts between drag operations and pan mode

## Usage
1. Click the "Select" button (hand icon) in the toolbar
2. Click and drag any marker, image marker, or other object to move it
3. Changes are automatically saved and added to undo history

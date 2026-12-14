import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import "./themes.css";
// Bridge global IPC broadcasts into the renderer EventBus
import "./bridge/ipcEventBridge";

console.log('[main.tsx] Script loaded, DOM root:', document.getElementById('root'));
const root = createRoot(document.getElementById('root')!);
console.log('[main.tsx] React root created, rendering App');
root.render(<App />);
console.log('[main.tsx] App rendered');

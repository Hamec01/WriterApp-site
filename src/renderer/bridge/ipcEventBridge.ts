// Bridge main's global broadcasts into the renderer EventBus
// This lets components that rely on EVENTS.* receive updates even if they only listen to the app-wide eventBus

import { emit, EVENTS } from "../utils/eventBus";

type Unsub = (() => void) | void;

function setupBridge() {
  const offs: Unsub[] = [];

  try {
    offs.push(window.api.on("kb-updated", (data: any) => {
      // Forward as app-level KB_UPDATED so KnowledgeBase and highlights react
      emit(EVENTS.KB_UPDATED, data);
    }));
  } catch (_) {}

  try {
    offs.push(window.api.on("scene-saved", (data: any) => {
      emit(EVENTS.SCENE_SAVED, data);
    }));
  } catch (_) {}

  try {
    offs.push(window.api.on("scene-history-saved", (data: any) => {
      emit(EVENTS.SCENE_HISTORY_SAVED, data);
    }));
  } catch (_) {}

  // Optionally expose a way to tear down in tests
  return () => {
    try { offs.forEach((off) => typeof off === 'function' && off()); } catch (_) {}
  };
}

// Initialize immediately on import
setupBridge();

export {}; 

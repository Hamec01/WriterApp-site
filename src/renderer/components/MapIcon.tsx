import React from 'react';

const paths: Record<string, string> = {
  touch_app: 'M4 3l15 10-8 1-3 7z',
  pan_tool: 'M7 11V5a1 1 0 012 0v5-7a1 1 0 012 0v7-6a1 1 0 012 0v7-4a1 1 0 012 0v7l2-2c2-1 3 1 2 2l-5 7H9l-5-7c-1-2 1-3 3-1z',
  edit: 'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',
  ink_eraser: 'M3 14L14 3l7 7-10 11H9zM8 9l8 8M9 21h13',
  location_on: 'M18 10c0 5-6 11-6 11S6 15 6 10a6 6 0 1112 0zM10 10a2 2 0 104 0 2 2 0 10-4 0',
  title: 'M4 5h16M12 5v15M8 20h8',
  text_fields: 'M3 5h11M8 5v15M16 11h6M19 11v9',
  format_paint: 'M4 11l8-8 9 9-8 8zM4 11h17M4 4l9 9M3 16c-3 3-1 6 1 5 2-1 1-3-1-5',
  texture: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  brush: 'M9 15L19 3l3 3-12 10M10 16c0 5-3 6-7 5 2-1 0-5 4-6z',
  undo: 'M3 10h11a6 6 0 010 12M3 10l5-5M3 10l5 5',
  redo: 'M21 10H10a6 6 0 000 12M21 10l-5-5M21 10l-5 5',
  palette: 'M12 3a9 9 0 100 18h2c3 0 3-4 0-4-2 0-1-3 1-3h3c5 0 3-11-6-11zM7 8h.1M12 6h.1M17 8h.1M6 13h.1',
  line_start: 'M4 6v12M4 12h16',
  line_end: 'M20 6v12M4 12h16',
  circle: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  panorama_wide_angle: 'M3 5h18v14H3zM3 16l5-5 4 4 4-6 5 7M7 8h.1',
  visibility: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 11-6 0 3 3 0 016 0',
  grid_on: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  opacity: 'M12 2C8 8 4 11 4 15a8 8 0 0016 0c0-4-4-7-8-13zM8 14v4M12 11v9',
  fit_screen: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M8 8h8v8H8z',
  restart_alt: 'M4 9a9 9 0 111 9M4 9V3M4 9h6',
  save: 'M3 3h15l3 3v15H3zM7 3v6h10V3M7 21v-8h10v8',
};

/** Local SVGs keep the offline map toolbar usable without a web-font download. */
export default function MapIcon({ name, size = 24, active = false }: { name: string; size?: number; active?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={active ? '#4a2a04' : '#704214'} strokeWidth={1.8}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, verticalAlign: 'middle' }}>
    {name === 'blur_on'
      ? [6, 12, 18].flatMap(x => [6, 12, 18].map(y => <circle key={x + '-' + y} cx={x} cy={y} r={1.3} />))
      : <path d={paths[name] || paths.touch_app} />}
  </svg>;
}

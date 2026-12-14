import React, { useEffect, useState } from 'react';
import { loadMapSettings, saveMapSettings } from '../services/mapService';
import type { MapSettings as MapSettingsType } from '../services/mapService';

export default function MapSettings({ bookName, onChange }: { bookName: string; onChange?: (s: MapSettingsType & { tooltipSize?: number }) => void }) {
  const [settings, setSettings] = useState<any>({ showTooltips: true, autoSave: true, backgroundOpacity: 1, tooltipSize: 240 });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!bookName) return;
        const s = await loadMapSettings(bookName);
        if (!mounted) return;
        // normalize tooltipSize to numeric when possible
        const norm = { ...(s || {}), tooltipSize: typeof (s as any).tooltipSize === 'number' ? (s as any).tooltipSize : ((s as any).tooltipSize === 'large' ? 360 : (s as any).tooltipSize === 'small' ? 180 : 240) };
        setSettings(norm);
        try { onChange && onChange(norm); } catch (_) {}
      } catch (err) { /* ignore */ }
    })();
    return () => { mounted = false; };
  }, [bookName]);

  async function setShowTooltips(v: boolean) {
    const next = { ...settings, showTooltips: v };
    setSettings(next);
  try { await saveMapSettings(bookName, next); } catch (err) { console.warn('saveMapSettings failed', err); }
    try { onChange && onChange(next); } catch (_) {}
  }

  async function setTooltipSize(sz: string) {
    const next = { ...settings, tooltipSize: Number(sz) } as MapSettingsType & { tooltipSize?: any };
    setSettings(next);
    try { await saveMapSettings(bookName, next); } catch (err) { console.warn('saveMapSettings failed', err); }
    try { onChange && onChange(next); } catch (_) {}
  }

  return (
    <div style={{ padding: 8 }}>
      <h4 style={{ marginTop: 0 }}>Настройки карты</h4>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={!!settings.showTooltips} onChange={(e) => setShowTooltips(e.target.checked)} />
        <span>Показывать описания при наведении</span>
      </label>
      <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
        Сохранено в map/mapSettings.json
      </div>
      <div style={{ marginTop: 8 }}>
        <label style={{ display: 'block', fontSize: 12, marginTop: 8 }}>Размер всплывающего окна</label>
        <input type="range" min={150} max={400} value={(settings as any).tooltipSize || 240} onChange={(e) => setTooltipSize(e.target.value)} />
        <div style={{ fontSize: 12, marginTop: 6 }}>Ширина: {(settings as any).tooltipSize || 240}px</div>
      </div>
    </div>
  );
}

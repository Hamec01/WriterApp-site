import React, { useEffect, useState } from 'react';
import KnowledgeBase from '../KnowledgeBase';
import { subscribe, emit } from '../utils/eventBus';
import { loadMapSettings, saveMapSettings, MapSettings } from '../services/mapService';

type SelObj = any | null;

export default function RightPanel({ bookName }: { bookName?: string | null }) {
  const [tab, setTab] = useState<'props' | 'kb' | 'settings'>('props');
  const [sel, setSel] = useState<SelObj>(null);
  const [openToItemId, setOpenToItemId] = useState<string | null>(null);
  const [settings, setSettings] = useState<MapSettings>({ showTooltips: true, autoSave: true, tooltipSize: 'normal' });

  useEffect(() => {
    const unsub = subscribe('map-selection-changed', (e:any) => {
      setSel(e.detail || null);
    });
    return () => unsub();
  }, []);

  // respond to open requests from canvas
  useEffect(() => {
    const unsub = subscribe('kb-open-item', (e:any) => {
      const id = e.detail?.id;
      if (!id) return;
      setTab('kb');
      // pass open id to KnowledgeBase via state
      setTimeout(() => setOpenToItemId(id), 20);
    });
    return () => unsub();
  }, []);

  // load settings for this book on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!bookName) return;
      try {
        const s = await loadMapSettings(bookName);
        if (!mounted) return;
        setSettings(s || { showTooltips: true, autoSave: true, tooltipSize: 'normal' });
      } catch (err) { console.warn('[RightPanel] loadMapSettings failed', err); }
    })();
    return () => { mounted = false; };
  }, [bookName]);

  // helper: persist and broadcast
  async function applySettingPatch(patch: Partial<MapSettings>) {
    const next = { ...(settings || {}), ...(patch || {}) } as MapSettings;
    setSettings(next);
    emit('map-settings-changed', next);
    if (!bookName) return;
    try { await saveMapSettings(bookName, next); } catch (err) { console.warn('[RightPanel] saveMapSettings failed', err); }
  }

  function updateProp(patch: any) {
    emit('map-edit-props', { id: sel?.id, patch });
  }

  return (
    <div className="me-right-panel">
      <div className="me-right-tabs">
        <button className={tab === 'props' ? 'active' : ''} onClick={() => setTab('props')}>Свойства</button>
        <button className={tab === 'kb' ? 'active' : ''} onClick={() => setTab('kb')}>База знаний</button>
      </div>
      <div className="me-right-content">
        {tab === 'props' && (
          <div className="me-props">
            {!sel && <div>Выберите объект на карте</div>}
            {sel && (
              <div>
                <div><strong>Тип:</strong> {sel.type}</div>
                <div style={{ marginTop: 8 }}>
                  {sel.type === 'path' && (
                    <div>
                      <label>Цвет:</label>
                      <input type="color" value={sel.props?.stroke || '#000000'} onChange={(e)=>updateProp({ props: { ...sel.props, stroke: e.target.value } })} />
                      <label style={{ marginLeft: 8 }}>Толщина:</label>
                      <input type="number" value={sel.props?.strokeWidth || 2} onChange={(e)=>updateProp({ props: { ...sel.props, strokeWidth: Number(e.target.value) } })} />
                    </div>
                  )}
                  {sel.type === 'label' && (
                    <div>
                      <label>Текст:</label>
                      <input type="text" value={sel.props?.text || ''} onChange={(e)=>updateProp({ props: { ...sel.props, text: e.target.value } })} />
                      <label style={{ marginLeft: 8 }}>Цвет:</label>
                      <input type="color" value={sel.props?.fill || '#000000'} onChange={(e)=>updateProp({ props: { ...sel.props, fill: e.target.value } })} />
                    </div>
                  )}
                  {sel.type === 'point' && (
                    <div>
                      <label>Цвет:</label>
                      <input type="color" value={sel.props?.fill || '#ff0000'} onChange={(e)=>updateProp({ props: { ...sel.props, fill: e.target.value } })} />
                      <label style={{ marginLeft: 8 }}>Размер:</label>
                      <input type="number" value={sel.props?.r || 8} onChange={(e)=>updateProp({ props: { ...sel.props, r: Number(e.target.value) } })} />
                    </div>
                  )}
                </div>
                <div style={{ marginTop: 10 }}>
                  <button onClick={() => emit('map-tool-action', { action: 'undo' })}>Undo</button>
                  <button style={{ marginLeft: 8 }} onClick={() => emit('map-tool-action', { action: 'redo' })}>Redo</button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'kb' && (
          <div style={{ marginTop: 8 }}>
            <KnowledgeBase bookName={bookName || ''} openToItemId={openToItemId} />
          </div>
        )}

        {tab === 'settings' && (
          <div style={{ marginTop: 8 }}>
            <h4>Настройки карты</h4>
            <div style={{ marginTop: 8 }}>
              <label><input type="checkbox" checked={!!settings?.showTooltips} onChange={(e) => applySettingPatch({ showTooltips: e.target.checked })} /> Показывать описания при наведении</label>
            </div>
            <div style={{ marginTop: 8 }}>
              <label>Размер тултипа: </label>
              <input type="range" min={150} max={400} value={typeof settings?.tooltipSize === 'number' ? settings.tooltipSize : 240} onChange={(e)=>applySettingPatch({ tooltipSize: Number(e.target.value) })} />
              <div style={{ fontSize: 12 }}>{typeof settings?.tooltipSize === 'number' ? settings.tooltipSize + 'px' : '240px'}</div>
            </div>
            <div style={{ marginTop: 8 }}>
              <label><input type="checkbox" checked={!!settings?.autoSave} onChange={(e)=>applySettingPatch({ autoSave: e.target.checked })} /> Автосохранение</label>
            </div>
            <div style={{ marginTop: 8 }}>
              <label>Интервал автосохранения (сек): </label>
              <input type="number" min={5} max={300} value={settings?.autoSaveInterval ?? 12} onChange={(e)=>applySettingPatch({ autoSaveInterval: Math.max(5, Math.min(300, Number(e.target.value))) })} />
            </div>
          </div>
        )}

        <div style={{ marginTop: 12 }}>
          <button onClick={() => emit('map-save-request')}>💾 Сохранить</button>
        </div>
      </div>
    </div>
  );
}

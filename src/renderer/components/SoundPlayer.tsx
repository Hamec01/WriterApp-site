// SoundPlayer.tsx
import React, { useEffect, useState } from 'react';
import { listSoundFiles } from '../services/soundService';
import { useT, useTranslation } from '../i18n/TranslationContext';

export const SoundPlayer: React.FC = () => {
  const [files, setFiles] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>('');

  useEffect(() => {
    async function fetchFiles() {
      try {
        const soundFiles = await listSoundFiles();
        setFiles(soundFiles);
        if (soundFiles.length > 0) setSelected(soundFiles[0]);
      } catch (e) {
        setFiles([]);
      }
    }
    fetchFiles();
  }, []);

  const soundPath = selected
    ? `src/renderer/assets/sounds/${selected}`
    : '';

  const t = useT();
  const { language } = useTranslation();

  return (
    <div>
      <label>{language === 'en' ? t('statusBar.music') : 'Музыка:'}</label>
      <select
        value={selected}
        onChange={e => setSelected(e.target.value)}
        style={{ marginLeft: 8 }}
      >
        {files.map(f => (
          <option key={f} value={f}>{f}</option>
        ))}
      </select>
      {selected && (
        <audio controls src={soundPath} style={{ display: 'block', marginTop: 8 }} />
      )}
    </div>
  );
};

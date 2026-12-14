import React, { useRef, useState } from "react";
import { useT, useTranslation } from './i18n/TranslationContext';

interface Props {
  bookDir: string;
  imageUrl?: string;
  onImageAdded?: (url: string) => void;
}

export default function ImageUploader({ bookDir, imageUrl, onImageAdded }: Props) {
  const [url, setUrl] = useState(imageUrl || "");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';

  // Файл выбран вручную
  async function handleSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFile(file);
  }

  // Drag & Drop
  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processFile(file);
  }

  async function processFile(file: File) {
    const relative = await (window.api as any).copyFileToAssets(bookDir, (file as any).path);
    if (!relative) return;

  // book:// протокол, чтобы картинки грузились корректно
    const finalUrl = `book://${relative}`;

    setUrl(finalUrl);
    onImageAdded?.(finalUrl);
  }

  return (
    <div
      onClick={() => fileInputRef.current?.click()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      style={{
        border: "2px dashed #ccc",
        borderRadius: 6,
        padding: 16,
        textAlign: "center",
        cursor: "pointer",
        background: "#f9f9f9",
        marginTop: 10,
      }}
    >
      {url ? (
        <img src={url} alt={isEn ? t('imageUploader.altImage') : 'Изображение'} style={{ maxWidth: "100%", maxHeight: 200 }} />
      ) : (
        <p>{isEn ? t('imageUploader.dropOrClick') : 'Перетащите сюда новую картинку или нажмите для выбора'}</p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleSelectFile}
        style={{ display: "none" }}
      />
    </div>
  );
}

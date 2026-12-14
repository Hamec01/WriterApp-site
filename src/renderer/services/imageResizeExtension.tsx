// === src/renderer/services/imageResizeExtension.tsx ===
// Расширение для Tiptap Image с интерактивными ручками изменения размера
import Image from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useState, useRef, useEffect } from 'react';

interface ImageNodeViewProps {
  node: any;
  updateAttributes: (attrs: any) => void;
  selected: boolean;
}

function ImageNodeView({ node, updateAttributes, selected }: ImageNodeViewProps) {
  const { src, alt, title, width, height } = node.attrs;
  const [isResizing, setIsResizing] = useState(false);
  const [currentWidth, setCurrentWidth] = useState<string>(width || 'auto');
  const [currentHeight, setCurrentHeight] = useState<string>(height || 'auto');
  // Refs to hold the latest width/height during drag to avoid stale state in mouseup
  const currentWidthRef = useRef<string>(width || 'auto');
  const currentHeightRef = useRef<string>(height || 'auto');
  const imgRef = useRef<HTMLImageElement>(null);
  const startPos = useRef({ x: 0, y: 0, width: 0, height: 0 });

  useEffect(() => {
    const normalizePx = (v?: string | null) => {
      if (!v) return 'auto';
      // If numeric without unit, treat as px
      if (/^\d+$/.test(v)) return `${v}px`;
      return v;
    };

    const w = normalizePx(width);
    const h = normalizePx(height);
    setCurrentWidth(w);
    setCurrentHeight(h);
    currentWidthRef.current = w;
    currentHeightRef.current = h;
  }, [width, height]);

  const handleMouseDown = (e: React.MouseEvent, corner: string) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);

    const img = imgRef.current;
    if (!img) return;

    const rect = img.getBoundingClientRect();
    startPos.current = {
      x: e.clientX,
      y: e.clientY,
      width: rect.width,
      height: rect.height,
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startPos.current.x;
      const deltaY = moveEvent.clientY - startPos.current.y;

      let newWidth = startPos.current.width;
      let newHeight = startPos.current.height;

      if (corner === 'se') {
        // Правый нижний угол — пропорциональное изменение
        const aspectRatio = startPos.current.width / startPos.current.height;
        newWidth = Math.max(50, startPos.current.width + deltaX);
        newHeight = newWidth / aspectRatio;
      } else if (corner === 'sw') {
        // Левый нижний угол
        const aspectRatio = startPos.current.width / startPos.current.height;
        newWidth = Math.max(50, startPos.current.width - deltaX);
        newHeight = newWidth / aspectRatio;
      } else if (corner === 'ne') {
        // Правый верхний угол
        const aspectRatio = startPos.current.width / startPos.current.height;
        newWidth = Math.max(50, startPos.current.width + deltaX);
        newHeight = newWidth / aspectRatio;
      } else if (corner === 'nw') {
        // Левый верхний угол
        const aspectRatio = startPos.current.width / startPos.current.height;
        newWidth = Math.max(50, startPos.current.width - deltaX);
        newHeight = newWidth / aspectRatio;
      }

      const finalWidth = `${Math.round(newWidth)}px`;
      const finalHeight = `${Math.round(newHeight)}px`;
      currentWidthRef.current = finalWidth;
      currentHeightRef.current = finalHeight;
      setCurrentWidth(finalWidth);
      setCurrentHeight(finalHeight);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      // Сохраняем размер в атрибуты узла (это запишется в HTML при сохранении)
      updateAttributes({
        width: currentWidthRef.current,
        height: currentHeightRef.current,
      });
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const wrapperStyle: React.CSSProperties = {
    position: 'relative',
    display: 'inline-block',
    margin: '12px 0',
    maxWidth: '100%',
  };

  const imgStyle: React.CSSProperties = {
    width: currentWidth === 'auto' ? 'auto' : currentWidth,
    height: currentHeight === 'auto' ? 'auto' : currentHeight,
    maxWidth: '100%',
    display: 'block',
    borderRadius: 'var(--radius, 4px)',
    boxShadow: selected ? '0 0 0 2px var(--accent)' : '0 2px 8px var(--shadow)',
    transition: 'box-shadow 0.2s ease',
  };

  const handleStyle: React.CSSProperties = {
    position: 'absolute',
    width: 12,
    height: 12,
    background: 'var(--accent)',
    border: '2px solid #fff',
    borderRadius: '50%',
    zIndex: 10,
  };

  return (
    <NodeViewWrapper style={wrapperStyle}>
      <img
        ref={imgRef}
        src={src}
        alt={alt || ''}
        title={title || ''}
        style={imgStyle}
        draggable={false}
      />
      {selected && (
        <>
          {/* Ручки изменения размера по углам */}
          <div
            onMouseDown={(e) => handleMouseDown(e, 'nw')}
            style={{ ...handleStyle, top: -4, left: -4, cursor: 'nwse-resize' }}
          />
          <div
            onMouseDown={(e) => handleMouseDown(e, 'ne')}
            style={{ ...handleStyle, top: -4, right: -4, cursor: 'nesw-resize' }}
          />
          <div
            onMouseDown={(e) => handleMouseDown(e, 'sw')}
            style={{ ...handleStyle, bottom: -4, left: -4, cursor: 'nesw-resize' }}
          />
          <div
            onMouseDown={(e) => handleMouseDown(e, 'se')}
            style={{ ...handleStyle, bottom: -4, right: -4, cursor: 'nwse-resize' }}
          />
        </>
      )}
    </NodeViewWrapper>
  );
}

export const ImageNodeWithResize = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => {
          // Try to read from style first
          const style = element.getAttribute('style') || '';
          const styleMatch = /(?:^|;)\s*width:\s*([^;]+)\s*;?/i.exec(style);
          const fromStyle = styleMatch ? styleMatch[1].trim() : null;
          const fromData = element.getAttribute('data-width');
          const fromAttr = element.getAttribute('width');
          const raw = fromStyle || fromData || fromAttr;
          if (!raw) return null;
          // Normalize numeric to px
          return /^\d+$/.test(raw) ? `${raw}px` : raw;
        },
        renderHTML: (attributes) => {
          const out: Record<string, any> = {};
          const styles: string[] = [];
          if (attributes.width) {
            styles.push(`width: ${attributes.width}`);
            out['data-width'] = attributes.width;
          }
          if (attributes.height) {
            styles.push(`height: ${attributes.height}`);
            out['data-height'] = attributes.height;
          }
          if (styles.length) out.style = styles.join('; ');
          return out;
        },
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const style = element.getAttribute('style') || '';
          const styleMatch = /(?:^|;)\s*height:\s*([^;]+)\s*;?/i.exec(style);
          const fromStyle = styleMatch ? styleMatch[1].trim() : null;
          const fromData = element.getAttribute('data-height');
          const fromAttr = element.getAttribute('height');
          const raw = fromStyle || fromData || fromAttr;
          if (!raw) return null;
          return /^\d+$/.test(raw) ? `${raw}px` : raw;
        },
        renderHTML: (attributes) => {
          // Handled together with width above to keep style consolidated
          return {};
        },
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },
}).configure({
  inline: false,
  allowBase64: true,
});

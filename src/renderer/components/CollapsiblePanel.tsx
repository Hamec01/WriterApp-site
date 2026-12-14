// === src/renderer/components/CollapsiblePanel.tsx ===
import React, { useState } from 'react';

interface Props {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export default function CollapsiblePanel({ title, defaultOpen = true, children }: Props) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div
      style={{
        marginBottom: 12,
        background: 'var(--panel-bg)',
        border: '1px solid var(--panel-border)',
        borderRadius: 10,
        overflow: 'hidden',
        boxShadow: '0 8px 20px var(--shadow)',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
        position: 'relative',
        zIndex: 0, // establish stacking context to avoid visual overlap
      }}
    >
      {/* Header */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        style={{
          padding: 12,
          fontSize: 15,
          fontWeight: 600,
          color: 'var(--text-color)',
          cursor: 'pointer',
          userSelect: 'none',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: isOpen ? 'var(--bg-color)' : 'var(--panel-bg)',
          transition: 'background 0.2s ease',
        }}
      >
        <span>{title}</span>
        <span style={{ fontSize: 18, transition: 'transform 0.2s ease', transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}>
          ▶
        </span>
      </div>

      {/* Content */}
      {isOpen && (
        <div style={{ padding: 12, borderTop: '1px solid var(--panel-border)', overflowY: 'visible' }}>
          {children}
        </div>
      )}
    </div>
  );
}

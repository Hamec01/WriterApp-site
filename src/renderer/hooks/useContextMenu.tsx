import { useCallback, useEffect, useState } from 'react';

export type ContextMenuItem = {
  id: string;
  label: string;
  disabled?: boolean;
  onClick?: () => void;
};

interface MenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
  visible: boolean;
}

export default function useContextMenu() {
  const [menu, setMenu] = useState<MenuState>({ x: 0, y: 0, items: [], visible: false });

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu((m) => ({ ...m, visible: false }));
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const open = useCallback((x: number, y: number, items: ContextMenuItem[]) => {
    setMenu({ x, y, items, visible: true });
  }, []);

  const close = useCallback(() => setMenu((m) => ({ ...m, visible: false })), []);

  return { menu, open, close, setMenu } as const;
}

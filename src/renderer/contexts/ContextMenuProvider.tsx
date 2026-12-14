import React, { createContext, useContext, useCallback, useState } from 'react';
import ContextMenu, { Item } from '../components/ContextMenu';

type ContextMenuItem = Item;

type MenuState = {
  x: number;
  y: number;
  items: ContextMenuItem[];
  visible: boolean;
};

type Ctx = {
  menu: MenuState;
  open: (x: number, y: number, items: ContextMenuItem[]) => void;
  close: () => void;
  setMenu: (m: MenuState) => void;
};

const defaultState: MenuState = { x: 0, y: 0, items: [], visible: false };
const Context = createContext<Ctx>({
  menu: defaultState,
  open: () => {},
  close: () => {},
  setMenu: () => {},
});

export const ContextMenuProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [menu, setMenuState] = useState<MenuState>(defaultState);

  const open = useCallback((x: number, y: number, items: ContextMenuItem[]) => {
    setMenuState({ x, y, items, visible: true });
  }, []);

  const close = useCallback(() => setMenuState((m) => ({ ...m, visible: false })), []);

  return (
    <Context.Provider value={{ menu, open, close, setMenu: setMenuState }}>
      {children}
      {menu.visible && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => close()} />}
    </Context.Provider>
  );
};

export function useContextMenu() {
  return useContext(Context);
}

export default Context;

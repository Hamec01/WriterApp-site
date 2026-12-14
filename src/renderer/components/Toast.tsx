import React, { useEffect, useState } from 'react';
import './Toast.css';

let globalShow: ((t: { message: string; type?: 'info'|'error'|'success' }) => void) | null = null;

export function showToast({ message, type = 'info' }: { message: string; type?: 'info'|'error'|'success' }) {
  if (globalShow) globalShow({ message, type });
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState<Array<{ id: number; message: string; type: string }>>([]);

  useEffect(() => {
    globalShow = ({ message, type = 'info' }) => {
      const id = Date.now() + Math.random();
      setToasts((s) => [...s, { id, message, type }]);
      setTimeout(() => {
        setToasts((s) => s.filter((t) => t.id !== id));
      }, 3500);
    };
    return () => { globalShow = null; };
  }, []);

  return (
    <div className="toast-root">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type} show`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

export { globalShow as _internalShow };

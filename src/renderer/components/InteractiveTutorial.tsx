import React, { useEffect, useState } from 'react';

type Step = {
  id: string;
  title: string;
  body: string;
  selector?: string; // optional element selector to highlight
};

const steps: Step[] = [
  {
    id: 'welcome',
    title: 'Добро пожаловать',
    body: 'Этот интерактивный туториал проведёт вас по основным областям приложения. Используйте Next/Back для навигации. В любой момент можно закрыть туториал.',
  },
  {
    id: 'create-book',
    title: 'Создание книги',
    body: 'Нажмите кнопку "Создать книгу", чтобы создать новую книгу в каталоге books. Это первый шаг перед созданием сцен и базы знаний.',
    selector: '#create-book-button',
  },
  {
    id: 'editor',
    title: 'Редактор',
    body: 'Это основное поле редактирования. Здесь вы будете писать сцены и смотреть подсветку терминов.',
    selector: '#editor-root, .ProseMirror',
  },
  {
    id: 'highlight',
    title: 'Включите подсветку',
    body: 'В строке состояния нажмите кнопку подсветки, чтобы включить визуальное выделение терминов из Базы знаний в тексте.',
    selector: '#highlight-toggle-button',
  },
  {
    id: 'kb',
    title: 'База знаний',
    body: 'Откройте панель Базы знаний. Здесь можно добавить термины, изображения и связи между ними.',
    selector: '#kb-panel',
  },
  {
    id: 'kb-add',
    title: 'Добавление термина',
    body: 'Добавьте новый термин в Базу знаний с помощью кнопки "Добавить термин".',
    selector: '#kb-add-term-button',
  },
  {
    id: 'finish',
    title: 'Готово',
    body: 'Туториал завершён. Приятной работы! Вы всегда можете открыть туториал снова через Help → Tutorial.',
  },
];

export default function InteractiveTutorial({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState<number>(() => {
    const stored = localStorage.getItem('tutorial_progress');
    return stored ? Math.max(0, Number(stored)) : 0;
  });

  useEffect(() => {
    localStorage.setItem('tutorial_progress', String(index));
  }, [index]);

  useEffect(() => {
    // add key handlers for Esc, ArrowRight, ArrowLeft
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        next();
      } else if (e.key === 'ArrowLeft') {
        prev();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index]);

  useEffect(() => {
    // when index changes, try to highlight target
    const s = steps[index];
    if (s && s.selector) {
      const selList = String(s.selector).split(',').map(s => s.trim());
      let el: Element | null = null;
      for (const sel of selList) {
        try { el = document.querySelector(sel); } catch (_) { el = null; }
        if (el) break;
      }
      if (el) {
        try { (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
      }
    }
  }, [index]);

  function next() {
    if (index < steps.length - 1) setIndex(i => i + 1);
    else finish();
  }
  function prev() {
    if (index > 0) setIndex(i => i - 1);
  }
  function finish() {
    // mark completed count
    try {
      const prev = Number(localStorage.getItem('tutorial_completed_count') || '0');
      localStorage.setItem('tutorial_completed_count', String(prev + 1));
    } catch (_) {}
    onClose();
  }

  const step = steps[index];

  // compute highlight rectangle
  let highlightStyle: React.CSSProperties | null = null;
  if (step && step.selector) {
    const selList = String(step.selector).split(',').map(s => s.trim());
    let el: Element | null = null;
    for (const sel of selList) {
      try { el = document.querySelector(sel); } catch (_) { el = null; }
      if (el) break;
    }
    if (el) {
      const rect = (el as HTMLElement).getBoundingClientRect();
      highlightStyle = {
        position: 'fixed',
        left: rect.left - 8,
        top: rect.top - 8,
        width: rect.width + 16,
        height: rect.height + 16,
        borderRadius: 8,
        boxShadow: '0 0 0 9999px rgba(0,0,0,0.6)',
        border: '2px solid rgba(255,200,50,0.95)',
        zIndex: 10001,
        pointerEvents: 'none',
      };
    }
  }

  return (
    <div style={{ position: 'fixed', left: 0, top: 0, right:0, bottom:0, zIndex:10000 }}>
      <div style={{ position:'absolute', left:0, top:0, right:0, bottom:0, background:'rgba(0,0,0,0.6)'}} onClick={() => { /* click background does not close */ }} />
      {highlightStyle && <div style={highlightStyle} aria-hidden />}

      <div style={{ position:'fixed', right:20, bottom:20, width:420, maxWidth:'calc(100% - 40px)', background:'var(--panel-bg)', color:'var(--text-color)', borderRadius:8, padding:16, zIndex:10002, boxShadow:'0 8px 32px rgba(0,0,0,0.3)' }}>
        <h3 style={{ marginTop:0 }}>{step?.title}</h3>
        <div style={{ maxHeight: '40vh', overflow:'auto', paddingRight:8 }}>{step?.body}</div>
        <div style={{ display:'flex', justifyContent:'space-between', marginTop:12 }}>
          <div>
            <button onClick={prev} disabled={index===0}>Back</button>
            <button onClick={next} style={{ marginLeft:8 }}>{index === steps.length -1 ? 'Finish' : 'Next'}</button>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <button onClick={() => { localStorage.setItem('tutorial_shown_choice','declined'); onClose(); }}>Skip</button>
            <button onClick={() => { localStorage.setItem('tutorial_shown_choice','declined'); onClose(); }}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

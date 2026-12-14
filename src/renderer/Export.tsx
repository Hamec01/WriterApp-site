import React, { useEffect } from "react";
import { useT, useTranslation } from './i18n/TranslationContext';
import { jsPDF } from "jspdf";
import { Document, Packer, Paragraph, HeadingLevel } from "docx";
import { saveAs } from "file-saver";

interface Props {
  bookName: string | null;
  booksDir: string;
}

export default function Export({ bookName, booksDir }: Props) {
  const t = useT();
  const { language } = useTranslation();
  const isEn = language === 'en';
  if (!bookName) {
    return <p style={{ opacity: 0.6 }}>{language === 'en' ? t('export.selectBook') : 'Выберите книгу для экспорта.'}</p>;
  }

  const structurePath = `${booksDir}/${bookName}/structure.json`;

  // ===== Экспорт в PDF =====
  async function exportPDF() {
    try {
      const structRes = await window.api.readJson(structurePath);
  if (!structRes.success) return alert(language === 'en' ? t('export.structureReadError') : 'Ошибка чтения структуры');
      const struct = structRes.data;

      const doc = new jsPDF();
      doc.setFont("times", "normal");
      doc.setFontSize(14);

  // Заголовок книги
  doc.text(language === 'en' ? `${t('export.book')}: ${bookName}` : `Книга: ${bookName}`, 20, 20);

      let y = 40;
      for (const part of struct.parts || []) {
        doc.setFontSize(16);
        doc.text(language === 'en' ? `${t('export.part')}: ${part.title}` : `Часть: ${part.title}`, 20, y);
        y += 12;

        for (const ch of part.chapters || []) {
          doc.setFontSize(14);
          doc.text(language === 'en' ? `${t('export.chapter')}: ${ch.title}` : `Глава: ${ch.title}`, 30, y);
          y += 10;

          for (const sc of ch.scenes || []) {
            const scenePath = `${booksDir}/${bookName}/chapters/${sc.title}.txt`;
            const res = await window.api.readFile(scenePath);

            if (res.success && res.data) {
              doc.setFontSize(12);
              const lines = doc.splitTextToSize(res.data, 170);
              doc.text(lines, 40, y);
              y += lines.length * 7;

              // если дошли до низа страницы
              if (y > 270) {
                doc.addPage();
                y = 20;
              }
            }
          }
        }
      }

      doc.save(`${bookName}.pdf`);
    } catch (e) {
      alert((language === 'en') ? `${t('export.pdfError')}: ${String(e)}` : 'Ошибка экспорта PDF: ' + e);
    }
  }

  // ===== Экспорт в DOCX =====
  async function exportDOCX() {
    try {
      const structRes = await window.api.readJson(structurePath);
  if (!structRes.success) return alert(language === 'en' ? t('export.structureReadError') : 'Ошибка чтения структуры');
      const struct = structRes.data;

      const paragraphs: Paragraph[] = [];
  paragraphs.push(new Paragraph({ text: language === 'en' ? `${t('export.book')}: ${bookName}` : `Книга: ${bookName}`, heading: HeadingLevel.HEADING_1 }));

      for (const part of struct.parts || []) {
        paragraphs.push(new Paragraph({ text: `Часть: ${part.title}`, heading: HeadingLevel.HEADING_2 }));

        for (const ch of part.chapters || []) {
          paragraphs.push(new Paragraph({ text: `Глава: ${ch.title}`, heading: HeadingLevel.HEADING_3 }));

          for (const sc of ch.scenes || []) {
            const scenePath = `${booksDir}/${bookName}/chapters/${sc.title}.txt`;
            const res = await window.api.readFile(scenePath);

            if (res.success && res.data) {
                paragraphs.push(new Paragraph({ text: res.data }));
            }
          }
        }
      }

      const doc = new Document({
        sections: [{ children: paragraphs }],
      });

      const blob = await Packer.toBlob(doc);
      saveAs(blob, `${bookName}.docx`);
    } catch (e) {
      alert("Ошибка экспорта DOCX: " + e);
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ marginBottom: 8 }}>
        <svg style={{ verticalAlign: 'middle', marginRight: 8 }} width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><path d="M7 10l5-5 5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><path d="M12 5v12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
        {isEn ? t('export.title') : 'Экспорт книги'}
      </h3>
      <button
        onClick={exportPDF}
        style={{
          marginRight: 8,
          padding: "6px 12px",
          background: "#ef4444",
          color: "white",
          border: "none",
          borderRadius: 4,
          cursor: "pointer",
        }}
      >
  {isEn ? (<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>{t('export.pdf')}</span>) : (<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>В PDF</span>)}
      </button>
      <button
        onClick={exportDOCX}
        style={{
          padding: "6px 12px",
          background: "#3b82f6",
          color: "white",
          border: "none",
          borderRadius: 4,
          cursor: "pointer",
        }}
      >
  {isEn ? (<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7v11a2 2 0 0 0 2 2h14V7H5a2 2 0 0 0-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>{t('export.docx')}</span>) : (<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7v11a2 2 0 0 0 2 2h14V7H5a2 2 0 0 0-2 2z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>В DOCX</span>)}
      </button>

      {/* ================= main-process export (uses export-run IPC) ================= */}
  <div style={{ marginTop: 16, padding: 12, border: '1px solid #eee', borderRadius: 6 }}>
    <div style={{ marginBottom: 8, fontWeight: 600 }}>{isEn ? `${t('export.title')} (main)` : 'Экспорт (через main)'}</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" defaultChecked id="fmt-html" /> HTML
          </label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" defaultChecked id="fmt-md" /> MD
          </label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" id="fmt-pdf" /> PDF
          </label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" id="fmt-docx" /> DOCX
          </label>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
            <button
            onClick={async () => {
              const fmts: string[] = [];
              if ((document.getElementById('fmt-html') as HTMLInputElement).checked) fmts.push('html');
              if ((document.getElementById('fmt-md') as HTMLInputElement).checked) fmts.push('md');
              if ((document.getElementById('fmt-pdf') as HTMLInputElement).checked) fmts.push('pdf');
              if ((document.getElementById('fmt-docx') as HTMLInputElement).checked) fmts.push('docx');
              try {
                          const res = await window.api.exportRun!(bookName!, fmts);
                          if (!res.success) return alert((language === 'en') ? `${t('export.exportError')}: ${String(res.error)}` : 'Ошибка экспорта: ' + res.error);
                          const paths = (res.data?.files || []).map((f: any) => f.path).join(', ');
                          if (isEn) {
                            alert(`${t('export.exportCompleteFiles')}: ${paths || '—'}`);
                          } else {
                            alert('Экспорт завершён. Файлы: ' + (paths || '—'));
                          }
              } catch (e) {
                          alert((isEn) ? `${t('export.callExportError')}: ${String(e)}` : 'Ошибка вызова экспорта: ' + e);
              }
            }}
            style={{ padding: '6px 12px', background: '#10b981', color: 'white', border: 'none', borderRadius: 4 }}
          >
            {isEn ? (<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 22s4-8 10-10 10-10 10-10-8 4-10 10S2 22 2 22z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>{t('export.title')} (main)</span>) : (<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>Экспорт (через main)</span>)}
          </button>
          <div id="export-status" style={{ flex: 1, color: '#666' }}>{isEn ? t('export.statusWaiting') : 'Статус: ожидает'}</div>
        </div>
        <div style={{ marginTop: 8, maxHeight: 160, overflow: 'auto', background: '#fafafa', padding: 8, borderRadius: 4 }} id="export-log"></div>
      </div>
    </div>
  );
}

const fs = require('fs').promises;
const path = require('path');
const { fileURLToPath } = require('url');
const { createHash } = require('crypto');
const { parseFragment } = require('parse5');

const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (node, name) => node.attrs?.[name] || '';
const textOf = node => node.text !== undefined ? node.text : (node.children || []).map(textOf).join('');
const styleOf = node => Object.fromEntries(attr(node, 'style').split(';').filter(part => part.includes(':')).map(part => {
  const index = part.indexOf(':'); return [part.slice(0, index).trim().toLowerCase(), part.slice(index + 1).trim()];
}));
const childrenOf = node => node.children || [];
const VOID = new Set(['br', 'img', 'hr', 'wbr', 'col']);

function exportName(bundle, extension, requested) {
  const title = String(requested || (bundle.meta.title || 'book') + '.' + extension).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(title) ? '_' + title : title || 'book.' + extension;
}

function imageSize(data, mime) {
  if (mime === 'image/png' && data.length >= 24) return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (mime === 'image/gif' && data.length >= 10) return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (mime === 'image/jpeg') {
    let offset = 2;
    while (offset + 8 < data.length) {
      if (data[offset] !== 255) { offset++; continue; }
      const marker = data[offset + 1], size = data.readUInt16BE(offset + 2);
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) return { width: data.readUInt16BE(offset + 7), height: data.readUInt16BE(offset + 5) };
      if (size < 2) break;
      offset += size + 2;
    }
  }
  return { width: 480, height: 320 };
}

async function prepareBundle(bundle, options = {}) {
  const images = [], byHash = new Map();
  const root = path.resolve(bundle.bookDir);
  const inside = file => {
    const relative = path.relative(root, file);
    return !relative.startsWith('..') && !path.isAbsolute(relative);
  };
  async function readImage(source, scenePath) {
    let data, mime;
    if (/^data:image\//i.test(source)) {
      const match = /^data:(image\/[^;,]+)(;base64)?,([\s\S]*)$/i.exec(source);
      if (!match) throw new Error('Некорректное изображение');
      mime = match[1].toLowerCase();
      data = match[2] ? Buffer.from(match[3], 'base64') : Buffer.from(decodeURIComponent(match[3]));
    } else {
      let candidate;
      if (/^file:/i.test(source)) candidate = fileURLToPath(source);
      else if (/^https?:/i.test(source)) throw new Error('Сохраните внешнее изображение в книгу перед экспортом: ' + source);
      else {
        let relative = decodeURIComponent(source.replace(/^book:\/\//i, '').split(/[?#]/)[0]).replace(/\\/g, '/');
        const prefix = path.basename(root) + '/';
        if (relative.startsWith(prefix)) relative = relative.slice(prefix.length);
        const candidates = [path.resolve(root, relative), path.resolve(root, path.dirname(scenePath || ''), relative)];
        for (const file of candidates) {
          if (inside(file) && await fs.stat(file).then(stat => stat.isFile()).catch(() => false)) { candidate = file; break; }
        }
      }
      if (!candidate || !inside(path.resolve(candidate))) throw new Error('Изображение вне папки книги или отсутствует: ' + source);
      data = await fs.readFile(candidate);
      const extension = path.extname(candidate).toLowerCase();
      mime = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.bmp': 'image/bmp' })[extension];
    }
    if (!mime || !data.length) throw new Error('Неподдерживаемое изображение: ' + source.slice(0, 100));
    if (!['image/png', 'image/jpeg', 'image/gif'].includes(mime) && options.convertImage) {
      const converted = await options.convertImage(data);
      if (!converted?.length) throw new Error('Не удалось преобразовать изображение');
      data = converted; mime = 'image/png';
    }
    const hash = createHash('sha256').update(mime).update(data).digest('hex');
    if (byHash.has(hash)) return byHash.get(hash);
    const extension = ({ 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' })[mime] || mime.slice(6);
    const image = { id: 'image-' + (images.length + 1), name: 'image-' + (images.length + 1) + '.' + extension, mime, data, ...imageSize(data, mime) };
    image.dataUrl = 'data:' + mime + ';base64,' + data.toString('base64');
    images.push(image); byHash.set(hash, image);
    return image;
  }
  async function convert(node, scenePath) {
    if (node.nodeName === '#text') return { text: node.value };
    if (!node.tagName) return { tag: 'root', attrs: {}, children: (await Promise.all((node.childNodes || []).map(child => convert(child, scenePath)))).filter(Boolean) };
    if (['script', 'iframe', 'object', 'embed', 'style'].includes(node.tagName)) return null;
    const attrs = Object.fromEntries((node.attrs || []).filter(a => !/^on/i.test(a.name) && !['srcset', 'contenteditable'].includes(a.name)).map(a => [a.name, a.value]));
    if (node.tagName === 'img') {
      if (options.includeImages === false) return null;
      const image = await readImage(attrs.src || '', scenePath);
      attrs.src = image.dataUrl;
      return { tag: 'img', attrs, imageId: image.id, children: [] };
    }
    if (attrs.href && !/^(https?:|mailto:|#)/i.test(attrs.href)) delete attrs.href;
    return { tag: node.tagName, attrs, children: (await Promise.all((node.childNodes || []).map(child => convert(child, scenePath)))).filter(Boolean) };
  }
  const chapters = [];
  // Keep image names and manifest ordering deterministic.
  for (const chapter of bundle.chapters) {
    const scenes = [];
    for (const scene of chapter.scenes) {
      const tree = await convert(parseFragment(scene.html || ''), scene.path);
      scenes.push({ ...scene, tree, html: serialize(tree) });
    }
    chapters.push({ ...chapter, scenes });
  }
  return { ...bundle, chapters, images };
}

function serialize(node, imageSrc = image => image.attrs.src) {
  if (node.text !== undefined) return escape(node.text);
  const content = childrenOf(node).map(child => serialize(child, imageSrc)).join('');
  if (node.tag === 'root') return content;
  const attrs = { ...node.attrs };
  if (node.tag === 'img') attrs.src = imageSrc(node);
  const attributes = Object.entries(attrs).map(([name, value]) => ' ' + name + '="' + escape(value) + '"').join('');
  return '<' + node.tag + attributes + (VOID.has(node.tag) ? ' />' : '>' + content + '</' + node.tag + '>');
}

function renderHtml(bundle) {
  let body = '<h1>' + escape(bundle.meta.title || '') + '</h1>';
  for (const chapter of bundle.chapters) {
    body += '<section class="chapter"><h2>' + escape(chapter.title) + '</h2>';
    for (const scene of chapter.scenes) body += '<article>' + (scene.title === chapter.title ? '' : '<h3>' + escape(scene.title) + '</h3>') + scene.html + '</article>';
    body += '</section>';
  }
  return '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"/><title>' + escape(bundle.meta.title || '') +
    '</title><style>' + (bundle.style || '') + 'img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px}blockquote{margin-left:24px;padding-left:12px;border-left:3px solid #aaa}p{orphans:2;widows:2}</style></head><body>' + body + '</body></html>';
}

async function writeHtml(bundle, targetDir, fileName) {
  await fs.mkdir(targetDir, { recursive: true });
  const output = path.join(targetDir, exportName(bundle, 'html', fileName));
  await fs.writeFile(output, renderHtml(bundle), 'utf8');
  return output;
}

async function writeDocx(bundle, targetDir, fileName) {
  const d = require('docx');
  const images = new Map(bundle.images.map(image => [image.id, image]));
  const numbering = [];
  const color = value => {
    if (!value) return undefined;
    if (/^#[0-9a-f]{6}$/i.test(value)) return value.slice(1);
    if (/^#[0-9a-f]{3}$/i.test(value)) return value.slice(1).split('').map(char => char + char).join('');
    const rgb = /rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)/i.exec(value);
    return rgb ? rgb.slice(1).map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('') : undefined;
  };
  function runStyle(node, inherited) {
    const style = styleOf(node), next = { ...inherited };
    if (['strong', 'b', 'th'].includes(node.tag) || /bold|[6-9]00/.test(style['font-weight'] || '')) next.bold = true;
    if (['em', 'i'].includes(node.tag) || style['font-style'] === 'italic') next.italics = true;
    if (node.tag === 'u' || /underline/.test(style['text-decoration'] || '')) next.underline = {};
    if (['s', 'del', 'strike'].includes(node.tag) || /line-through/.test(style['text-decoration'] || '')) next.strike = true;
    if (node.tag === 'sup') next.superScript = true;
    if (node.tag === 'sub') next.subScript = true;
    if (node.tag === 'code') next.font = 'Consolas';
    if (style['font-family']) next.font = style['font-family'].split(',')[0].replace(/["']/g, '').trim();
    if (style['font-size']) next.size = Math.round(parseFloat(style['font-size']) * (/pt$/.test(style['font-size']) ? 2 : 1.5));
    if (color(style.color)) next.color = color(style.color);
    if (color(style['background-color'])) next.shading = { fill: color(style['background-color']) };
    return next;
  }
  function inline(nodes, inherited = {}) {
    return nodes.flatMap(node => {
      if (node.text !== undefined) return [new d.TextRun({ text: node.text, ...inherited })];
      const marks = runStyle(node, inherited);
      if (node.tag === 'br') return [new d.TextRun({ break: 1 })];
      if (node.tag === 'img') {
        const image = images.get(node.imageId), style = styleOf(node);
        const pixels = (value, fallback, available) => {
          if (!value || value === 'auto') return fallback;
          const number = parseFloat(value);
          if (!Number.isFinite(number)) return fallback;
          if (/%$/.test(value)) return available * number / 100;
          if (/pt$/.test(value)) return number * 96 / 72;
          if (/cm$/.test(value)) return number * 96 / 2.54;
          if (/mm$/.test(value)) return number * 96 / 25.4;
          if (/in$/.test(value)) return number * 96;
          return number;
        };
        const desiredWidth = pixels(style.width || attr(node, 'width'), image.width, 600);
        const desiredHeight = pixels(style.height || attr(node, 'height'), desiredWidth * image.height / image.width, 800);
        const scale = Math.min(1, 600 / desiredWidth, 800 / desiredHeight);
        const type = image.mime === 'image/jpeg' ? 'jpg' : image.mime.slice(6);
        if (!['jpg', 'png', 'gif', 'bmp'].includes(type)) throw new Error('DOCX: преобразуйте изображение в PNG или JPEG');
        return [new d.ImageRun({ type, data: image.data, transformation: { width: Math.max(1, Math.round(desiredWidth * scale)), height: Math.max(1, Math.round(desiredHeight * scale)) },
          altText: { name: attr(node, 'alt') || image.name, title: attr(node, 'title'), description: attr(node, 'alt') } })];
      }
      const runs = inline(childrenOf(node), marks);
      return node.tag === 'a' && attr(node, 'href') ? [new d.ExternalHyperlink({ link: attr(node, 'href'), children: runs })] : runs;
    });
  }
  function paragraph(node, extra = {}, inherited = {}) {
    const style = styleOf(node);
    const heading = /^h([1-6])$/.exec(node.tag);
    return new d.Paragraph({ children: inline(childrenOf(node), runStyle(node, inherited)),
      ...(heading ? { heading: d.HeadingLevel['HEADING_' + heading[1]], keepNext: true } : {}),
      ...(style['text-align'] ? { alignment: ({ center: d.AlignmentType.CENTER, right: d.AlignmentType.RIGHT, justify: d.AlignmentType.JUSTIFIED, left: d.AlignmentType.LEFT })[style['text-align']] } : {}),
      spacing: { after: 120, ...(style['line-height'] && /^\d+(\.\d+)?$/.test(style['line-height']) ? { line: Math.round(Number(style['line-height']) * 240) } : {}) },
      ...extra });
  }
  const blockTags = new Set(['p', 'div', 'section', 'article', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ul', 'ol', 'table']);
  function blocks(nodes, extra = {}, inherited = {}, depth = 0) {
    const result = [], pending = [];
    const flush = () => { if (pending.length && pending.some(n => n.tag || textOf(n).trim())) result.push(paragraph({ tag: 'p', attrs: {}, children: pending.splice(0) }, extra, inherited)); else pending.splice(0); };
    for (const node of nodes) {
      if (!blockTags.has(node.tag)) { pending.push(node); continue; }
      flush();
      if (node.tag === 'ul' || node.tag === 'ol') {
        const reference = 'list-' + numbering.length;
        if (node.tag === 'ol') numbering.push({ reference, levels: [{ level: 0, format: d.LevelFormat.DECIMAL, text: '%1.', start: Number(attr(node, 'start')) || 1, style: { paragraph: { indent: { left: 720 * (depth + 1), hanging: 360 } } } }] });
        for (const item of childrenOf(node).filter(child => child.tag === 'li')) {
          const itemBlocks = blocks(childrenOf(item), {}, inherited, depth + 1);
          const listProps = node.tag === 'ol' ? { numbering: { reference, level: 0 } } : { bullet: { level: Math.min(depth, 8) } };
          if (itemBlocks.length) {
            // Re-render the first item paragraph with real list numbering.
            const first = childrenOf(item).find(child => child.tag === 'p');
            result.push(paragraph(first || { tag: 'p', attrs: {}, children: childrenOf(item).filter(child => child.tag !== 'ul' && child.tag !== 'ol') }, listProps, inherited));
            result.push(...itemBlocks.slice(1));
          } else result.push(paragraph({ tag: 'p', attrs: {}, children: [] }, listProps, inherited));
        }
      } else if (node.tag === 'table') {
        const rows = [];
        const collectRows = current => { if (current.tag === 'tr') rows.push(current); else childrenOf(current).forEach(collectRows); };
        collectRows(node);
        result.push(new d.Table({ width: { size: 100, type: d.WidthType.PERCENTAGE }, rows: rows.map(row => new d.TableRow({
          children: childrenOf(row).filter(cell => ['td', 'th'].includes(cell.tag)).map(cell => {
            const content = blocks(childrenOf(cell), {}, { ...inherited, ...(cell.tag === 'th' ? { bold: true } : {}) }, depth);
            return new d.TableCell({
            children: content.length ? content : [new d.Paragraph('')],
            columnSpan: Number(attr(cell, 'colspan')) || 1, rowSpan: Number(attr(cell, 'rowspan')) || 1,
          }); }),
        })) }));
      } else if (node.tag === 'blockquote') result.push(...blocks(childrenOf(node), { indent: { left: 720 } }, inherited, depth));
      else if (childrenOf(node).some(child => blockTags.has(child.tag))) result.push(...blocks(childrenOf(node), extra, runStyle(node, inherited), depth));
      else result.push(paragraph(node, extra, inherited));
    }
    flush(); return result;
  }
  const content = [new d.Paragraph({ text: bundle.meta.title || 'Книга', heading: d.HeadingLevel.TITLE })];
  for (const chapter of bundle.chapters) {
    content.push(new d.Paragraph({ text: chapter.title, heading: d.HeadingLevel.HEADING_1, pageBreakBefore: true, keepNext: true }));
    for (const scene of chapter.scenes) {
      if (scene.title !== chapter.title) content.push(new d.Paragraph({ text: scene.title || '', heading: d.HeadingLevel.HEADING_2, keepNext: true }));
      content.push(...blocks(childrenOf(scene.tree)));
    }
  }
  const document = new d.Document({ styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } }, numbering: { config: numbering },
    sections: [{ children: content }] });
  await fs.mkdir(targetDir, { recursive: true });
  const output = path.join(targetDir, exportName(bundle, 'docx', fileName));
  await fs.writeFile(output, await d.Packer.toBuffer(document));
  return output;
}

async function writeMarkdown(bundle, targetDir, fileName) {
  const images = new Map(bundle.images.map(image => [image.id, image]));
  const tick = String.fromCharCode(96);
  function md(node, depth = 0) {
    if (node.text !== undefined) return node.text.replace(/([*_[\]\\])/g, '\\$1');
    const content = childrenOf(node).map(child => md(child, depth)).join('');
    if (node.tag === 'img') return '![' + attr(node, 'alt') + '](assets/' + images.get(node.imageId).name + ')';
    if (['strong', 'b'].includes(node.tag)) return '**' + content + '**';
    if (['em', 'i'].includes(node.tag)) return '*' + content + '*';
    if (['s', 'del'].includes(node.tag)) return '~~' + content + '~~';
    if (node.tag === 'code') return tick + content + tick;
    if (node.tag === 'a') return '[' + content + '](' + attr(node, 'href') + ')';
    if (/^h[1-6]$/.test(node.tag)) return '\n\n' + '#'.repeat(Number(node.tag[1])) + ' ' + content + '\n\n';
    if (node.tag === 'br') return '  \n';
    if (node.tag === 'ul' || node.tag === 'ol') return '\n' + childrenOf(node).filter(child => child.tag === 'li').map((item, index) =>
      '  '.repeat(depth) + (node.tag === 'ol' ? (index + (Number(attr(node, 'start')) || 1)) + '. ' : '- ') + childrenOf(item).map(child => md(child, depth + 1)).join('').trim() + '\n').join('') + '\n';
    if (node.tag === 'blockquote') return '\n' + content.trim().split('\n').map(line => '> ' + line).join('\n') + '\n';
    if (node.tag === 'table') {
      const rows = [];
      const collect = current => { if (current.tag === 'tr') rows.push(childrenOf(current).filter(cell => ['td', 'th'].includes(cell.tag)).map(cell => md(cell).trim().replace(/\|/g, '\\|').replace(/\n/g, '<br />'))); else childrenOf(current).forEach(collect); };
      collect(node);
      return rows.length ? '\n\n| ' + rows[0].join(' | ') + ' |\n| ' + rows[0].map(() => '---').join(' | ') + ' |\n' + rows.slice(1).map(row => '| ' + row.join(' | ') + ' |').join('\n') + '\n\n' : '';
    }
    return ['p', 'div', 'section', 'pre'].includes(node.tag) ? '\n\n' + content + '\n\n' : content;
  }
  let outputText = '# ' + (bundle.meta.title || '') + '\n\n';
  for (const chapter of bundle.chapters) {
    outputText += '## ' + chapter.title + '\n\n';
    for (const scene of chapter.scenes) outputText += (scene.title !== chapter.title ? '### ' + scene.title + '\n\n' : '') + md(scene.tree) + '\n\n';
  }
  await fs.mkdir(targetDir, { recursive: true });
  if (bundle.images.length) {
    await fs.mkdir(path.join(targetDir, 'assets'), { recursive: true });
    for (const image of bundle.images) await fs.writeFile(path.join(targetDir, 'assets', image.name), image.data);
  }
  const output = path.join(targetDir, exportName(bundle, 'md', fileName));
  await fs.writeFile(output, outputText.replace(/\n{3,}/g, '\n\n'), 'utf8');
  return output;
}

async function writeEpub(bundle, targetDir, fileName) {
  const zip = new (require('jszip'))();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const manifest = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'], spine = [], links = [];
  const imageNames = new Map(bundle.images.map(image => [image.id, image.name]));
  for (const [index, chapter] of bundle.chapters.entries()) {
    const name = 'chapter' + (index + 1) + '.xhtml', id = 'chapter' + index;
    const content = chapter.scenes.map(scene => (scene.title !== chapter.title ? '<h3>' + escape(scene.title) + '</h3>' : '') + serialize(scene.tree, node => 'images/' + imageNames.get(node.imageId))).join('\n');
    zip.file('OEBPS/' + name, '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" lang="ru"><head><title>' + escape(chapter.title) + '</title><style>img{max-width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #999;padding:6px}</style></head><body><h2>' + escape(chapter.title) + '</h2>' + content + '</body></html>');
    manifest.push('<item id="' + id + '" href="' + name + '" media-type="application/xhtml+xml"/>'); spine.push('<itemref idref="' + id + '"/>');
    links.push('<li><a href="' + name + '">' + escape(chapter.title) + '</a></li>');
  }
  for (const image of bundle.images) {
    zip.file('OEBPS/images/' + image.name, image.data);
    manifest.push('<item id="' + image.id + '" href="images/' + image.name + '" media-type="' + image.mime + '"/>');
  }
  zip.file('OEBPS/nav.xhtml', '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Содержание</title></head><body><nav epub:type="toc"><ol>' + links.join('') + '</ol></nav></body></html>');
  zip.file('OEBPS/content.opf', '<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">urn:uuid:' + require('crypto').randomUUID() + '</dc:identifier><dc:title>' + escape(bundle.meta.title || '') + '</dc:title><dc:language>ru</dc:language><dc:creator>' + escape(bundle.meta.author || 'Автор') + '</dc:creator><meta property="dcterms:modified">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</meta></metadata><manifest>' + manifest.join('') + '</manifest><spine>' + spine.join('') + '</spine></package>');
  await fs.mkdir(targetDir, { recursive: true });
  const output = path.join(targetDir, exportName(bundle, 'epub', fileName));
  await fs.writeFile(output, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  return output;
}

async function writeFb2(bundle, targetDir, fileName) {
  const inlineTags = { strong: 'strong', b: 'strong', em: 'emphasis', i: 'emphasis', s: 'strikethrough', del: 'strikethrough', sub: 'sub', sup: 'sup', code: 'code' };
  function paragraphs(node) {
    const lines = [''];
    function visit(current, wrappers = []) {
      if (current.tag === 'br') { lines.push(''); return; }
      if (current.text !== undefined || current.tag === 'img') {
        let value = current.text !== undefined ? escape(current.text) : '<image xlink:href="#' + current.imageId + '"/>';
        for (const wrapper of [...wrappers].reverse()) value = wrapper.open + value + wrapper.close;
        lines[lines.length - 1] += value;
        return;
      }
      let next = wrappers;
      if (inlineTags[current.tag]) next = [...wrappers, { open: '<' + inlineTags[current.tag] + '>', close: '</' + inlineTags[current.tag] + '>' }];
      if (current.tag === 'a') next = [...wrappers, { open: '<a xlink:href="' + escape(attr(current, 'href')) + '">', close: '</a>' }];
      childrenOf(current).forEach(child => visit(child, next));
    }
    childrenOf(node).forEach(child => visit(child));
    return lines.map(line => line ? '<p>' + line + '</p>' : '<empty-line/>').join('');
  }
  function fb(node, inParagraph = false) {
    if (node.text !== undefined) return escape(node.text);
    if (node.tag === 'p') return paragraphs(node);
    const content = childrenOf(node).map(child => fb(child, inParagraph || node.tag === 'p')).join('');
    if (node.tag === 'img') return '<image xlink:href="#' + node.imageId + '"/>';
    if (inlineTags[node.tag]) return '<' + inlineTags[node.tag] + '>' + content + '</' + inlineTags[node.tag] + '>';
    if (node.tag === 'a') return '<a xlink:href="' + escape(attr(node, 'href')) + '">' + content + '</a>';
    if (node.tag === 'br') return inParagraph ? '\n' : '<empty-line/>';
    if (/^h[1-6]$/.test(node.tag)) return '<subtitle>' + content + '</subtitle>';
    if (node.tag === 'blockquote') return '<cite>' + content + '</cite>';
    if (node.tag === 'ul' || node.tag === 'ol') return childrenOf(node).filter(child => child.tag === 'li').map((item, index) => {
      const inner = childrenOf(item).filter(child => !['ol', 'ul'].includes(child.tag)).map(child => fb(child, true)).join('').replace(/<\/?p>/g, '');
      const nested = childrenOf(item).filter(child => ['ol', 'ul'].includes(child.tag)).map(child => fb(child)).join('');
      return '<p>' + (node.tag === 'ol' ? (index + 1) + '. ' : '• ') + inner + '</p>' + nested;
    }).join('');
    if (['table', 'tr', 'th', 'td'].includes(node.tag)) return '<' + node.tag + '>' + content.replace(/<\/?p>/g, '') + '</' + node.tag + '>';
    if (['thead', 'tbody', 'tfoot'].includes(node.tag)) return content;
    return content;
  }
  let body = '';
  for (const chapter of bundle.chapters) {
    body += '<section><title><p>' + escape(chapter.title) + '</p></title>';
    for (const scene of chapter.scenes) body += '<section>' + (scene.title !== chapter.title ? '<title><p>' + escape(scene.title) + '</p></title>' : '') + fb(scene.tree) + '</section>';
    body += '</section>';
  }
  const binaries = bundle.images.map(image => '<binary id="' + image.id + '" content-type="' + image.mime + '">' + image.data.toString('base64') + '</binary>').join('');
  const xml = '<?xml version="1.0" encoding="utf-8"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:xlink="http://www.w3.org/1999/xlink"><description><title-info><genre>prose</genre><author><first-name>' + escape(bundle.meta.author || 'Автор') + '</first-name></author><book-title>' + escape(bundle.meta.title || '') + '</book-title><lang>ru</lang></title-info></description><body>' + body + '</body>' + binaries + '</FictionBook>';
  await fs.mkdir(targetDir, { recursive: true });
  const output = path.join(targetDir, exportName(bundle, 'fb2', fileName));
  await fs.writeFile(output, xml, 'utf8'); return output;
}

module.exports = { prepareBundle, renderHtml, writeHtml, writeDocx, writeMarkdown, writeEpub, writeFb2, exportName };

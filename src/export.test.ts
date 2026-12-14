// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';

const requireExport = createRequire(import.meta.url);
const exporter = requireExport('../lib/book-export');
const JSZip = requireExport('jszip');
const { JSDOM } = requireExport('jsdom');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=', 'base64');
let root: string, bundle: any;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'writer-rich-export-'));
  await fs.mkdir(path.join(root, 'assets'));
  await fs.writeFile(path.join(root, 'assets/picture.png'), png);
  bundle = {
    meta: { title: 'Book & title' }, bookDir: root, style: 'body { font-family: Georgia; }',
    chapters: [{ title: 'Chapter', scenes: [{ title: 'Scene', path: 'chapters/scene.html', html:
      '<h2 style="text-align:center">Heading</h2><p><strong>Bold</strong> <em>Italic</em> <u>Underline</u> <s>Strike</s> <span style="color:#123456;font-size:18px;font-family:Arial">Styled</span><br>Next line &amp; text</p>' +
      '<ul><li><p>Bullet</p><ul><li>Nested bullet</li></ul></li></ul><ol start="3"><li><p>Numbered</p></li></ol>' +
      '<blockquote><p>Quote</p></blockquote><table><tr><th>Head</th><th>Second</th></tr><tr><td>Cell A</td><td>Cell B</td></tr></table>' +
      '<p><a href="https://example.com">Link</a><img src="assets/picture.png" alt="Picture" width="120" height="80"></p>',
    }] }],
  };
});
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe('rich book exports', () => {
  it('preserves formatting and images in HTML, DOCX and Markdown', async () => {
    const prepared = await exporter.prepareBundle(bundle);
    const html = exporter.renderHtml(prepared);
    expect(html).toContain('<strong>Bold</strong>');
    expect(html).toContain('data:image/png;base64,');
    expect(html).toContain('<table>');
    expect(html).toContain('Book &amp; title');
    const file = await exporter.writeDocx(prepared, path.join(root, 'out'));
    const zip = await JSZip.loadAsync(await fs.readFile(file));
    const xml = await zip.file('word/document.xml').async('string');
    expect(xml).toContain('<w:b');
    expect(xml).toContain('<w:i');
    expect(xml).toContain('<w:u');
    expect(xml).toContain('<w:strike');
    expect(xml).toContain('123456');
    expect(xml).toContain('<w:tbl>');
    expect(xml).toContain('<w:numPr>');
    expect(xml).toContain('<a:blip');
    expect(Object.keys(zip.files).filter(name => /^word\/media\/.+\.png$/.test(name))).toHaveLength(1);
    expect(() => new JSDOM(xml, { contentType: 'application/xml' })).not.toThrow();
    const md = await exporter.writeMarkdown(prepared, path.join(root, 'out'));
    const markdown = await fs.readFile(md, 'utf8');
    expect(markdown).toContain('**Bold**');
    expect(markdown).toContain('*Italic*');
    expect(markdown).toContain('| Cell A | Cell B |');
    expect(await fs.readFile(path.join(root, 'out/assets/image-1.png'))).toEqual(png);
  });

  it('embeds images in EPUB and FB2 and emits valid XML for every archive entry', async () => {
    const prepared = await exporter.prepareBundle(bundle);
    const file = await exporter.writeEpub(prepared, path.join(root, 'out'));
    const zip = await JSZip.loadAsync(await fs.readFile(file));
    expect(await zip.file('OEBPS/images/image-1.png').async('nodebuffer')).toEqual(png);
    const manifest = await zip.file('OEBPS/content.opf').async('string');
    expect(manifest).toContain('media-type="image/png"');
    for (const name of Object.keys(zip.files).filter(name => /\.(xml|xhtml|opf)$/.test(name))) {
      const xml = await zip.file(name).async('string');
      expect(() => new JSDOM(xml, { contentType: 'application/xml' })).not.toThrow();
    }
    const fb2File = await exporter.writeFb2(prepared, path.join(root, 'out'));
    const fb2 = await fs.readFile(fb2File, 'utf8');
    expect(fb2).toContain('<strong>Bold</strong>');
    expect(fb2).toContain('<binary id="image-1" content-type="image/png">');
    expect(() => new JSDOM(fb2, { contentType: 'application/xml' })).not.toThrow();
  });

  it('respects images off and rejects missing or out-of-book images rather than dropping them', async () => {
    const without = await exporter.prepareBundle(bundle, { includeImages: false });
    expect(without.images).toEqual([]);
    expect(exporter.renderHtml(without)).not.toContain('<img');
    bundle.chapters[0].scenes[0].html = '<img src="../outside.png">';
    await expect(exporter.prepareBundle(bundle)).rejects.toThrow();
  });
});

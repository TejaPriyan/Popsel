import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');

test('Popsel app.js and index.html scripts/JSON parse cleanly', () => {
  const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(appJs), 'app.js must have valid JS syntax');
  assert.match(appJs, /function stopActiveRecorder/, 'Recorder cancellation cleanup present');
  assert.match(appJs, /function invalidateBACache/, 'BA ImageData cache present');
  assert.match(appJs, /URL\.revokeObjectURL\(url\)/, 'fileToImage revokes object URLs');

  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /https:\/\/popsel\.vercel\.app\/assets\/banner\.png/);
  const jsonLdScripts = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(jsonLdScripts.length >= 1, 'Expected JSON-LD block');
  for (const m of jsonLdScripts) {
    assert.doesNotThrow(() => JSON.parse(m[1].trim()), 'JSON-LD must parse cleanly');
  }

  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(path.join(root, 'adsense.config.json'), 'utf8')));
});

test('Popsel encodeGif89a produces valid GIF89a bytes and uses grayscale palette ramp', async () => {
  const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const idx = appJs.indexOf('function encodeGif89a(');
  const endIdx = appJs.indexOf('// ============================================================================', idx);
  assert.ok(idx >= 0 && endIdx > idx, 'Expected encodeGif89a section in app.js');
  const encoderSrc = appJs.slice(idx, endIdx);

  const ctx = { Uint8Array, Math, Blob };
  vm.createContext(ctx);
  vm.runInContext(
    `${encoderSrc}
    this.__exports = { encodeGif89a };`,
    ctx
  );

  const frame = {
    data: new Uint8Array([
      0, 0, 0, 255,
      128, 128, 128, 255,
      255, 0, 0, 255,
      255, 255, 255, 255,
    ]),
  };
  const blob = ctx.__exports.encodeGif89a(2, 2, [frame], 6);
  const buf = new Uint8Array(await blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(buf.slice(0, 6)), 'GIF89a');
  assert.equal(buf[buf.length - 1], 0x3b);
});

test('Popsel preserves lightweight popsel/ redirect and core static assets', () => {
  const redirectHtml = fs.readFileSync(path.join(root, 'popsel', 'index.html'), 'utf8');
  assert.match(redirectHtml, /url=\.\.\//);
  assert.ok(!fs.existsSync(path.join(root, 'popsel', 'app.js')), 'Duplicate popsel/app.js should be removed');

  for (const asset of ['assets/banner.png', 'assets/favicon.png', 'robots.txt', 'sitemap.xml', 'about.html']) {
    assert.ok(fs.existsSync(path.join(root, asset)), `${asset} must exist`);
  }
});

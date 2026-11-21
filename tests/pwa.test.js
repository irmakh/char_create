// Written by Irmak Hakman — 2026-11-21 18:40
// Installable web app: the manifest, its icons and the service worker are served, and every page links them.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { makeApp } from './helpers.js';

describe('installable web app', () => {
  const { app } = makeApp({ autoSpells: false });

  it('serves the manifest with its icons, and a service worker that keeps nothing', async () => {
    const m = await request(app).get('/manifest.json');
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ name: 'Character Creator', start_url: '/', display: 'standalone' });
    for (const icon of m.body.icons) {
      const res = await request(app).get(icon.src);
      expect(res.status, icon.src).toBe(200);
    }
    expect(m.body.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    const sw = await request(app).get('/sw.js');
    expect(sw.status).toBe(200);
    expect(sw.headers['content-type']).toMatch(/javascript/);
    expect(sw.text).not.toMatch(/addEventListener\('fetch'|caches\./);
    expect((await request(app).get('/img/apple-touch-icon.png')).status).toBe(200);
  });

  it('every page links the manifest and registers the service worker', () => {
    const dir = path.join(process.cwd(), 'public');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
      const html = fs.readFileSync(path.join(dir, f), 'utf8');
      expect(html, f).toContain('<link rel="manifest" href="/manifest.json">');
      expect(html, f).toContain("navigator.serviceWorker.register('/sw.js')");
      expect(html, f).toContain('rel="apple-touch-icon"');
    }
  });
});

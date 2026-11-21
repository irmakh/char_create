// Written by Irmak Hakman — 2026-11-21 18:35
// Service worker: only here so browsers offer "Install app". It keeps nothing on the device and does not touch any
// request (no fetch handler): every page, script and character comes from the server, as in the browser.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Written by Irmak Hakman — 2026-11-20 15:58
// Live sync with char-sheet. The cc server keeps one websocket open to char-sheet's /ws for every campaign that has
// someone signed in to cc (it signs the socket in with one of their char-sheet tokens, the DM's when there is one).
// char-sheet announces every character change on it ({ event: 'characters', data: { action, id, keys } }); cc then
// pulls the change into its own copy straight away (the same sync as on opening a character, with a complete
// backup first) and tells the open cc pages over server-sent events (/api/live), so they update by themselves.
// char-sheet's websocket only talks server-to-browser, so cc still writes over the HTTP API; changes cc writes
// itself are not pulled back (ownWrite).

const OWN_WRITE_MS = 8000;     // a change announced this soon after cc wrote the character is cc's own
const RECONCILE_MS = 60000;    // look for campaigns that gained or lost signed-in people
const HEARTBEAT_MS = 25000;    // keeps proxies (Caddy) from closing quiet event streams

function defaultConnect(url) {
  if (typeof globalThis.WebSocket !== 'function') return null;   // Node without a WebSocket client: live sync off
  return new globalThis.WebSocket(url);
}

export function createLiveHub({ db, charsheetUrl, connect = defaultConnect, log = console, now = () => Date.now(), isClosed = () => false }) {
  const sockets = new Map();     // campaignId → { ws, token }
  const badTokens = new Set();   // tokens char-sheet refused (session ended)
  const browsers = new Map();    // campaignId → Set<{ res, user }>
  const ownWrites = new Map();   // `${campaignId}|${csId}` → time cc last wrote it
  const queues = new Map();      // `${campaignId}|${csId}` → the sync in progress (one at a time per character)
  const retryAt = new Map();     // campaignId → earliest reconnect time
  let syncer = null;             // (session, csId) → { pulled, needsConfirm, conflict }
  let timers = [];
  let warned = false;

  const sessionsOf = (campaignId) => db.prepare('SELECT id, user_json, cs_token FROM sessions WHERE expires_at > ?').all(new Date(now()).toISOString())
    .map((r) => ({ id: r.id, user: JSON.parse(r.user_json), csToken: r.cs_token }))
    .filter((s) => s.csToken && (campaignId === undefined || String(s.user.campaignId) === String(campaignId)))
    .filter((s) => s.user.admin || !isClosed(s.user.campaignId));   // a closed campaign's people are signed out
  const canSee = (user, csId) => user.role === 'dm' || String(user.characterId) === String(csId);

  function wsUrl(campaignId, token) {
    const base = String(charsheetUrl).replace(/\/+$/, '').replace(/^http/i, 'ws');
    return `${base}/ws?campaign=${encodeURIComponent(campaignId)}&token=${encodeURIComponent(token)}`;
  }

  function open(campaignId) {
    if (sockets.has(campaignId) || (retryAt.get(campaignId) || 0) > now()) return;
    const pick = sessionsOf(campaignId).filter((s) => !badTokens.has(s.csToken))
      .sort((a, b) => (a.user.role === 'dm' ? 0 : 1) - (b.user.role === 'dm' ? 0 : 1))[0];
    if (!pick) return;
    let ws;
    try { ws = connect(wsUrl(campaignId, pick.csToken)); } catch (err) { log.warn(`[live] could not connect to char-sheet: ${err.message}`); }
    if (!ws) {
      if (!warned) { warned = true; log.warn('[live] no WebSocket client in this Node version: live sync with char-sheet is off'); }
      retryAt.set(campaignId, now() + RECONCILE_MS);
      return;
    }
    const entry = { ws, token: pick.csToken };
    sockets.set(campaignId, entry);
    ws.onmessage = (e) => handle(campaignId, typeof e.data === 'string' ? e.data : String(e.data));
    ws.onerror = () => {};
    ws.onclose = (e) => {
      if (sockets.get(campaignId) === entry) sockets.delete(campaignId);
      if (e && e.code === 4401) badTokens.add(entry.token);   // that char-sheet session ended: use another one
      else retryAt.set(campaignId, now() + 5000);
      if (!entry.closing) setTimeout(() => reconcile(), e && e.code === 4401 ? 100 : 5000).unref?.();
    };
  }

  function reconcile() {
    const wanted = new Set(sessionsOf().map((s) => String(s.user.campaignId)));
    for (const id of wanted) open(id);
    for (const [id, entry] of sockets) {
      if (!wanted.has(id)) { entry.closing = true; sockets.delete(id); try { entry.ws.close(); } catch { /* gone */ } }
    }
  }

  function handle(campaignId, text) {
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || msg.event !== 'characters' || !msg.data) return;
    const { action, id } = msg.data;
    if (action === 'updated' && id) characterChanged(campaignId, String(id));
    else if (action === 'created' || action === 'deleted') notify(campaignId, { type: 'list' }, () => true);
  }

  function characterChanged(campaignId, csId) {
    const key = `${campaignId}|${csId}`;
    if (now() - (ownWrites.get(key) || 0) < OWN_WRITE_MS) return Promise.resolve();
    const run = async () => {
      let result = null;
      const has = db.prepare('SELECT 1 FROM characters WHERE campaign_id = ? AND charsheet_id = ?').get(String(campaignId), csId);
      const sess = sessionsOf(campaignId).filter((s) => canSee(s.user, csId) && !badTokens.has(s.csToken))
        .sort((a, b) => (a.user.role === 'dm' ? 0 : 1) - (b.user.role === 'dm' ? 0 : 1))[0];
      if (has && sess && syncer) {
        try { result = await syncer(sess, csId); } catch (err) { log.warn(`[live] sync of ${csId} failed: ${err.message}`); }
      }
      notify(campaignId, { type: 'character', id: csId, pulled: (result && result.pulled) || [], needsConfirm: !!(result && result.needsConfirm), conflict: !!(result && result.conflict) },
        (user) => canSee(user, csId));
    };
    const next = (queues.get(key) || Promise.resolve()).then(run, run).finally(() => { if (queues.get(key) === next) queues.delete(key); });
    queues.set(key, next);
    return next;
  }

  function send(res, obj) {
    try { res.write(`event: cc\ndata: ${JSON.stringify(obj)}\n\n`); if (res.flush) res.flush(); } catch { /* closed */ }
  }
  function notify(campaignId, obj, allowed) {
    for (const b of browsers.get(String(campaignId)) || []) if (allowed(b.user)) send(b.res, obj);
  }

  return {
    setSyncer(fn) { syncer = fn; },
    // cc is about to write this character to char-sheet: the announcement that follows is cc's own change.
    ownWrite(campaignId, csId) { ownWrites.set(`${campaignId}|${csId}`, now()); },
    // GET /api/live: an open cc page listening for changes (server-sent events).
    addBrowser(req, res) {
      const user = req.session.user;
      const campaignId = String(user.campaignId);
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.flushHeaders?.();
      res.write(': connected\n\n');
      if (res.flush) res.flush();
      const b = { res, user };
      if (!browsers.has(campaignId)) browsers.set(campaignId, new Set());
      browsers.get(campaignId).add(b);
      req.on('close', () => { browsers.get(campaignId)?.delete(b); });
      open(campaignId);
    },
    start() {
      reconcile();
      timers = [
        setInterval(reconcile, RECONCILE_MS),
        setInterval(() => { for (const set of browsers.values()) for (const b of set) { try { b.res.write(': ping\n\n'); if (b.res.flush) b.res.flush(); } catch { /* closed */ } } }, HEARTBEAT_MS),
      ];
      for (const t of timers) t.unref?.();
    },
    stop() {
      for (const t of timers) clearInterval(t);
      for (const entry of sockets.values()) { entry.closing = true; try { entry.ws.close(); } catch { /* gone */ } }
      sockets.clear();
    },
    // The admin closed logins to this campaign: every open page except the admin's is told and its stream ended.
    closeCampaign(campaignId) {
      const set = browsers.get(String(campaignId));
      for (const b of [...(set || [])]) {
        if (b.user.admin) continue;
        send(b.res, { type: 'closed' });
        try { b.res.end(); } catch { /* gone */ }
        set.delete(b);
      }
      reconcile();
    },
    reconcile,
    // For tests and the status line.
    _handle: handle,
    _characterChanged: characterChanged,
    status: () => ({ campaigns: [...sockets.keys()], browsers: [...browsers.values()].reduce((n, s) => n + s.size, 0) }),
  };
}

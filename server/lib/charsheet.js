// Written by Irmak Hakman — 2026-11-20 13:53
// char-sheet API client. cc talks to char-sheet server to server: char-sheet has no CORS, and its session tokens
// stay on the cc server. Every call names the campaign with X-Campaign-Id and, when signed in, sends the token in
// the header char-sheet expects for that role. API facts: context/charsheet_api_requests.md.

const TIMEOUT_MS = 15000;

export class CharsheetError extends Error {
  constructor(status, body) {
    super((body && (body.error || body.message)) || `char-sheet answered ${status}`);
    this.status = status;
    this.code = body && body.code;
    this.body = body;
    this.expose = true;
  }
}

export function createCharsheetClient({ baseUrl, fetchImpl = globalThis.fetch }) {
  async function call(method, path, { body, campaignId, token, role, headers = {} } = {}) {
    const h = { Accept: 'application/json', ...headers };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (campaignId) h['X-Campaign-Id'] = String(campaignId);
    if (token) h[role === 'character' ? 'X-Character-Password' : 'X-Master-Password'] = token;
    let res;
    try {
      res = await fetchImpl(baseUrl + path, {
        method,
        headers: h,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const e = new CharsheetError(502, { error: 'char-sheet could not be reached', code: 'CHARSHEET_DOWN' });
      e.cause = err;
      throw e;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { error: text.slice(0, 200) }; }
    if (!res.ok) throw new CharsheetError(res.status, data);
    return data;
  }

  const enc = encodeURIComponent;
  return {
    campaigns: () => call('GET', '/api/campaigns'),
    campaign: (id) => call('GET', `/api/campaigns/${enc(id)}`),
    captcha: () => call('GET', '/api/auth/captcha'),
    login: ({ campaignId, type, characterId, password, captchaId, captchaAnswer }) =>
      call('POST', '/api/auth/login', {
        campaignId,
        body: { type, characterId, password, captchaId, captchaAnswer, remember: false },
      }),
    // char-sheet's super-admin (its MASTER_PASSWORD): a session not tied to one campaign; its token works as the DM's
    // in every campaign. → { ok, role: 'admin', token, expiresAt }
    adminLogin: ({ password, captchaId, captchaAnswer }) =>
      call('POST', '/api/auth/admin-login', { body: { password, captchaId, captchaAnswer } }),
    setupPassword: ({ campaignId, characterId, newPassword, setupTicket }) =>
      call('PUT', `/api/characters/${enc(characterId)}/password`, {
        campaignId,
        body: { new_password: newPassword, setupTicket },
      }),
    logout: ({ campaignId, token, role }) => call('POST', '/api/auth/logout', { campaignId, token, role, body: { token } }),
    listCharacters: (s) => call('GET', '/api/characters', s),
    getCharacter: (s, id) => call('GET', `/api/characters/${enc(id)}`, s),
    createCharacter: (s, { name, password }) =>
      call('POST', '/api/characters', { ...s, body: { name, char_type: 'pc', ...(password ? { password } : {}) } }),
    putCharacter: (s, id, data) => call('PUT', `/api/characters/${enc(id)}`, { ...s, body: { data } }),
    // Writes only the keys that differ from `before` (the sheet cc read) with char-sheet's partial save (PATCH), the
    // route its own autosave uses: char-sheet merges them into the stored sheet and tells every open copy of the sheet
    // over its websocket which keys changed, so open sheets reload those fields at once and an open sheet cannot save
    // its old values back over cc's change. Falls back to a full PUT (which makes open sheets reload everything) when a
    // key has to be removed or char-sheet has no PATCH route. → { keys } (the keys written; [] = nothing to write)
    async saveCharacter(s, id, data, before) {
      const old = before || {};
      if (!before || Object.keys(old).some((k) => !(k in data))) {
        await call('PUT', `/api/characters/${enc(id)}`, { ...s, body: { data } });
        return { keys: Object.keys(data), full: true };
      }
      const patch = {};
      for (const [k, v] of Object.entries(data)) if (JSON.stringify(v) !== JSON.stringify(old[k])) patch[k] = v;
      const keys = Object.keys(patch);
      if (!keys.length) return { keys };
      try {
        await call('PATCH', `/api/characters/${enc(id)}`, { ...s, body: { patch } });
      } catch (err) {
        if (err.status !== 404 && err.status !== 405) throw err;
        await call('PUT', `/api/characters/${enc(id)}`, { ...s, body: { data } });
        return { keys: Object.keys(data), full: true };
      }
      return { keys };
    },
    // The character's pictures and files (char_media in char-sheet): [{ id, name, mimeType, dataUrl, isPortrait }].
    // dataUrl is a file path on char-sheet (/uploads/…), not the bytes.
    listMedia: (s, id) => call('GET', `/api/characters/${enc(id)}/media`, s),
    addMedia: (s, id, { dataUrl, originalName, isPortrait }) =>
      call('POST', `/api/characters/${enc(id)}/media`, { ...s, body: { dataUrl, originalName, isPortrait: !!isPortrait } }),
    deleteMedia: (s, id, mid) => call('DELETE', `/api/characters/${enc(id)}/media/${enc(mid)}`, s),
    setPortrait: (s, id, mid) => call('PUT', `/api/characters/${enc(id)}/media/${enc(mid)}/portrait`, s),
    // The bytes of an uploaded file (char-sheet serves /uploads/ as static files). → { mime, data: Buffer } | null (gone)
    async fetchFile(url) {
      if (!/^\/uploads\//.test(String(url))) return null;
      let res;
      try { res = await fetchImpl(baseUrl + url, { signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch (err) {
        const e = new CharsheetError(502, { error: 'char-sheet could not be reached', code: 'CHARSHEET_DOWN' });
        e.cause = err;
        throw e;
      }
      if (res.status === 404) return null;   // char-sheet itself has lost the file
      if (!res.ok) throw new CharsheetError(res.status, { error: `char-sheet answered ${res.status} for a picture` });
      return { mime: (res.headers.get('content-type') || 'application/octet-stream').split(';')[0], data: Buffer.from(await res.arrayBuffer()) };
    },
    // The whole char-sheet record of a character, for a complete backup: { name, data, media: [{ id, name, mimeType,
    // isPortrait, file: { mime, data } | null }] }. Throws when any part cannot be read: a backup is all or nothing.
    async readRecord(s, id) {
      const got = await call('GET', `/api/characters/${enc(id)}`, s);
      const list = await call('GET', `/api/characters/${enc(id)}/media`, s);
      const media = [];
      for (const m of Array.isArray(list) ? list : []) {
        media.push({ id: m.id, name: m.name || 'file', mimeType: m.mimeType || '', isPortrait: !!m.isPortrait, file: await this.fetchFile(m.dataUrl) });
      }
      return { name: (got && got.name) || '', data: (got && got.data) || {}, media };
    },
    // The campaign's spell library (char-sheet "Import from books"): [{ id, name, source, level, … }].
    listSpellLibrary: (s) => call('GET', '/api/spells', s),
    // Adds 5etools spell objects to the library → { spells: [{ id, name, source, level }] } (existing ones included).
    importSpells: (s, spells) => call('POST', '/api/spells/import', { ...s, body: { spells } }),
  };
}

// The part of a cc session the client needs: { campaignId, token, role }.
export function csAuth(session) {
  return { campaignId: session.user.campaignId, token: session.csToken, role: session.user.role };
}

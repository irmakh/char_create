// Written by Irmak Hakman — 2026-11-19 17:20
// Reads files from the public 5etools repository into memory. Nothing is ever written to disk: no cache, no
// copies (5etools data never goes into the project; CLAUDE.md guardrail).

const TIMEOUT_MS = 60000;
const MAX_BYTES = 40 * 1024 * 1024;

export const DEFAULT_DATA_URL = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data';

export class FiveeError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; this.expose = true; this.code = 'FIVEE_FETCH'; }
}

export function createFiveeSource({ dataUrl = DEFAULT_DATA_URL, fetchImpl = globalThis.fetch } = {}) {
  const base = dataUrl.replace(/\/+$/, '');
  // js/ sits next to data/ in the repository (js/parser.js holds 5etools' own source groups).
  const repoBase = base.replace(/\/data$/, '');

  async function getText(url) {
    let res;
    try {
      res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new FiveeError(`5etools could not be reached (${err.message})`);
    }
    if (!res.ok) throw new FiveeError(`5etools answered ${res.status} for ${url.slice(base.length) || url}`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new FiveeError('5etools file too large');
    return text;
  }

  return {
    async json(path) {
      const text = await getText(`${base}/${path}`);
      try { return JSON.parse(text); } catch { throw new FiveeError(`5etools file ${path} is not valid JSON`); }
    },
    repoText: (path) => getText(`${repoBase}/${path}`),
  };
}

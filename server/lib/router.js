// Written by Irmak Hakman — 2026-11-19 16:35
// Express 4 does not catch rejected promises from async handlers; this router forwards them to the error handler.

import express from 'express';

export function asyncRouter() {
  const r = express.Router();
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
    const orig = r[m].bind(r);
    r[m] = (path, ...fns) => orig(path, ...fns.map((f) => (req, res, next) => {
      try {
        const p = f(req, res, next);
        if (p && typeof p.catch === 'function') p.catch(next);
      } catch (err) {
        next(err);
      }
    }));
  }
  return r;
}

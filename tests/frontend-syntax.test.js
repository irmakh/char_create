// Written by Irmak Hakman — 2026-11-20 14:06
// Every page script must at least parse: a syntax error leaves a page blank (no header, nothing) and no server test
// would notice. Each file in public/js is checked with `node --check`.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..', 'public', 'js');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));

describe('page scripts', () => {
  for (const f of files(root)) {
    it(`${path.relative(root, f)} parses`, () => {
      const out = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
      expect(out.stderr.split('\n').slice(0, 5).join('\n')).toBe('');
      expect(out.status).toBe(0);
    });
  }
});

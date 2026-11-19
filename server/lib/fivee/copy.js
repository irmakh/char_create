// Written by Irmak Hakman — 2026-11-19 17:25
// Resolves 5etools "_copy" entities: start from the named entity, lay the copy's own fields over it, then apply
// "_copy._mod" edits. Covers the modes character data uses; unknown modes are skipped and counted.

const clone = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));
// Fields that describe the original printing, not the copy.
const NOT_INHERITED = new Set(['_copy', 'reprintedAs', 'srd', 'srd52', 'basicRules', 'basicRules2024', 'otherSources', 'page', 'hasFluff', 'hasFluffImages', '_versions']);

function replaceTxtIn(value, re, withText) {
  if (typeof value === 'string') return value.replace(re, withText);
  if (Array.isArray(value)) return value.map((v) => replaceTxtIn(v, re, withText));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = k === 'type' ? v : replaceTxtIn(v, re, withText);
    return out;
  }
  return value;
}

const nameOf = (x) => (x && typeof x === 'object' ? x.name : x);

function applyOne(obj, prop, mod, stats) {
  const arr = (p) => (Array.isArray(obj[p]) ? obj[p] : (obj[p] = []));
  const items = mod.items === undefined ? [] : (Array.isArray(mod.items) ? mod.items : [mod.items]);
  switch (mod.mode) {
    case 'replaceTxt': {
      const re = new RegExp(mod.replace, mod.flags || 'g');
      const props = prop === '*' ? ['entries', 'headerEntries', 'footerEntries'] : [prop];
      for (const p of props) if (obj[p] !== undefined) obj[p] = replaceTxtIn(obj[p], re, mod.with);
      return;
    }
    case 'appendArr': arr(prop).push(...clone(items)); return;
    case 'prependArr': arr(prop).unshift(...clone(items)); return;
    case 'insertArr': arr(prop).splice(mod.index ?? 0, 0, ...clone(items)); return;
    case 'replaceArr': {
      const a = arr(prop);
      const target = mod.replace;
      const i = typeof target === 'object' && target !== null && 'index' in target
        ? target.index
        : a.findIndex((x) => nameOf(x) === (typeof target === 'object' ? target.name || target.regex : target));
      if (i >= 0) a.splice(i, 1, ...clone(items)); else stats.skipped++;
      return;
    }
    case 'removeArr': {
      const names = new Set((mod.names ? [].concat(mod.names) : items.map(nameOf)));
      obj[prop] = arr(prop).filter((x) => !names.has(nameOf(x)));
      return;
    }
    case 'appendStr': obj[prop] = (obj[prop] || '') + (mod.joiner || '') + mod.str; return;
    case 'replaceName': {
      const a = arr(prop);
      const x = a.find((e) => nameOf(e) === mod.replace);
      if (x && typeof x === 'object') x.name = mod.with; else stats.skipped++;
      return;
    }
    default: stats.skipped++;
  }
}

export function applyMods(obj, mods, stats = { skipped: 0 }) {
  for (const [prop, list] of Object.entries(mods || {})) {
    for (const mod of [].concat(list)) {
      if (typeof mod === 'string') { if (mod === 'remove') delete obj[prop]; else stats.skipped++; continue; }
      applyOne(obj, prop, mod, stats);
    }
  }
  return obj;
}

// find(type, name, source) returns the base entity (already resolved or not) or undefined.
export function resolveCopy(entity, find, stats = { skipped: 0, missing: 0 }, depth = 0) {
  if (!entity || !entity._copy) return entity;
  const ref = entity._copy;
  const baseRaw = find(ref.name, ref.source, ref);
  if (!baseRaw || depth > 5) { stats.missing++; const { _copy, ...rest } = entity; return rest; } // eslint-disable-line no-unused-vars
  const base = resolveCopy(baseRaw, find, stats, depth + 1);
  const out = {};
  const preserve = ref._preserve || {};
  for (const [k, v] of Object.entries(base)) if (!NOT_INHERITED.has(k) || preserve[k]) out[k] = clone(v);
  for (const [k, v] of Object.entries(entity)) if (k !== '_copy') out[k] = clone(v);
  applyMods(out, ref._mod, stats);
  return out;
}

// Written by Irmak Hakman — 2026-11-20 00:20
// The char-sheet sheet's Feats text, read the same way everywhere (server and the print page share this file).
// Three styles:
//   pairs:  "Name\n-------\nexplanation\n-------\nName 2\n-------\nexplanation 2\n-------"
//           (the name above, its explanation between two dashed lines)
//   blocks: "Name\nexplanation\n-------\nName 2\nexplanation 2"  (each dashed section: name first, then explanation)
//   lines:  no dashed lines: one feat per line
// The style is chosen from the text itself; nothing is assumed when there are no dashed lines.

export const SEP = /^\s*-{3,}\s*$/;

const cleanName = (s) => {
  const n = String(s || '').trim().replace(/^[•*–—·-]+\s*/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  return n.length <= 80 ? n : '';
};

// → { style: 'pairs' | 'blocks' | 'lines', feats: [{ line, name, description }] }  (feats: [] for 'lines')
export function parseFeatText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  if (!lines.some((l) => SEP.test(l))) return { style: 'lines', feats: [] };
  const chunks = [];
  let cur = [];
  for (const l of lines) {
    if (SEP.test(l)) { chunks.push(cur); cur = []; } else cur.push(l);
  }
  chunks.push(cur);
  const cs = chunks.map((c) => c.map((x) => x.trim()).filter(Boolean)).filter((c) => c.length);
  if (!cs.length) return { style: 'blocks', feats: [] };

  // Pairs when the sections alternate: one-line names at the even places (the first one included).
  const even = cs.filter((_, i) => i % 2 === 0);
  const pairs = cs.length > 1 && cs[0].length === 1 && even.filter((c) => c.length === 1).length >= Math.ceil(even.length * 0.75);
  const feats = [];
  if (pairs) {
    for (let i = 0; i < cs.length; i += 2) {
      const head = cs[i];
      const body = [...head.slice(1), ...(cs[i + 1] || [])];
      feats.push({ line: head[0], name: cleanName(head[0]), description: body.join('\n') });
    }
    return { style: 'pairs', feats };
  }
  for (const c of cs) feats.push({ line: c[0], name: cleanName(c[0]), description: c.slice(1).join('\n') });
  return { style: 'blocks', feats };
}

// Appends new feats to the text in the same style: [{ name, note }] (note: e.g. "Level 4").
export function appendFeatText(text, add) {
  const before = String(text || '').replace(/\s+$/, '');
  if (!add.length) return before;
  const { style } = parseFeatText(before);
  if (style === 'pairs') {
    const closed = !before || SEP.test(before.split('\n').pop()) ? before : `${before}\n-------`;
    return [closed, ...add.map((f) => `${f.name}\n-------\n${f.note || ''}\n-------`)].filter(Boolean).join('\n');
  }
  if (style === 'blocks') return [before, ...add.map((f) => `${f.name}${f.note ? `\n${f.note}` : ''}`)].filter(Boolean).join('\n-------\n');
  return [before, ...add.map((f) => `${f.name}${f.note ? ` (${f.note})` : ''}`)].filter(Boolean).join('\n');
}

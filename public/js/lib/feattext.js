// Written by Irmak Hakman — 2026-11-20 03:00
// The char-sheet sheet's Feats text, read the same way everywhere (server and the print page share this file).
//
// The user's format (2026-11-20):
//   feat1
//   feat2*homemade
//   -----------
//   requirements
//   description
//   -----------
//   feat3
// Lines outside dashed sections are feat names, one per line. A section between two dashed lines is the description
// of the feat on the line just above it. Sentence-like lines right under a name (written without the opening dashes)
// are that feat's description too, and the dashed line after them only ends it.
// Without any dashed line, the text is left to the line reader (style 'lines').

export const SEP = /^\s*-{3,}\s*$/;

// "feat2*homemade" → "feat2"; "Ability Score Improvement (int+2)" → "Ability Score Improvement".
export const cleanName = (s) => {
  const n = String(s || '').trim()
    .replace(/^[•*–—·-]+\s*/, '')
    .replace(/\s*\*\s*homemade\s*$/i, '').replace(/\*+$/, '')
    .replace(/\s*\([^)]*\)\s*$/, '').trim();
  return n.length <= 80 ? n : '';
};

// A line that reads like a feat name, not like description text.
export function looksLikeName(line) {
  const s = String(line || '').trim();
  if (!s || s.length > 60 || SEP.test(s)) return false;
  if (/prerequisite/i.test(s)) return false;                                   // "General Feat (Prerequisites: …)"
  if (/^(origin|general|fighting style|epic boon)( feat)?\b/i.test(s) && /feat|\(/i.test(s)) return false; // category lines
  const core = s.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*\*\s*homemade\s*$/i, '');
  if (!core || /[.!?;:,]$/.test(core) || core.includes(': ')) return false;
  if (core.split(/\s+/).length > 7) return false;
  if (/^[+\-−]/.test(core)) return false;            // "+2 HP per level"
  if (/^(you|your|when|if|as|this|the|a|an|once|while)\b/i.test(core) && core.split(/\s+/).length > 3) return false; // sentences
  return true;
}

// → { style: 'sections' | 'lines', feats: [{ line, name, description }] }  (feats: [] for 'lines')
export function parseFeatText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  if (!lines.some((l) => SEP.test(l))) return { style: 'lines', feats: [] };
  const feats = [];
  let cur = null;          // the feat the next description lines belong to
  let inSection = false;   // between an opening and a closing dashed line
  let implicit = false;    // cur already has description lines written without the opening dashes
  const add = (l) => { if (cur) cur.body.push(l); };
  for (const raw of lines) {
    const l = raw.trim();
    if (SEP.test(l)) {
      if (inSection) { inSection = false; implicit = false; continue; }
      if (implicit) { implicit = false; continue; }   // ends a description written without opening dashes
      inSection = true;                                // opens the description of the feat above
      continue;
    }
    if (inSection) { add(l); continue; }
    if (!l) { if (implicit) add(''); continue; }
    if (looksLikeName(l)) {
      cur = { line: l, name: cleanName(l), body: [] };
      feats.push(cur);
      implicit = false;
    } else if (cur) {
      add(l);
      implicit = true;
    }
  }
  return {
    style: 'sections',
    feats: feats.map((f) => ({ line: f.line, name: f.name, description: f.body.join('\n').replace(/\n{3,}/g, '\n\n').trim() })),
  };
}

// Appends new feats in the same format: a name line, and its note as a dashed section. [{ name, note }]
export function appendFeatText(text, add) {
  const before = String(text || '').replace(/\s+$/, '');
  if (!add.length) return before;
  const { style } = parseFeatText(before);
  if (style === 'sections') {
    return [before, ...add.map((f) => (f.note ? `${f.name}\n-----------\n${f.note}\n-----------` : f.name))].filter(Boolean).join('\n');
  }
  return [before, ...add.map((f) => `${f.name}${f.note ? ` (${f.note})` : ''}`)].filter(Boolean).join('\n');
}

// Removes feats cc added (a step back to a lower level): [{ name, note }] as appendFeatText wrote them. In the
// sections style: the name line and the dashed section under it holding the note; otherwise the "Name (note)" line.
export function removeFeatText(text, items) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  for (const f of items) {
    const name = String(f.name).trim();
    const note = String(f.note || '').trim();
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      // Sections style: "Name", "-----", "note", "-----" → all four lines go.
      if (l === name && note && SEP.test(lines[i + 1] || '') && (lines[i + 2] || '').trim() === note && SEP.test(lines[i + 3] || '')) {
        lines.splice(i, 4);
        break;
      }
      // Lines style: "Name (note)" (or a bare "Name").
      if (l === `${name} (${note})` || (!note && l === name)) {
        lines.splice(i, 1);
        break;
      }
    }
  }
  return lines.join('\n').replace(/^\n+/, '').replace(/\n+$/, '');
}

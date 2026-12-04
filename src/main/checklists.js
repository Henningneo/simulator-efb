'use strict';
// Checklisten: eingebaute (<App>/data/checklists) + eigene (Dokumente\SimEFB\checklists)

const fs = require('fs');
const path = require('path');

function readDir(dir, source) {
  let files = [];
  try {
    files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.json'));
  } catch (_) {
    return [];
  }
  const out = [];
  for (const f of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (!data || !Array.isArray(data.sections)) continue;
      out.push({ id: `${source}:${f}`, source, ...data });
    } catch (e) {
      out.push({ id: `${source}:${f}`, source, name: `${f} (Fehler)`, error: String(e.message), sections: [] });
    }
  }
  return out;
}

function loadChecklists(appRoot, userRoot) {
  return [
    ...readDir(path.join(appRoot, 'data', 'checklists'), 'builtin'),
    ...readDir(path.join(userRoot, 'checklists'), 'user')
  ];
}

module.exports = { loadChecklists };

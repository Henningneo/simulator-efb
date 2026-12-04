'use strict';
// Theme-Verwaltung
// Eingebaute Themes: <App>/themes/<id>/theme.json (+ optional theme.css)
// Eigene Themes/Assets: Dokumente\SimEFB\themes\<id>\ (theme.json, background.*, logo.*, theme.css)

const fs = require('fs');
const path = require('path');

const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.svg', '.gif'];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return null;
  }
}

function findAsset(dir, base) {
  for (const ext of IMG_EXT) {
    const f = path.join(dir, base + ext);
    if (fs.existsSync(f)) return base + ext;
  }
  return null;
}

function listDirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  } catch (_) {
    return [];
  }
}

function loadThemes(appRoot, userRoot) {
  const builtinDir = path.join(appRoot, 'themes');
  const userDir = path.join(userRoot, 'themes');
  const themes = {};

  for (const id of listDirs(builtinDir)) {
    if (id.startsWith('_')) continue;
    const def = readJson(path.join(builtinDir, id, 'theme.json'));
    if (!def) continue;
    themes[id] = {
      ...def,
      id,
      baseTheme: id,
      source: 'builtin',
      cssUrl: fs.existsSync(path.join(builtinDir, id, 'theme.css')) ? `app://efb/themes/${id}/theme.css` : null
    };
  }

  // Eingebaute Varianten (z. B. Condor-Farben) erben von ihrem Basis-Theme
  for (const t of Object.values(themes)) {
    const parent = t.extends && themes[t.extends];
    if (!parent || parent === t) continue;
    Object.assign(t, {
      ...parent, ...t,
      vars: { ...(parent.vars || {}), ...(t.vars || {}) },
      baseTheme: parent.baseTheme,
      cssUrl: t.cssUrl || parent.cssUrl
    });
  }

  for (const id of listDirs(userDir)) {
    if (id.startsWith('_')) continue;
    const dir = path.join(userDir, id);
    const def = readJson(path.join(dir, 'theme.json'));
    let theme = themes[id] ? { ...themes[id] } : null;

    if (def) {
      const parent = def.extends && themes[def.extends] ? themes[def.extends] : null;
      theme = {
        ...(parent || {}),
        ...(theme || {}),
        ...def,
        vars: { ...((parent && parent.vars) || {}), ...((theme && theme.vars) || {}), ...(def.vars || {}) },
        id,
        baseTheme: (theme && theme.baseTheme) || (parent && parent.baseTheme) || id,
        source: 'user'
      };
    }
    if (!theme) continue;

    const bg = findAsset(dir, 'background');
    const logo = findAsset(dir, 'logo');
    const stamp = Date.now();
    if (bg) theme.backgroundUrl = `app://efb/user/themes/${encodeURIComponent(id)}/${bg}?v=${stamp}`;
    if (logo) theme.logoUrl = `app://efb/user/themes/${encodeURIComponent(id)}/${logo}?v=${stamp}`;
    if (fs.existsSync(path.join(dir, 'theme.css'))) {
      theme.userCssUrl = `app://efb/user/themes/${encodeURIComponent(id)}/theme.css?v=${stamp}`;
    }
    themes[id] = theme;
  }

  return Object.values(themes).sort((a, b) => (a.order || 99) - (b.order || 99) || a.name.localeCompare(b.name));
}

module.exports = { loadThemes };

// SimEFB – Renderer-Hauptdatei: Navigation, Themes, gemeinsamer Zustand

import { esc, $, pad, toast, errMsg } from './util.js';
import { icon } from './icons.js';
import dashboard from './modules/dashboard.js';
import ofp from './modules/ofp.js';
import weather from './modules/weather.js';
import calc from './modules/calc.js';
import checklists from './modules/checklists.js';
import timers from './modules/timers.js';
import vatsim from './modules/vatsim.js';
import settingsPage from './modules/settings.js';
import { createPanelModule } from './modules/panel.js';

const api = window.efb;

// ---------- gemeinsamer Zustand ----------
const bus = new EventTarget();
const ctx = {
  settings: null,
  themes: [],
  ofp: null,
  api,
  on(evt, fn) {
    bus.addEventListener(evt, e => fn(e.detail));
  },
  emit(evt, detail) {
    bus.dispatchEvent(new CustomEvent(evt, { detail }));
  },
  async saveSettings(patch) {
    ctx.settings = await api.setSettings(patch);
    ctx.emit('settings', ctx.settings);
    return ctx.settings;
  },
  setOfp(data) {
    ctx.ofp = data;
    try {
      if (data) localStorage.setItem('efb.ofp', JSON.stringify(data));
      else localStorage.removeItem('efb.ofp');
    } catch (_) {
      // Speicher voll: OFP bleibt nur bis zum Neustart erhalten
    }
    ctx.emit('ofp', data);
    renderFlightInfo();
  },
  async loadOfp() {
    const s = ctx.settings.simbrief || {};
    const data = await api.simbriefLatest({ username: s.username, userid: s.userid });
    ctx.setOfp(data);
    return data;
  },
  navigate,
  openInPanel(panelId, url) {
    const id = 'panel:' + panelId;
    const mod = modules.find(m => m.id === id);
    if (!mod || mod.openMode === 'external') {
      api.openExternal(url);
      return;
    }
    navigate(id);
    const wv = mounted.get(id)?.page.querySelector('webview, iframe.web-frame');
    if (!wv) return;
    const go = () => wv.loadURL(url).catch(() => {});
    // Webview braucht nach dem Erzeugen einen Moment bis dom-ready
    try {
      wv.getURL();
      go();
    } catch (_) {
      wv.addEventListener('dom-ready', go, { once: true });
    }
  },
  applyTheme,
  rebuildNav,
  async reloadThemes() {
    ctx.themes = await api.listThemes();
    fillThemeSelect();
    applyTheme(ctx.settings.theme);
  },
  toast,
  errMsg
};

// ---------- Seiten ----------
const staticModules = [dashboard, ofp, weather, calc, checklists, timers, vatsim];
let modules = [];
const mounted = new Map(); // id -> { page, hooks }
let current = null;

const GROUP_ORDER = ['EFB', 'VATSIM', 'Flugzeug', 'Bodenabfertigung', 'Planung', 'Tracking', 'Weitere', 'System'];

function buildModuleList() {
  const panels = (ctx.settings.panels || []).filter(p => p.enabled !== false);
  const panelModules = panels.map(p => createPanelModule(p));
  modules = [...staticModules, ...panelModules, settingsPage];
}

function rebuildNav() {
  buildModuleList();
  const nav = $('#sidenav');
  const groups = new Map();
  for (const m of modules) {
    const g = m.group || 'Weitere';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(m);
  }
  const order = [...groups.keys()].sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a), ib = GROUP_ORDER.indexOf(b);
    return (ia < 0 ? 50 : ia) - (ib < 0 ? 50 : ib);
  });
  const pinned = (ctx.settings.pinnedNav || []).filter(id => modules.some(m => m.id === id));
  const item = m => {
    const on = pinned.includes(m.id);
    return `<button class="nav-item${on ? ' pinned' : ''}" data-id="${esc(m.id)}" title="${esc(m.title)}"><span class="nav-ic">${icon(m.icon)}</span><span class="nav-label">${esc(m.title)}</span>` +
      `<span class="nav-pin" role="button" tabindex="-1" data-pin="${esc(m.id)}" title="${on ? 'Lösen' : 'Oben anpinnen'}">${icon('pin')}</span></button>`;
  };
  const pinHtml = pinned.length
    ? `<div class="nav-group nav-group-pinned">Angepinnt</div>` + pinned.map(id => item(modules.find(m => m.id === id))).join('')
    : '';
  nav.innerHTML = pinHtml + order
    .map(g => {
      const list = groups.get(g);
      return list.length ? `<div class="nav-group">${esc(g)}</div>` + list.map(item).join('') : '';
    })
    .join('');
  nav.querySelectorAll('.nav-item').forEach(b => b.addEventListener('click', e => {
    const pin = e.target.closest('.nav-pin');
    if (pin) { e.stopPropagation(); togglePin(pin.dataset.pin); return; }
    navigate(b.dataset.id);
  }));

  // Seiten entfernen, deren Panel gelöscht oder geändert wurde
  for (const [id, entry] of mounted) {
    const m = modules.find(x => x.id === id);
    if (!m || (m.signature && entry.signature !== m.signature)) {
      entry.page.remove();
      mounted.delete(id);
    }
  }
  if (current && !modules.find(m => m.id === current)) current = null;
  markActive();
}

async function togglePin(id) {
  const list = [...(ctx.settings.pinnedNav || [])];
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1); else list.push(id);
  await ctx.saveSettings({ pinnedNav: list });
  rebuildNav();
}

function markActive() {
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.id === current));
}

function navigate(id) {
  const m = modules.find(x => x.id === id) || modules[0];
  if (!mounted.has(m.id)) {
    const page = document.createElement('section');
    page.className = 'page inactive' + (m.panel ? ' panel-page' : '');
    page.dataset.id = m.id;
    $('#content').appendChild(page);
    let hooks = {};
    try {
      hooks = m.mount(page, ctx) || {};
    } catch (e) {
      page.innerHTML = `<div class="card"><p class="error">Fehler beim Laden der Seite: ${esc(errMsg(e))}</p></div>`;
      console.error(e);
    }
    mounted.set(m.id, { page, hooks, signature: m.signature });
  }
  if (current && current !== m.id && mounted.has(current)) {
    const prev = mounted.get(current);
    prev.page.classList.add('inactive');
    prev.hooks.onHide && prev.hooks.onHide();
  }
  current = m.id;
  const entry = mounted.get(m.id);
  entry.page.classList.remove('inactive');
  entry.hooks.onShow && entry.hooks.onShow();
  markActive();
  api.setSettings({ lastPage: m.id }).catch(() => {});
}

// ---------- Themes ----------
function fillThemeSelect() {
  const sel = $('#theme-select');
  sel.innerHTML = ctx.themes.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  sel.value = ctx.settings.theme;
}

function applyTheme(id) {
  const theme = ctx.themes.find(t => t.id === id) || ctx.themes[0];
  if (!theme) return;
  const root = document.documentElement;
  // alte Variablen entfernen
  for (const prop of [...root.style]) if (prop.startsWith('--')) root.style.removeProperty(prop);
  for (const [k, v] of Object.entries(theme.vars || {})) root.style.setProperty(k, v);
  if (theme.backgroundUrl) {
    root.style.setProperty('--bg-css', `url("${theme.backgroundUrl}") center / cover no-repeat, ${theme.vars?.['--bg-css'] || '#000'}`);
  }
  if (theme.backgroundUrl && theme.vars?.['--bg-overlay-image']) {
    root.style.setProperty('--bg-overlay', theme.vars['--bg-overlay-image']);
  }
  document.body.dataset.theme = theme.baseTheme || theme.id;
  $('#theme-css').setAttribute('href', theme.cssUrl || '');
  $('#theme-user-css').setAttribute('href', theme.userCssUrl || '');

  const logo = $('#brand-logo');
  if (theme.logoUrl) {
    logo.src = theme.logoUrl;
    logo.hidden = false;
  } else {
    logo.removeAttribute('src');
    logo.hidden = true;
  }
  $('#brand-title').textContent = theme.brandTitle || 'SimEFB';
  $('#brand-sub').textContent = theme.brandSubtitle || 'Electronic Flight Bag';
  $('#theme-select').value = theme.id;
}

// ---------- Kopfzeile ----------
function renderFlightInfo() {
  const o = ctx.ofp;
  const box = $('#flightinfo');
  if (!o) {
    box.innerHTML = '<span class="muted">Kein OFP geladen</span>';
    return;
  }
  const g = o.general || {};
  const cs = (o.atc && o.atc.callsign) || `${g.icao_airline || ''}${g.flight_number || ''}`;
  const dep = o.origin?.icao_code || '----';
  const arr = o.destination?.icao_code || '----';
  const ac = o.aircraft?.icaocode || o.aircraft?.icao_code || '';
  const reg = o.aircraft?.reg || '';
  box.innerHTML = `${esc(cs)} &nbsp; ${esc(dep)} &rarr; ${esc(arr)} <span class="muted">&nbsp; ${esc(ac)} ${esc(reg)}</span>`;
}

function startClock() {
  const tick = () => {
    const d = new Date();
    $('#clock-utc').textContent = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
    $('#clock-lt').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  tick();
  setInterval(tick, 1000);
}

function setupSettingsButton() {
  const b = $('#btn-settings');
  if (!b) return;
  b.innerHTML = icon('settings');
  b.addEventListener('click', () => navigate('settings'));
}

function setupNavToggle() {
  const b = $('#btn-nav');
  if (!b) return;
  b.innerHTML = icon('sidebar');
  const KEY = 'efb.nav.collapsed';
  const apply = on => {
    document.body.classList.toggle('nav-collapsed', on);
    b.classList.toggle('active', on);
    b.title = on ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen';
  };
  apply(localStorage.getItem(KEY) === '1');
  b.addEventListener('click', () => {
    const on = !document.body.classList.contains('nav-collapsed');
    localStorage.setItem(KEY, on ? '1' : '0');
    apply(on);
    window.dispatchEvent(new Event('resize'));
  });
}

function setupPin() {
  const b = $('#btn-pin');
  if (api.isWeb) { b.hidden = true; return; }
  b.innerHTML = icon('pin');
  const update = () => b.classList.toggle('active', !!ctx.settings.alwaysOnTop);
  update();
  b.addEventListener('click', async () => {
    await ctx.saveSettings({ alwaysOnTop: !ctx.settings.alwaysOnTop });
    update();
    toast(ctx.settings.alwaysOnTop ? 'Fenster bleibt im Vordergrund.' : 'Vordergrund-Modus aus.');
  });
}

// ---------- Start ----------
async function init() {
  ctx.settings = await api.getSettings();
  ctx.themes = await api.listThemes();
  try {
    const cached = localStorage.getItem('efb.ofp');
    if (cached) ctx.ofp = JSON.parse(cached);
  } catch (_) {
    ctx.ofp = null;
  }

  fillThemeSelect();
  applyTheme(ctx.settings.theme);
  $('#theme-select').addEventListener('change', async e => {
    applyTheme(e.target.value);
    await ctx.saveSettings({ theme: e.target.value });
  });

  setupPin();
  setupNavToggle();
  setupSettingsButton();
  renderFlightInfo();
  startClock();
  rebuildNav();
  navigate(ctx.settings.lastPage || 'dashboard');

  if (!api.isWeb) api.setZoom(ctx.settings.zoom || 1);
  else {
    document.body.classList.add('web');
    // Neues Gerät: OFP direkt vom PC holen
    const sb = ctx.settings.simbrief || {};
    if (!ctx.ofp && (sb.username || sb.userid)) ctx.loadOfp().catch(() => {});
  }
}

init().catch(e => {
  console.error(e);
  document.body.innerHTML = `<pre style="color:#fff;padding:20px">Start fehlgeschlagen: ${esc(errMsg(e))}</pre>`;
});

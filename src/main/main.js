'use strict';

const { app, BrowserWindow, ipcMain, protocol, net, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const settings = require('./settings');
const services = require('./services');
const { loadThemes } = require('./themes');
const { loadChecklists } = require('./checklists');
const webserver = require('./webserver');
const crypto = require('crypto');

const APP_ROOT = path.join(__dirname, '..', '..');
const RENDERER_ROOT = path.join(APP_ROOT, 'src', 'renderer');
const PANEL_PARTITION = 'persist:efb-panels';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false } }
]);

let win = null;

function safeJoin(root, rel) {
  const target = path.normalize(path.join(root, rel));
  if (!target.startsWith(path.normalize(root + path.sep)) && target !== path.normalize(root)) return null;
  return target;
}

function registerAppProtocol() {
  protocol.handle('app', req => {
    const url = new URL(req.url);
    let rel = decodeURIComponent(url.pathname);
    let root = RENDERER_ROOT;

    if (rel.startsWith('/themes/')) {
      root = path.join(APP_ROOT, 'themes');
      rel = rel.slice('/themes/'.length);
    } else if (rel.startsWith('/user/')) {
      root = settings.userDir();
      rel = rel.slice('/user/'.length);
      // Aus dem Nutzerordner nur Bilder und CSS ausliefern
      if (!/\.(png|jpe?g|webp|svg|gif|css)$/i.test(rel)) return new Response('Forbidden', { status: 403 });
    } else if (rel === '/' || rel === '') {
      rel = 'index.html';
    }

    const file = safeJoin(root, rel);
    if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  const s = settings.load();
  const bounds = s.windowBounds || { width: 1400, height: 900 };

  win = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b1020',
    title: 'SimEFB',
    autoHideMenuBar: true,
    alwaysOnTop: !!s.alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: false
    }
  });
  if (s.windowMaximized) win.maximize();
  Menu.setApplicationMenu(null);

  win.loadURL('app://efb/index.html');

  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    settings.save({ windowBounds: win.getNormalBounds(), windowMaximized: win.isMaximized() });
  };
  win.on('close', saveBounds);

  // Links aus der EFB-Oberfläche selbst im Standardbrowser öffnen
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Tastenkürzel: F11 Vollbild, Strg+R neu laden (nur EFB-Oberfläche), F12 DevTools
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    } else if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });
}

// Eingebettete Webseiten (<webview>) absichern
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (_event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    if (!/^https?:\/\//i.test(params.src || '')) params.src = 'about:blank';
    params.partition = PANEL_PARTITION;
  });

  if (contents.getType() === 'webview') {
    // Popups (z. B. Login-Fenster) als eigenes Fenster mit gleicher Sitzung öffnen
    contents.setWindowOpenHandler(({ url }) => {
      if (!/^https?:/i.test(url)) return { action: 'deny' };
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1000,
          height: 800,
          autoHideMenuBar: true,
          parent: win || undefined,
          webPreferences: { partition: PANEL_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
        }
      };
    });
  }
});

// ---------- Webapp im Heimnetz ----------
const newToken = () => crypto.randomBytes(12).toString('base64url');

function themesForWeb() {
  const list = loadThemes(APP_ROOT, settings.ensureUserDir());
  return JSON.parse(JSON.stringify(list).replace(/app:\/\/efb\//g, '/'));
}

const webApi = {
  getSettings: () => settings.load(),
  setSettings: patch => {
    const p = { ...(patch || {}) };
    delete p.web; // Webapp-Freigabe nur am PC ändern
    delete p.alwaysOnTop; delete p.zoom; delete p.windowBounds; delete p.windowMaximized;
    return settings.save(p);
  },
  resetPanels: () => settings.save({ panels: settings.DEFAULT_PANELS }),
  listThemes: () => themesForWeb(),
  listChecklists: () => loadChecklists(APP_ROOT, settings.ensureUserDir()),
  simbriefLatest: args => services.simbriefLatest(args || {}),
  weather: (ids, opts) => {
    const w = settings.load().weather || {};
    return services.weather(ids, { source: w.source, ...(opts || {}), apiKey: w.metarTafKey });
  },
  vatsimLookup: args => services.vatsimLookup(args || {}),
  appInfo: () => ({ version: app.getVersion(), electron: process.versions.electron, userDir: settings.userDir(), web: true })
};

async function applyWeb() {
  const w = settings.load().web || {};
  if (!w.enabled) return webserver.stop();
  if (!w.token) settings.save({ web: { ...w, token: newToken() } });
  const port = Math.min(65535, Math.max(1024, Number(w.port) || 8095));
  return webserver.start(port, {
    rendererRoot: RENDERER_ROOT,
    themesRoot: path.join(APP_ROOT, 'themes'),
    userDir: () => settings.ensureUserDir(),
    token: () => (settings.load().web || {}).token,
    api: webApi
  });
}

function webInfo() {
  const w = settings.load().web || {};
  const i = webserver.info();
  return {
    ...i,
    enabled: !!w.enabled,
    urls: i.running ? i.addresses.map(a => `http://${a}:${i.port}/?key=${encodeURIComponent(w.token)}`) : []
  };
}

function registerIpc() {
  ipcMain.handle('settings:get', () => settings.load());
  ipcMain.handle('settings:set', (_e, patch) => {
    const next = settings.save(patch || {});
    if (win && patch && typeof patch.alwaysOnTop === 'boolean') win.setAlwaysOnTop(patch.alwaysOnTop);
    if (patch && patch.web) return applyWeb().then(() => settings.load());
    return next;
  });
  ipcMain.handle('web:info', () => webInfo());
  ipcMain.handle('web:newToken', async () => {
    settings.save({ web: { ...settings.load().web, token: newToken() } });
    await applyWeb();
    return webInfo();
  });
  ipcMain.handle('settings:resetPanels', () => settings.save({ panels: settings.DEFAULT_PANELS }));

  ipcMain.handle('themes:list', () => loadThemes(APP_ROOT, settings.ensureUserDir()));
  ipcMain.handle('checklists:list', () => loadChecklists(APP_ROOT, settings.ensureUserDir()));

  ipcMain.handle('user:openFolder', (_e, sub) => {
    const base = settings.ensureUserDir();
    const target = sub ? safeJoin(base, sub) : base;
    if (target) {
      fs.mkdirSync(target, { recursive: true });
      return shell.openPath(target);
    }
    return 'invalid';
  });
  ipcMain.handle('user:folderPath', () => settings.ensureUserDir());

  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (/^https?:\/\//i.test(String(url))) return shell.openExternal(url);
    return null;
  });

  ipcMain.handle('panels:clearSession', async () => {
    await session.fromPartition(PANEL_PARTITION).clearStorageData();
    return true;
  });

  // Skalierung über die Zoomstufe des Fensters (nicht CSS-zoom, das verfälscht 100vh und eingebettete Seiten)
  ipcMain.handle('app:setZoom', (e, z) => {
    const f = Math.min(2, Math.max(0.5, Number(z) || 1));
    e.sender.setZoomFactor(f);
    return f;
  });

  ipcMain.handle('simbrief:latest', (_e, args) => services.simbriefLatest(args || {}));
  ipcMain.handle('weather:get', (_e, ids, opts) => {
    const w = settings.load().weather || {};
    return services.weather(ids, { source: w.source, ...(opts || {}), apiKey: w.metarTafKey });
  });
  ipcMain.handle('vatsim:lookup', (_e, args) => services.vatsimLookup(args || {}));

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    userDir: settings.userDir()
  }));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    settings.ensureUserDir();
    registerAppProtocol();
    registerIpc();
    // Eingebettete Seiten mit dem normalen Chrome-Kennzeichen laden (ohne "Electron/…" und App-Namen).
    // Einige Seiten (z. B. myVATSIM hinter Cloudflare) behandeln Electron-Clients sonst abweichend.
    const panelSession = session.fromPartition(PANEL_PARTITION);
    panelSession.setUserAgent(app.userAgentFallback.replace(/\s(Electron|SimEFB|sim-efb)\/\S+/gi, ''));
    createWindow();
    applyWeb().catch(e => console.error('Webapp:', e));
  });

  app.on('window-all-closed', () => app.quit());
}

'use strict';

// Webapp im Heimnetz: liefert die EFB-Oberfläche per HTTP aus (Tablet, Handy, zweiter PC)
// und stellt die Funktionen des Hauptprozesses als /api/<name> bereit.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf'
};

let server = null;
let state = { running: false, port: null, error: null };

function isPrivate(addr) {
  const a = String(addr || '').replace(/^::ffff:/, '');
  return a === '::1' || /^127\./.test(a) || /^10\./.test(a) || /^192\.168\./.test(a) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(a) || /^169\.254\./.test(a) || /^f[cd][0-9a-f]{2}:/i.test(a) || /^fe80:/i.test(a);
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) {
      if (n.family === 'IPv4' && !n.internal && isPrivate(n.address)) out.push(n.address);
    }
  }
  return out;
}

function cookie(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}

function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > 2e6) { reject(new Error('zu groß')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeJoin(root, rel) {
  const target = path.normalize(path.join(root, rel));
  if (!target.startsWith(path.normalize(root + path.sep))) return null;
  return target;
}

/**
 * @param {object} opt
 * @param {string} opt.rendererRoot
 * @param {string} opt.themesRoot
 * @param {() => string} opt.userDir
 * @param {() => string} opt.token   Zugangsschlüssel
 * @param {Record<string, Function>} opt.api
 */
function createHandler(opt) {
  return async (req, res) => {
    try {
      if (!isPrivate(req.socket.remoteAddress)) {
        res.writeHead(403); res.end('Nur im Heimnetz erreichbar.'); return;
      }
      const url = new URL(req.url, 'http://x');
      const token = opt.token();

      // Anmeldung über den Link mit ?key=…; danach Cookie
      const key = url.searchParams.get('key');
      if (key) {
        if (key === token) {
          res.writeHead(302, {
            'Set-Cookie': `efbkey=${encodeURIComponent(token)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`,
            Location: url.pathname
          });
        } else {
          res.writeHead(401, { 'Content-Type': TYPES['.html'] });
          res.write(page('Falscher Zugangsschlüssel', 'Bitte den aktuellen Link aus der SimEFB-App (Einstellungen → Webapp) verwenden.'));
        }
        res.end();
        return;
      }
      const publicFile = url.pathname === '/manifest.webmanifest' || url.pathname === '/icon.svg';
      if (!publicFile && cookie(req, 'efbkey') !== token) {
        res.writeHead(401, { 'Content-Type': TYPES['.html'] });
        res.end(page('SimEFB', 'Zugriff nur mit dem Link aus der SimEFB-App: Einstellungen → Webapp im Heimnetz.'));
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'POST erwartet' }); return; }
        const fn = opt.api[url.pathname.slice(5)];
        if (!fn) { sendJson(res, 404, { error: 'Unbekannte Funktion' }); return; }
        let args = [];
        const raw = await readBody(req);
        if (raw) args = JSON.parse(raw);
        if (!Array.isArray(args)) args = [args];
        try {
          sendJson(res, 200, { ok: true, result: await fn(...args) });
        } catch (e) {
          sendJson(res, 200, { ok: false, error: (e && e.message) || String(e) });
        }
        return;
      }

      let rel = decodeURIComponent(url.pathname);
      let root = opt.rendererRoot;
      if (rel.startsWith('/themes/')) {
        root = opt.themesRoot; rel = rel.slice('/themes/'.length);
      } else if (rel.startsWith('/user/')) {
        root = opt.userDir(); rel = rel.slice('/user/'.length);
        if (!/\.(png|jpe?g|webp|svg|gif|css)$/i.test(rel)) { res.writeHead(403); res.end(); return; }
      } else if (rel === '/' || rel === '') {
        rel = 'index.html';
      }
      const file = safeJoin(root, rel.replace(/^\/+/, ''));
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, { error: (e && e.message) || String(e) });
      else res.end();
    }
  };
}

function page(title, text) {
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title></head><body style="font-family:system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;min-height:90vh">
<div style="max-width:420px;text-align:center"><h1 style="font-size:22px">${title}</h1><p>${text}</p></div></body></html>`;
}

function stop() {
  return new Promise(resolve => {
    if (!server) { state = { running: false, port: null, error: null }; resolve(); return; }
    const s = server;
    server = null;
    s.close(() => resolve());
    s.closeAllConnections?.();
    state = { running: false, port: null, error: null };
  });
}

async function start(port, opt) {
  await stop();
  return new Promise(resolve => {
    const s = http.createServer(createHandler(opt));
    s.on('error', e => {
      state = { running: false, port, error: e.code === 'EADDRINUSE' ? `Port ${port} ist belegt.` : e.message };
      server = null;
      resolve(state);
    });
    s.listen(port, '0.0.0.0', () => {
      server = s;
      state = { running: true, port, error: null };
      resolve(state);
    });
  });
}

function info() {
  return { ...state, addresses: lanAddresses() };
}

module.exports = { start, stop, info, isPrivate };

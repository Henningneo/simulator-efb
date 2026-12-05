// Generische Seite für eingebettete Web-Inhalte (Fenix EFB, VATSIM Radar, GSX-Panel usw.)

import { esc } from '../util.js';
import { icon } from '../icons.js';
import { createFrame, isWeb, resolveUrl } from '../frame.js';

export const PANEL_ICONS = {
  fenix: 'plane',
  gsx: 'truck',
  vdgs: 'dock',
  elevatex: 'track',
  'vatsim-radar': 'radar',
  'vatsim-fp': 'ofp',
  'msfs-planner': 'map',
  simbrief: 'ofp'
};

function isLocal(url) {
  return /^https?:\/\/(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url || '');
}

export function createPanelModule(cfg) {
  return {
    id: 'panel:' + cfg.id,
    title: cfg.name,
    group: cfg.group || 'Weitere',
    icon: cfg.icon || PANEL_ICONS[cfg.id] || 'link',
    panel: true,
    openMode: cfg.openMode || 'embed',
    signature: `${cfg.url}|${cfg.name}|${cfg.openMode || ""}`,
    mount(page, ctx) {
      page.innerHTML = `
        <div class="panel-ctrl" data-r="ctrl">
          <button class="panel-ctrl-tab" data-t="toggle" title="Steuerung (Zurück, Neu laden, Zoom …)">${icon('chevronDown')}</button>
          <div class="panel-ctrl-bar">
            <button class="icon-btn" data-a="back" title="Zurück">${icon('back')}</button>
            <button class="icon-btn" data-a="forward" title="Vor">${icon('forward')}</button>
            <button class="icon-btn" data-a="reload" title="Neu laden">${icon('reload')}</button>
            <button class="icon-btn" data-a="home" title="Startseite des Panels">${icon('homeSmall')}</button>
            <button class="icon-btn" data-a="zoomOut" title="Verkleinern">${icon('zoomOut')}</button>
            <button class="icon-btn" data-a="zoomIn" title="Vergrößern">${icon('zoomIn')}</button>
            <button class="icon-btn" data-a="external" title="Im Standardbrowser öffnen">${icon('external')}</button>
            <span class="url" data-r="url" hidden>${esc(resolveUrl(cfg.url || ''))}</span>
          </div>
        </div>
        <div class="panel-body" data-r="body"></div>`;

      const body = page.querySelector('[data-r=body]');
      const urlLabel = page.querySelector('[data-r=url]');
      let wv = null;
      let zoom = 1;
      let loadedOnce = false;
      let failed = false;
      let forceEmbed = false;

      const showMsg = (html, withRetry = true) => {
        let msg = body.querySelector('.panel-msg');
        if (!msg) {
          msg = document.createElement('div');
          msg.className = 'panel-msg';
          body.appendChild(msg);
        }
        msg.innerHTML = html + (withRetry ? '<div><button class="btn" data-a="retry">Erneut versuchen</button> <button class="btn secondary" data-a="settings">Adresse ändern</button></div>' : '');
        msg.querySelector('[data-a=retry]')?.addEventListener('click', () => {
          msg.remove();
          wv ? wv.reload() : create();
        });
        msg.querySelector('[data-a=settings]')?.addEventListener('click', () => ctx.navigate('settings'));
      };

      const create = () => {
        if (!cfg.url) {
          showMsg(`<h2>${esc(cfg.name)}</h2><p>Für dieses Panel ist noch keine Adresse eingetragen.</p>${cfg.note ? `<p class="hint">${esc(cfg.note)}</p>` : ''}`);
          return;
        }
        if (cfg.openMode === 'external' && !forceEmbed) {
          showMsg(`<h2>${esc(cfg.name)}</h2>
            <p>Dieses Panel öffnet sich im Standardbrowser.</p>
            ${cfg.note ? `<p class="hint">${esc(cfg.note)}</p>` : ''}
            <div class="row" style="justify-content:center">
              <button class="btn" data-a="ext-open">${icon('external')} Im Standardbrowser öffnen</button>
              <button class="btn secondary" data-a="embed">Trotzdem hier laden</button>
            </div>`, false);
          body.querySelector('[data-a=ext-open]').addEventListener('click', () => ctx.api.openExternal(resolveUrl(cfg.url)));
          body.querySelector('[data-a=embed]').addEventListener('click', () => {
            forceEmbed = true;
            body.querySelector('.panel-msg')?.remove();
            create();
          });
          return;
        }
        wv = createFrame(cfg.url);
        body.appendChild(wv);
        if (isWeb) {
          // Im Browser sind Ladefehler und Einbettungssperren fremder Seiten nicht erkennbar: Hinweis anbieten
          const tip = document.createElement('div');
          tip.className = 'web-frame-tip';
          tip.innerHTML = `Seite bleibt leer? Manche Seiten erlauben keine Einbettung. <button class="btn small secondary" data-a="tip-ext">In neuem Tab öffnen</button> <button class="icon-btn" data-a="tip-close" title="Ausblenden">×</button>`;
          body.appendChild(tip);
          tip.querySelector('[data-a=tip-ext]').addEventListener('click', () => ctx.api.openExternal(resolveUrl(cfg.url)));
          tip.querySelector('[data-a=tip-close]').addEventListener('click', () => tip.remove());
        }

        wv.addEventListener('did-navigate', e => (urlLabel.textContent = e.url || (e.detail && e.detail.url) || urlLabel.textContent));
        wv.addEventListener('did-navigate-in-page', e => e.isMainFrame && (urlLabel.textContent = e.url));
        wv.addEventListener('did-start-loading', () => (failed = false));
        wv.addEventListener('did-finish-load', () => {
          if (failed) return; // Chromium meldet nach einer Fehlerseite ebenfalls "fertig"
          loadedOnce = true;
          body.querySelector('.panel-msg')?.remove();
          if (zoom !== 1) wv.setZoomFactor(zoom);
          // Laravel-Seiten (z. B. myVATSIM) melden abgelaufene Sitzungen/Formular-Token mit "Page Expired" (HTTP 419)
          let title = '';
          try { title = wv.getTitle() || ''; } catch (_) { /* noch nicht bereit */ }
          if (/page expired/i.test(title)) {
            showMsg(`<h2>Sitzung abgelaufen</h2>
              <p>Die Seite meldet „Page Expired“. Das passiert, wenn das Formular-Token oder die Anmeldung abgelaufen ist, etwa weil die Seite lange offen war.</p>
              <div class="row" style="justify-content:center">
                <button class="btn" data-a="fresh">Neu laden (Startadresse)</button>
                <button class="btn secondary" data-a="ext">Im Browser öffnen</button>
              </div>
              <p class="hint">Hilft das nicht: unter Einstellungen „Web-Logins löschen“ und neu anmelden.</p>`, false);
            body.querySelector('[data-a=fresh]')?.addEventListener('click', () => {
              body.querySelector('.panel-msg')?.remove();
              wv.loadURL(cfg.url);
            });
            body.querySelector('[data-a=ext]')?.addEventListener('click', () => ctx.api.openExternal(urlLabel.textContent || cfg.url));
          }
        });
        wv.addEventListener('did-fail-load', e => {
          if (!e.isMainFrame || e.errorCode === -3) return; // -3 = abgebrochen (normal bei Weiterleitungen)
          failed = true;
          const local = isLocal(cfg.url);
          showMsg(`
            <h2>${esc(cfg.name)} nicht erreichbar</h2>
            <p class="mono">${esc(e.validatedURL || cfg.url)}<br>${esc(e.errorDescription || '')} (${e.errorCode})</p>
            ${local ? '<p>Diese Adresse liegt auf deinem PC bzw. im Heimnetz. Läuft das zugehörige Programm bzw. ist das Flugzeug im Simulator geladen?</p>' : '<p>Bitte Internetverbindung prüfen.</p>'}
            ${cfg.note ? `<p class="hint">${esc(cfg.note)}</p>` : ''}`);
        });
      };

      const ctrl = page.querySelector('[data-r=ctrl]');
      let ctrlTimer = null;
      const ctrlOpen = on => {
        ctrl.classList.toggle('open', on);
        clearTimeout(ctrlTimer);
        if (on) ctrlTimer = setTimeout(() => ctrl.classList.remove('open'), 6000);
      };
      ctrl.querySelector('[data-t=toggle]').addEventListener('click', () => ctrlOpen(!ctrl.classList.contains('open')));
      ctrl.addEventListener('click', e => { if (e.target.closest('[data-a]')) ctrlOpen(true); });
      ctrl.addEventListener('click', e => {
        const b = e.target.closest('[data-a]');
        if (!b) return;
        const a = b.dataset.a;
        if (a === 'external') return ctx.api.openExternal(resolveUrl(urlLabel.textContent || cfg.url));
        if (!wv) return;
        try {
        if (a === 'back' && wv.canGoBack()) wv.goBack();
        if (a === 'forward' && wv.canGoForward()) wv.goForward();
        if (a === 'reload') {
          body.querySelector('.panel-msg')?.remove();
          wv.reload();
        }
        if (a === 'home') wv.loadURL(cfg.url);
        if (a === 'zoomIn' || a === 'zoomOut') {
          zoom = Math.min(2, Math.max(0.5, +(zoom + (a === 'zoomIn' ? 0.1 : -0.1)).toFixed(2)));
          wv.setZoomFactor(zoom);
          ctx.toast(`Zoom ${Math.round(zoom * 100)} %`);
        }
        } catch (_) {
          // Webview noch nicht bereit
        }
      });

      create();

      return {
        onShow() {
          // Lokale Panels (z. B. Fenix EFB) beim erneuten Öffnen ohne Fehlerzustand neu versuchen
          if (wv && !loadedOnce && body.querySelector('.panel-msg')) {
            body.querySelector('.panel-msg').remove();
            wv.reload();
          }
        }
      };
    }
  };
}

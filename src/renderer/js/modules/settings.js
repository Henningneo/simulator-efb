// Einstellungen

import { esc, errMsg } from '../util.js';
import { AIRCRAFT } from './perf-data.js';

export default {
  id: 'settings',
  title: 'Einstellungen',
  icon: 'settings',
  group: 'System',
  mount(page, ctx) {
    let panels = [];

    const render = async () => {
      const s = ctx.settings;
      panels = (s.panels || []).map(p => ({ ...p }));
      const info = await ctx.api.appInfo().catch(() => ({}));

      page.innerHTML = `
        <div class="page-head"><h1>Einstellungen</h1></div>
        <div class="grid cols-2">
          <div class="card accent">
            <h2>SimBrief</h2>
            <div class="grid" style="gap:8px">
              <label class="field">Pilot-ID (empfohlen, siehe SimBrief → Account Settings)<input type="text" data-k="sb-id" value="${esc(s.simbrief.userid)}"></label>
              <label class="field">oder Username<input type="text" data-k="sb-user" value="${esc(s.simbrief.username)}"></label>
            </div>
          </div>
          <div class="card accent">
            <h2>VATSIM</h2>
            <div class="grid" style="gap:8px">
              <label class="field">CID<input type="text" data-k="v-cid" value="${esc(s.vatsim.cid)}"></label>
              <label class="field">Callsign (leer = aus OFP)<input type="text" data-k="v-cs" value="${esc(s.vatsim.callsign)}" style="text-transform:uppercase"></label>
            </div>
          </div>
          <div class="card accent">
            <h2>Flugzeug</h2>
            <label class="field">Aktuell geflogener Typ (für den Performance-Rechner)
              <select class="input" data-k="ac-type">${AIRCRAFT.map(a => `<option value="${esc(a.id)}" ${a.id === (s.aircraft && s.aircraft.type) ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
            </label>
            <p class="hint">Vorerst nur die A320-Familie.</p>
          </div>
          <div class="card accent">
            <h2>Wetter</h2>
            <div class="grid" style="gap:8px">
              <label class="field">METAR-Quelle
                <select class="input" data-k="wx-src">
                  ${[['awc', 'aviationweather.gov (NOAA)'], ['vatsim', 'VATSIM'], ['metartaf', 'metar-taf.com (API-Schlüssel)']].map(([v, n]) => `<option value="${v}" ${v === (s.weather && s.weather.source) ? 'selected' : ''}>${n}</option>`).join('')}
                </select>
              </label>
              <label class="field">API-Schlüssel für metar-taf.com (optional)<input type="password" data-k="wx-key" value="${esc((s.weather && s.weather.metarTafKey) || '')}" autocomplete="off"></label>
            </div>
            <p class="hint">metar-taf.com: Konto anlegen, Guthaben kaufen und den Schlüssel im API-Dashboard kopieren. Jede Abfrage kostet einen Credit.</p>
          </div>
          <div class="card accent">
            <h2>Darstellung</h2>
            <div class="grid" style="gap:8px">
              <label class="field">Theme
                <select class="input" data-k="theme">${ctx.themes.map(t => `<option value="${esc(t.id)}" ${t.id === s.theme ? 'selected' : ''}>${esc(t.name)}${t.source === 'user' ? ' (eigenes)' : ''}</option>`).join('')}</select>
              </label>
              <label class="field desktop-only">Skalierung der Oberfläche
                <select class="input" data-k="zoom">${[0.8, 0.9, 1, 1.1, 1.25, 1.5].map(z => `<option value="${z}" ${Number(s.zoom || 1) === z ? 'selected' : ''}>${Math.round(z * 100)} %</option>`).join('')}</select>
              </label>
              <label class="field desktop-only" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-k="ontop" ${s.alwaysOnTop ? 'checked' : ''}> Fenster immer im Vordergrund</label>
            </div>
            <p class="hint desktop-only">Eigene Hintergründe und Logos: Ordner <span class="mono">${esc(info.userDir || '')}\\themes\\&lt;theme-id&gt;</span>, Dateien <span class="mono">background.jpg</span> bzw. <span class="mono">logo.png</span>.</p>
            <div class="row">
              <button class="btn secondary small desktop-only" data-a="open-themes">Theme-Ordner öffnen</button>
              <button class="btn secondary small" data-a="reload-themes">Themes neu laden</button>
            </div>
          </div>
          <div class="card accent">
            <h2>Info</h2>
            <dl class="kv">
              <dt>Version</dt><dd>${esc(info.version || '')}</dd>
              ${info.electron ? `<dt>Electron</dt><dd>${esc(info.electron)}</dd>` : ''}
              ${info.web ? '<dt>Modus</dt><dd>Webapp (Daten von der SimEFB-App auf dem PC)</dd>' : ''}
              ${info.web ? '' : `<dt>Nutzerordner</dt><dd class="mono" style="white-space:normal">${esc(info.userDir || '')}</dd>`}
            </dl>
            <div class="row desktop-only" style="margin-top:10px">
              <button class="btn secondary small" data-a="open-user">Nutzerordner öffnen</button>
              <button class="btn danger small" data-a="clear-session">Web-Logins löschen</button>
            </div>
            <p class="hint desktop-only">„Web-Logins löschen“ meldet dich in allen eingebetteten Seiten (VATSIM, MSFS Planner, ELEVATEX …) ab.</p>
          </div>
          <div class="card accent desktop-only" data-r="webcard">
            <h2>Webapp im Heimnetz</h2>
            <label class="field" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-k="web-on" ${s.web && s.web.enabled ? 'checked' : ''}> EFB im Heimnetz freigeben (Tablet, Handy, zweiter PC)</label>
            <label class="field" style="max-width:160px">Port<input type="number" data-k="web-port" min="1024" max="65535" value="${esc((s.web && s.web.port) || 8095)}"></label>
            <div data-r="web-status" class="hint">…</div>
            <p class="hint">Den Link im Browser des Tablets öffnen (gleiches WLAN), danach geht es ohne Link weiter. Die App muss auf dem PC laufen. Beim ersten Einschalten fragt die Windows-Firewall: „Private Netzwerke“ zulassen.</p>
          </div>
        </div>

        <h2 style="margin-top:24px">Eingebettete Seiten und Panels</h2>
        <div class="card">
          <table class="tbl" data-r="panels">
            <tr><th>Aktiv</th><th>Name</th><th>Gruppe</th><th>Adresse (URL)</th><th>Öffnen</th><th></th></tr>
            ${panels.map((p, i) => `
              <tr data-i="${i}">
                <td><input type="checkbox" data-f="enabled" ${p.enabled !== false ? 'checked' : ''}></td>
                <td><input type="text" data-f="name" value="${esc(p.name)}" style="width:160px"></td>
                <td><input type="text" data-f="group" value="${esc(p.group || '')}" style="width:130px"></td>
                <td style="width:100%"><input type="url" data-f="url" value="${esc(p.url)}" style="width:100%" placeholder="https://… oder http://localhost:PORT"></td>
                <td><select class="input" data-f="openMode" style="width:150px">
                  <option value="embed" ${p.openMode !== 'external' ? 'selected' : ''}>Eingebettet</option>
                  <option value="external" ${p.openMode === 'external' ? 'selected' : ''}>Standardbrowser</option>
                </select></td>
                <td><button class="btn secondary small" data-del="${i}">Entfernen</button></td>
              </tr>
              ${p.note ? `<tr><td></td><td colspan="5" class="hint" style="white-space:normal;padding-top:0">${esc(p.note)}</td></tr>` : ''}`).join('')}
          </table>
          <div class="row" style="margin-top:12px">
            <button class="btn secondary small" data-a="add-panel">Panel hinzufügen</button>
            <button class="btn secondary small" data-a="reset-panels">Standard wiederherstellen</button>
            <span class="grow"></span>
            <button class="btn" data-a="save-panels">Panels speichern</button>
          </div>
          <p class="hint">Tipp für den Fenix: Läuft die App auf einem zweiten PC oder Tablet-PC, statt <span class="mono">localhost</span> die IPv4-Adresse des Sim-PCs eintragen (ipconfig), z. B. <span class="mono">http://192.168.0.20:8083</span>.</p>
        </div>`;

      bind();
    };

    const collectPanels = () => {
      page.querySelectorAll('[data-r=panels] tr[data-i]').forEach(row => {
        const p = panels[Number(row.dataset.i)];
        p.enabled = row.querySelector('[data-f=enabled]').checked;
        p.name = row.querySelector('[data-f=name]').value.trim() || 'Panel';
        p.group = row.querySelector('[data-f=group]').value.trim() || 'Weitere';
        p.url = row.querySelector('[data-f=url]').value.trim();
        p.openMode = row.querySelector('[data-f=openMode]').value;
      });
    };

    const bind = () => {
      const val = k => page.querySelector(`[data-k="${k}"]`);
      const saveAccounts = async () => {
        await ctx.saveSettings({
          simbrief: { userid: val('sb-id').value.trim(), username: val('sb-user').value.trim() },
          vatsim: { cid: val('v-cid').value.trim(), callsign: val('v-cs').value.trim().toUpperCase() }
        });
        ctx.toast('Gespeichert.');
      };
      ['sb-id', 'sb-user', 'v-cid', 'v-cs'].forEach(k => val(k).addEventListener('change', saveAccounts));

      val('ac-type').addEventListener('change', async e => {
        await ctx.saveSettings({ aircraft: { ...(ctx.settings.aircraft || {}), type: e.target.value } });
        ctx.toast('Flugzeugtyp gespeichert.');
      });
      const saveWx = async () => {
        await ctx.saveSettings({ weather: { source: val('wx-src').value, metarTafKey: val('wx-key').value.trim() } });
        ctx.toast('Gespeichert.');
      };
      val('wx-src').addEventListener('change', saveWx);
      val('wx-key').addEventListener('change', saveWx);

      val('theme').addEventListener('change', async e => {
        ctx.applyTheme(e.target.value);
        await ctx.saveSettings({ theme: e.target.value });
      });
      val('zoom').addEventListener('change', async e => {
        const z = Number(e.target.value);
        await ctx.api.setZoom(z);
        await ctx.saveSettings({ zoom: z });
      });
      val('ontop').addEventListener('change', async e => {
        await ctx.saveSettings({ alwaysOnTop: e.target.checked });
        document.getElementById('btn-pin').classList.toggle('active', e.target.checked);
      });

      // Webapp im Heimnetz
      const renderWeb = async () => {
        const box = page.querySelector('[data-r=web-status]');
        if (!box || !ctx.api.webInfo) return;
        const i = await ctx.api.webInfo().catch(() => null);
        if (!i) { box.textContent = ''; return; }
        if (!i.enabled) { box.textContent = 'Aus.'; return; }
        if (i.error) { box.innerHTML = `<span style="color:var(--danger,#e55)">Fehler: ${esc(i.error)}</span>`; return; }
        if (!i.urls.length) { box.textContent = 'Läuft, aber keine Netzwerkadresse gefunden (WLAN/LAN verbunden?).'; return; }
        box.innerHTML = `<div class="web-urls">${i.urls.map(u => `<div class="web-url"><span class="mono" title="${esc(u)}">${esc(u)}</span><button class="btn secondary small" data-copy="${esc(u)}">Kopieren</button></div>`).join('')}</div>
          <button class="btn secondary small" data-a="web-token">Neuen Link erzeugen</button> <span class="hint">(alte Links und angemeldete Geräte werden ungültig)</span>`;
        box.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(b.dataset.copy); ctx.toast('Link kopiert.'); } catch (_) { ctx.toast('Kopieren nicht möglich.', true); }
        }));
        box.querySelector('[data-a=web-token]')?.addEventListener('click', async () => { await ctx.api.webNewToken(); renderWeb(); });
      };
      const saveWeb = async () => {
        const port = Math.min(65535, Math.max(1024, Number(val('web-port').value) || 8095));
        await ctx.saveSettings({ web: { ...(ctx.settings.web || {}), enabled: val('web-on').checked, port } });
        renderWeb();
      };
      if (!ctx.api.isWeb && val('web-on')) {
        val('web-on').addEventListener('change', saveWeb);
        val('web-port').addEventListener('change', saveWeb);
        renderWeb();
      }

      const act = (name, fn) => page.querySelector(`[data-a="${name}"]`).addEventListener('click', fn);
      act('open-themes', () => ctx.api.openUserFolder('themes'));
      act('open-user', () => ctx.api.openUserFolder());
      act('reload-themes', async () => {
        await ctx.reloadThemes();
        ctx.toast(`${ctx.themes.length} Themes geladen.`);
        render();
      });
      act('clear-session', async () => {
        await ctx.api.clearPanelSession();
        ctx.toast('Web-Logins gelöscht. Panels neu laden, um die Änderung zu sehen.');
      });
      act('add-panel', () => {
        collectPanels();
        panels.push({ id: 'custom-' + Date.now().toString(36), name: 'Neues Panel', group: 'Weitere', url: '', enabled: true });
        ctx.settings = { ...ctx.settings, panels };
        render();
      });
      act('reset-panels', async () => {
        ctx.settings = await ctx.api.resetPanels();
        ctx.rebuildNav();
        ctx.toast('Standard-Panels wiederhergestellt.');
        render();
      });
      act('save-panels', async () => {
        collectPanels();
        try {
          await ctx.saveSettings({ panels });
          ctx.rebuildNav();
          ctx.toast('Panels gespeichert.');
          render();
        } catch (e) {
          ctx.toast(errMsg(e), true);
        }
      });
      page.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
        collectPanels();
        panels.splice(Number(b.dataset.del), 1);
        ctx.settings = { ...ctx.settings, panels };
        render();
      }));
    };

    render();
    return { onShow: render };
  }
};

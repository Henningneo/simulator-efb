// VATSIM Live: eigener Flug, ATC und ATIS an Abflug/Ziel (VATSIM Data Feed v3)

import { esc, errMsg } from '../util.js';
import { ofpSummary } from './ofp-util.js';

const FACILITY = { 1: 'FSS', 2: 'DEL', 3: 'GND', 4: 'TWR', 5: 'APP/DEP', 6: 'CTR' };

export default {
  id: 'vatsim',
  title: 'VATSIM Live',
  icon: 'radar',
  group: 'VATSIM',
  mount(page, ctx) {
    let timer = null;
    let data = null;
    let error = null;
    let loading = false;

    const params = () => {
      const s = ofpSummary(ctx.ofp);
      const v = ctx.settings.vatsim || {};
      const callsign = (v.callsign || (s && s.callsign) || '').toUpperCase();
      const airports = s ? [s.origin.icao_code, s.destination.icao_code, s.alternate.icao_code].filter(Boolean) : [];
      const extra = (page.querySelector('[data-r=extra]')?.value || '').toUpperCase().split(/[\s,]+/).filter(Boolean);
      return { callsign, cid: v.cid, airports: [...new Set([...airports, ...extra])].join(',') };
    };

    page.innerHTML = `
      <div class="page-head"><h1>VATSIM Live</h1>
        <button class="btn secondary small" data-go="panel:vatsim-radar">VATSIM Radar</button>
        <button class="btn secondary small" data-go="panel:vatsim-fp">Flugplan-Formular</button>
        <button class="btn small" data-a="file-sb" title="Öffnet das myVATSIM-Formular, vorausgefüllt mit dem SimBrief-Flugplan">SimBrief-Flugplan auf VATSIM filen</button>
        <button class="btn secondary small" data-a="file-sb-ext" title="Dasselbe im Standardbrowser">… im Browser</button>
        <button class="btn small" data-a="refresh">Aktualisieren</button>
      </div>
      <div class="card" style="margin-bottom:16px">
        <div class="row">
          <label class="field grow">Weitere Flughäfen (ICAO)<input type="text" data-r="extra" placeholder="z. B. EDDS EDDK" style="text-transform:uppercase"></label>
          <span class="hint" data-r="who"></span>
        </div>
      </div>
      <div data-r="out"></div>`;

    page.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => ctx.navigate(b.dataset.go)));
    page.querySelector('[data-a=refresh]').addEventListener('click', () => refresh());
    // SimBrief liefert im OFP einen offiziellen Prefile-Link zu myVATSIM (prefile.vatsim.link).
    // Das Formular wird damit nur ausgefüllt; abgeschickt wird es dort mit „File Flight Plan“.
    const fileSimbrief = external => {
      const s = ofpSummary(ctx.ofp);
      if (!s) return ctx.toast('Kein OFP geladen. Zuerst unter „OFP“ den SimBrief-Flug laden.', true);
      if (!s.vatsimPrefile) return ctx.toast('Der OFP enthält keinen VATSIM-Prefile-Link. Flug in SimBrief neu erzeugen.', true);
      if (external) ctx.api.openExternal(s.vatsimPrefile);
      else ctx.openInPanel('vatsim-fp', s.vatsimPrefile);
      ctx.toast((external || (ctx.settings.panels || []).some(p => p.id === 'vatsim-fp' && p.openMode === 'external') ? 'Im Browser geöffnet. ' : '') + 'Formular ist ausgefüllt. Bitte prüfen und auf myVATSIM „File Flight Plan“ drücken.');
    };
    page.querySelector('[data-a=file-sb]').addEventListener('click', () => fileSimbrief(false));
    page.querySelector('[data-a=file-sb-ext]').addEventListener('click', () => fileSimbrief(true));
    page.querySelector('[data-r=extra]').addEventListener('keydown', e => e.key === 'Enter' && refresh());

    const render = () => {
      const p = params();
      page.querySelector('[data-r=who]').textContent =
        `Suche nach: ${p.cid ? 'CID ' + p.cid : ''}${p.cid && p.callsign ? ' / ' : ''}${p.callsign ? 'Callsign ' + p.callsign : ''}${!p.cid && !p.callsign ? 'nichts (CID oder Callsign in den Einstellungen eintragen)' : ''}`;
      const out = page.querySelector('[data-r=out]');
      if (error) {
        out.innerHTML = `<div class="card"><p class="error">${esc(error)}</p></div>`;
        return;
      }
      if (!data) {
        out.innerHTML = `<div class="card"><p class="hint">${loading ? 'Lade VATSIM-Daten …' : 'Noch keine Daten.'}</p></div>`;
        return;
      }
      const me = data.me;
      const pre = data.prefile;
      const fp = (me && me.flight_plan) || (pre && pre.flight_plan);
      const meCard = `<div class="card accent">
        <h2>Mein Flug ${me ? '<span class="badge VFR">ONLINE</span>' : pre ? '<span class="badge MVFR">PREFILED</span>' : '<span class="badge neutral">OFFLINE</span>'}</h2>
        ${me ? `<dl class="kv">
            <dt>Callsign</dt><dd>${esc(me.callsign)}</dd>
            <dt>Höhe / GS</dt><dd>${esc(me.altitude)} ft / ${esc(me.groundspeed)} kt</dd>
            <dt>Squawk</dt><dd>${esc(me.transponder || '–')}</dd>
            <dt>Position</dt><dd>${Number(me.latitude).toFixed(3)}, ${Number(me.longitude).toFixed(3)}</dd>
          </dl>` : '<p class="muted">Nicht mit VATSIM verbunden oder Callsign/CID stimmt nicht.</p>'}
        ${fp ? `<h3 style="margin-top:12px">Flugplan</h3><dl class="kv">
            <dt>Strecke</dt><dd>${esc(fp.departure)} &rarr; ${esc(fp.arrival)} (ALT ${esc(fp.alternate || '–')})</dd>
            <dt>Flugzeug</dt><dd>${esc(fp.aircraft_short || fp.aircraft || '')}</dd>
            <dt>Höhe</dt><dd>${esc(fp.altitude)}</dd>
            <dt>Route</dt><dd class="mono" style="white-space:normal">${esc(fp.route)}</dd>
            <dt>Remarks</dt><dd class="mono" style="white-space:normal;font-weight:400">${esc(fp.remarks || '')}</dd>
          </dl>` : ''}
      </div>`;

      const atcCards = Object.entries(data.atc || {}).map(([ap, a]) => `
        <div class="card accent">
          <h2>${esc(ap)}</h2>
          ${a.controllers.length ? `<table class="tbl">${a.controllers
            .sort((x, y) => x.facility - y.facility)
            .map(c => `<tr><td><b>${esc(c.callsign)}</b></td><td>${esc(FACILITY[c.facility] || '')}</td><td class="mono">${esc(c.frequency)}</td></tr>`).join('')}</table>`
            : '<p class="muted">Keine Lotsen an diesem Platz online (Center-Positionen werden nicht angezeigt).</p>'}
          ${a.atis.map(t => `<h3 style="margin-top:12px">${esc(t.callsign)} ${t.code ? `· Information ${esc(t.code)}` : ''} · ${esc(t.frequency)}</h3>
            <p class="pre">${esc((t.text || []).join(' '))}</p>`).join('')}
        </div>`).join('');

      out.innerHTML = `<div class="grid cols-2">${meCard}${atcCards}</div>
        <p class="hint">Stand: ${esc(data.updated ? data.updated.replace('T', ' ').slice(0, 19) + ' UTC' : '–')} · ${esc(data.connectedClients ?? '')} verbundene Clients · Quelle: VATSIM Data Feed</p>`;
    };

    const refresh = async () => {
      loading = true;
      render();
      try {
        data = await ctx.api.vatsimLookup(params());
        error = null;
      } catch (e) {
        error = errMsg(e);
      }
      loading = false;
      render();
    };

    ctx.on('settings', render);
    ctx.on('ofp', () => !page.classList.contains('inactive') && refresh());
    render();

    return {
      onShow() {
        refresh();
        clearInterval(timer);
        timer = setInterval(refresh, 30000);
      },
      onHide() {
        clearInterval(timer);
      }
    };
  }
};

// Übersicht: aktueller Flug, Wetter an Abflug/Ziel, Schnellzugriffe

import { esc, hhmm, durationHM, num, errMsg } from '../util.js';
import { icon } from '../icons.js';
import { ofpSummary, airportLine } from './ofp-util.js';
import { parseMetar } from './metar.js';
import { PANEL_ICONS } from './panel.js';

export default {
  id: 'dashboard',
  title: 'Übersicht',
  icon: 'home',
  group: 'EFB',
  mount(page, ctx) {
    let wx = null;
    let wxErr = null;
    let wxFor = '';

    const render = () => {
      const s = ofpSummary(ctx.ofp);
      const panels = (ctx.settings.panels || []).filter(p => p.enabled !== false);

      const flight = s
        ? `<div class="card accent">
            <h2>${esc(s.callsign)} &nbsp;${esc(s.origin.icao_code || '')} &rarr; ${esc(s.destination.icao_code || '')}</h2>
            <dl class="kv">
              <dt>Abflug</dt><dd>${esc(airportLine(s.origin))} ${s.origin.name ? `<span class="muted">${esc(s.origin.name)}</span>` : ''}</dd>
              <dt>Ziel</dt><dd>${esc(airportLine(s.destination))} ${s.destination.name ? `<span class="muted">${esc(s.destination.name)}</span>` : ''}</dd>
              <dt>Ausweich</dt><dd>${esc(airportLine(s.alternate))}</dd>
              <dt>OUT / IN (Plan)</dt><dd>${hhmm(s.sched.out)} / ${hhmm(s.sched.in)} UTC</dd>
              <dt>ETE</dt><dd>${durationHM(s.ete)}</dd>
              <dt>Block Fuel</dt><dd>${num(s.fuel.plan_ramp)} ${s.unit}</dd>
              <dt>ZFW / TOW</dt><dd>${num(s.weights.est_zfw)} / ${num(s.weights.est_tow)} ${s.unit}</dd>
            </dl>
          </div>`
        : `<div class="card accent"><h2>Kein Flug geladen</h2>
            <p class="muted">Lade deinen neuesten SimBrief-OFP, dann erscheinen hier Flugdaten und Wetter.</p>
            <button class="btn" data-a="load">OFP laden</button></div>`;

      const wxCards = !s
        ? ''
        : wxErr
          ? `<div class="card"><h2>Wetter</h2><p class="error">${esc(wxErr)}</p></div>`
          : !wx
            ? `<div class="card"><h2>Wetter</h2><p class="hint">Lade METAR …</p></div>`
            : [s.origin.icao_code, s.destination.icao_code, s.alternate.icao_code]
                .filter(Boolean)
                .map(id => {
                  const m = wx[id] && wx[id].metar[0];
                  const p = m ? parseMetar(m) : null;
                  return `<div class="card"><h3>${esc(id)} ${p && p.category ? `<span class="badge ${p.category}">${p.category}</span>` : ''}</h3>
                    <p class="pre">${esc(m || 'Kein METAR verfügbar')}</p>
                    ${p ? `<p class="muted">${esc(p.summary)}</p>` : ''}</div>`;
                })
                .join('');

      page.innerHTML = `
        <div class="page-head"><h1>Übersicht</h1>
          <button class="btn secondary small" data-a="reload-wx">Wetter aktualisieren</button>
          <button class="btn small" data-a="load">OFP neu laden</button>
        </div>
        <div class="grid cols-2 stretch">${flight}<div class="grid">${wxCards}</div></div>
        <h2 style="margin-top:24px">Schnellzugriff</h2>
        <div class="grid cols-4 stretch">
          ${[
            ['ofp', 'ofp', 'OFP'],
            ['weather', 'weather', 'METAR / TAF'],
            ['checklists', 'checklist', 'Checklisten'],
            ['calc', 'calc', 'Rechner'],
            ['timers', 'clock', 'Uhren & Blockzeiten'],
            ['vatsim', 'radar', 'VATSIM Live']
          ].map(([id, ic, t]) => quick(id, ic, t)).join('')}
          ${panels.map(p => quick('panel:' + p.id, p.icon || PANEL_ICONS[p.id], p.name)).join('')}
        </div>`;

      page.querySelectorAll('[data-a=load]').forEach(b => b.addEventListener('click', async () => {
        try {
          await ctx.loadOfp();
          ctx.toast('OFP geladen.');
        } catch (e) {
          ctx.toast(errMsg(e), true);
        }
      }));
      page.querySelector('[data-a=reload-wx]').addEventListener('click', () => loadWx(true));
      page.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => ctx.navigate(b.dataset.go)));
    };

    const quick = (id, ic, title) =>
      `<button class="card" data-go="${esc(id)}" style="cursor:pointer;display:flex;align-items:center;gap:12px;text-align:left;font-weight:600">
        <span style="width:28px;height:28px;color:var(--accent)">${icon(ic || 'link')}</span>${esc(title)}</button>`;

    const loadWx = async (force = false) => {
      const s = ofpSummary(ctx.ofp);
      if (!s) return;
      const ids = [s.origin.icao_code, s.destination.icao_code, s.alternate.icao_code].filter(Boolean).join(',');
      if (!force && ids === wxFor && wx) return;
      wxFor = ids;
      wx = null;
      wxErr = null;
      render();
      try {
        wx = (await ctx.api.weather(ids, { taf: false })).stations;
      } catch (e) {
        wxErr = errMsg(e);
      }
      render();
    };

    ctx.on('ofp', () => {
      render();
      loadWx(true);
    });
    ctx.on('settings', render);
    render();
    loadWx();

    return { onShow: () => loadWx() };
  }
};

// Übersicht: aktueller Flug, Wetter an Abflug/Ziel, Schnellzugriffe

import { esc, errMsg } from '../util.js';
import { icon } from '../icons.js';
import { ofpSummary } from './ofp-util.js';
import { heroHtml, timelineHtml, fuelBarHtml } from './flight-visual.js';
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
        ? heroHtml(s) + `<div class="grid cols-2" style="align-items:start">${timelineHtml(s)}${fuelBarHtml(s)}</div>`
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
                  const role = id === s.origin.icao_code ? 'Abflug' : id === s.destination.icao_code ? 'Ziel' : 'Ausweich';
                  return `<div class="card wx-mini"><div class="wx-mini-head"><span class="wx-mini-ic">${icon('weather')}</span>
                    <b>${esc(id)}</b><span class="muted">${role}</span>${p && p.category ? `<span class="badge ${p.category}">${p.category}</span>` : ''}</div>
                    <p class="pre metar-raw">${esc(m || 'Kein METAR verfügbar')}</p></div>`;
                })
                .join('');

      page.innerHTML = `
        <div class="page-head"><h1>Übersicht</h1>
          <button class="btn secondary small" data-a="reload-wx">Wetter aktualisieren</button>
          <button class="btn small" data-a="load">OFP neu laden</button>
        </div>
        ${flight}
        ${s ? `<h2 style="margin-top:20px">METAR</h2><div class="grid cols-3 stretch">${wxCards}</div>` : ''}
        <h2 style="margin-top:24px">Schnellzugriff</h2>
        <div class="grid cols-4 stretch">
          ${[
            ['ofp', 'ofp', 'OFP'],
            ['weather', 'weather', 'METAR / TAF'],
            ['checklists', 'checklist', 'Checklisten'],
            ['calc', 'calc', 'Rechner'],
            ['timers', 'clock', 'Uhren & Zeiten'],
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
      `<button class="card quick-tile" data-go="${esc(id)}"><span class="quick-ic">${icon(ic || 'link')}</span><span>${esc(title)}</span></button>`;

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

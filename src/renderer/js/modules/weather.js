// METAR / TAF mit wählbarer Quelle (aviationweather.gov, VATSIM, metar-taf.com)

import { esc, errMsg } from '../util.js';
import { ofpSummary } from './ofp-util.js';
import { parseMetar } from './metar.js';
import { icon } from '../icons.js';

const SOURCES = [
  ['awc', 'aviationweather.gov (NOAA)', 'Realwetter, METAR und TAF, kostenlos ohne Konto.'],
  ['vatsim', 'VATSIM', 'METAR, mit dem die VATSIM-Lotsen arbeiten (Realwetter). VATSIM liefert keine TAF; diese kommen dann von aviationweather.gov.'],
  ['metartaf', 'metar-taf.com', 'Braucht einen eigenen API-Schlüssel (Einstellungen) und Guthaben: jede Abfrage kostet einen Credit je Flughafen, TAF zusätzlich.']
];
const LS_TAF = 'efb.wx.showTaf';
const LS_ATIS = 'efb.wx.showAtis';
// ATIS weist auf A-CDM / EOBT-Meldung über das VATSIM-VDGS hin
const ACDM_RE = /\bA[- ]?CDM\b|\bVDGS\b|\bEOBT\b|VATS\.IM/i;

// ATIS-Buchstabe: aus dem Datenfeld, sonst aus dem Text ("INFORMATION K")
function atisLetter(a) {
  if (a.code) return String(a.code).toUpperCase();
  const m = (a.text || []).join(' ').toUpperCase().match(/\bINFORMATION\s+([A-Z])\b/);
  return m ? m[1] : '';
}
function atisKind(cs) {
  const m = String(cs || '').toUpperCase().match(/_(D|A)_ATIS$/);
  return m ? (m[1] === 'D' ? 'Departure' : 'Arrival') : '';
}
function hhmm(iso) {
  const d = iso ? new Date(iso) : null;
  return d && !isNaN(d) ? `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}Z` : '';
}

export default {
  id: 'weather',
  title: 'METAR / TAF',
  icon: 'weather',
  group: 'EFB',
  mount(page, ctx) {
    let showTaf = localStorage.getItem(LS_TAF) === '1';
    let showAtis = localStorage.getItem(LS_ATIS) !== '0';
    let last = null;

    page.innerHTML = `
      <div class="page-head">
        <h1>METAR / TAF</h1>
        <label class="switch" title="VATSIM-ATIS ein- oder ausblenden" style="margin-left:auto">
          <input type="checkbox" data-r="atis" ${showAtis ? 'checked' : ''}><span class="switch-track"></span><span>VATSIM-ATIS</span>
        </label>
        <label class="switch" title="TAF ein- oder ausblenden">
          <input type="checkbox" data-r="taf" ${showTaf ? 'checked' : ''}><span class="switch-track"></span><span>TAF anzeigen</span>
        </label>
      </div>
      <div class="card">
        <div class="row">
          <label class="field grow">ICAO-Codes (durch Leerzeichen oder Komma getrennt)
            <input type="text" data-r="ids" placeholder="z. B. EDDF EDDM LOWW" style="text-transform:uppercase">
          </label>
          <label class="field">Quelle
            <select class="input" data-r="source">${SOURCES.map(([id, name]) => `<option value="${id}">${esc(name)}</option>`).join('')}</select>
          </label>
          <button class="btn" data-a="get">Abrufen</button>
          <button class="btn secondary" data-a="ofp">Aus OFP</button>
        </div>
        <p class="hint" style="margin-bottom:0" data-r="source-hint"></p>
      </div>
      <div data-r="out" class="grid cols-2" style="margin-top:16px"></div>`;

    const input = page.querySelector('[data-r=ids]');
    const out = page.querySelector('[data-r=out]');
    const sel = page.querySelector('[data-r=source]');
    const hint = page.querySelector('[data-r=source-hint]');

    const syncSource = () => {
      const cur = (ctx.settings.weather && ctx.settings.weather.source) || 'vatsim';
      sel.value = SOURCES.some(s => s[0] === cur) ? cur : 'vatsim';
      const s = SOURCES.find(x => x[0] === sel.value);
      hint.textContent = `${s[2]} Das Simulatorwetter kann vom Realwetter abweichen, z. B. bei voreingestellten Wetterlagen.`;
    };

    const fromOfp = () => {
      const s = ofpSummary(ctx.ofp);
      if (!s) return '';
      return [s.origin.icao_code, s.destination.icao_code, s.alternate.icao_code].filter(Boolean).join(' ');
    };

    const atisHtml = id => {
      if (!last.atis) return '<h3 class="wx-atis-h">VATSIM-ATIS</h3><p class="muted">Lade …</p>';
      if (last.atis.error) return `<h3 class="wx-atis-h">VATSIM-ATIS</h3><p class="error">${esc(last.atis.error)}</p>`;
      const list = (last.atis.atc[id] && last.atis.atc[id].atis) || [];
      if (!list.length) return '<h3 class="wx-atis-h">VATSIM-ATIS</h3><p class="muted">Keine ATIS online.</p>';
      return list.map(a => {
        const l = atisLetter(a), kind = atisKind(a.callsign), t = hhmm(a.updated);
        const text = (a.text || []).join(' ').trim();
        return `<h3 class="wx-atis-h">VATSIM-ATIS${kind ? ` ${kind}` : ''} ${l ? `<span class="atis-letter">${esc(l)}</span>` : ''}
            <span class="hint mono" style="margin-left:auto">${esc(a.callsign)} · ${esc(a.frequency || '')}${t ? ` · ${t}` : ''}</span></h3>
          <p class="pre wx-atis">${text ? esc(text) : '<span class="muted">Kein ATIS-Text.</span>'}</p>
          ${ACDM_RE.test(text) ? `<div class="row wx-acdm"><button class="btn small" data-a="vdgs">${icon('dock')} A-CDM: EOBT im VDGS melden</button></div>` : ''}`;
      }).join('');
    };

    const loadAtis = async ids => {
      const req = last;
      try {
        const r = await ctx.api.vatsimLookup({ airports: Object.keys(req.res.stations).length ? Object.keys(req.res.stations) : ids });
        req.atis = { atc: (r && r.atc) || {} };
      } catch (e) {
        req.atis = { error: 'VATSIM-Daten nicht erreichbar: ' + errMsg(e) };
      }
      if (last === req) draw();
    };

    const draw = () => {
      if (!last) return;
      const { res } = last;
      const errs = res.errors && res.errors.length ? `<div class="card" style="grid-column:1/-1"><p class="error">${res.errors.map(esc).join('<br>')}</p></div>` : '';
      out.innerHTML = errs + Object.entries(res.stations).map(([id, d]) => {
        const p = d.metar[0] ? parseMetar(d.metar[0]) : null;
        return `<div class="card accent">
          <h2>${esc(id)} ${p && p.category ? `<span class="badge ${p.category}">${p.category}</span>` : ''}</h2>
          ${d.metar.length ? `<p class="pre wx-metar">${esc(d.metar[0])}</p>` : '<p class="muted">Kein METAR verfügbar.</p>'}
          ${d.metar.length > 1 ? `<details class="wx-older"><summary class="hint">Ältere METAR (${d.metar.length - 1})</summary>${d.metar.slice(1).map(m => `<p class="pre" style="opacity:.65">${esc(m)}</p>`).join('')}</details>` : ''}
          ${showTaf ? `<h3 style="margin-top:14px">TAF</h3><p class="pre">${esc(d.taf || 'Kein TAF verfügbar.')}</p>` : ''}
          ${showAtis ? atisHtml(id) : ''}
        </div>`;
      }).join('') + `<p class="hint" style="grid-column:1/-1">METAR: ${esc(res.sourceName)}${showTaf ? ` · TAF: ${esc(res.tafSourceName)}` : ''}${showAtis ? ' · ATIS: VATSIM-Livedaten (nur wenn ein ATIS-Lotse online ist)' : ''}</p>`;
    };

    const get = async () => {
      const ids = input.value.trim();
      if (!ids) return;
      out.innerHTML = '<p class="hint">Lade …</p>';
      try {
        const res = await ctx.api.weather(ids, { source: sel.value, taf: showTaf });
        last = { res, ids, taf: showTaf, source: sel.value, atis: null };
        draw();
        if (showAtis) loadAtis(ids);
      } catch (e) {
        last = null;
        out.innerHTML = `<div class="card" style="grid-column:1/-1"><p class="error">${esc(errMsg(e))}</p>
          ${sel.value === 'metartaf' ? '<button class="btn secondary small" data-a="go-settings">Zu den Einstellungen</button>' : ''}</div>`;
        out.querySelector('[data-a=go-settings]')?.addEventListener('click', () => ctx.navigate('settings'));
      }
    };

    page.querySelector('[data-a=get]').addEventListener('click', get);
    page.querySelector('[data-a=ofp]').addEventListener('click', () => {
      const ids = fromOfp();
      if (!ids) return ctx.toast('Kein OFP geladen.', true);
      input.value = ids;
      get();
    });
    input.addEventListener('keydown', e => e.key === 'Enter' && get());
    out.addEventListener('click', e => {
      if (!e.target.closest('[data-a=vdgs]')) return;
      const vdgs = (ctx.settings.panels || []).find(p => p.id === 'vdgs' && p.enabled !== false);
      if (vdgs) ctx.navigate('panel:vdgs');
      else ctx.api.openExternal('https://vats.im/vdgs');
    });
    sel.addEventListener('change', async () => {
      await ctx.saveSettings({ weather: { ...(ctx.settings.weather || {}), source: sel.value } });
      syncSource();
      if (input.value.trim()) get();
    });
    page.querySelector('[data-r=taf]').addEventListener('change', e => {
      showTaf = e.target.checked;
      localStorage.setItem(LS_TAF, showTaf ? '1' : '0');
      // TAF erst nachladen, wenn sie beim letzten Abruf nicht dabei waren
      if (showTaf && last && !last.taf) get();
      else draw();
    });
    page.querySelector('[data-r=atis]').addEventListener('change', e => {
      showAtis = e.target.checked;
      localStorage.setItem(LS_ATIS, showAtis ? '1' : '0');
      if (showAtis && last && !last.atis) loadAtis(last.ids);
      draw();
    });
    ctx.on('settings', syncSource);
    syncSource();

    return {
      onShow() {
        if (!input.value) {
          input.value = fromOfp();
          if (input.value) get();
        }
      }
    };
  }
};

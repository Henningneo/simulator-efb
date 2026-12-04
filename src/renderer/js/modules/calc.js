// Rechner: Performance (Start/Landung, A320-Familie) und Umrechnungen

import { esc, asArray as asArr } from '../util.js';
import { createFrame, resolveUrl } from '../frame.js';
import { icon } from '../icons.js';
import { ofpSummary } from './ofp-util.js';
import { parseMetar } from './metar.js';
import { aircraftById, AIRCRAFT } from './perf-data.js';
import { calcTakeoff, calcLanding, RWY_CONDITIONS, AUTOBRAKE } from './perf-calc.js';
import { tlrHtml, tlrRunway, sbCompareHtml } from './tlr.js';

const f = (v, d = 0) => (isFinite(v) ? Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const rad = d => (d * Math.PI) / 180;

const CALCS = [
  {
    title: 'Masse & Kraftstoff',
    fields: [
      ['kg', 'Kilogramm', ''],
      ['density', 'Dichte Jet A-1 (kg/l)', '0.80']
    ],
    calc: v => {
      const kg = v.kg, rho = v.density || 0.8;
      return [
        ['Pfund (lb)', f(kg * 2.20462)],
        ['Liter', f(kg / rho)],
        ['US-Gallonen', f(kg / rho / 3.78541, 1)]
      ];
    }
  },
  {
    title: 'Pfund / Gallonen',
    allOptional: true,
    fields: [
      ['lb', 'Pfund (lb)', ''],
      ['gal', 'US-Gallonen', '']
    ],
    calc: v => [
      ['lb → kg', f(v.lb / 2.20462)],
      ['gal → Liter', f(v.gal * 3.78541, 1)],
      ['gal → kg (0,80)', f(v.gal * 3.78541 * 0.8)]
    ]
  },
  {
    title: 'Luftdruck',
    allOptional: true,
    fields: [
      ['hpa', 'hPa', ''],
      ['inhg', 'inHg', '']
    ],
    calc: v => [
      ['hPa → inHg', f(v.hpa / 33.8639, 2)],
      ['inHg → hPa', f(v.inhg * 33.8639)]
    ]
  },
  {
    title: 'Temperatur, Höhe, Distanz, Geschwindigkeit',
    allOptional: true,
    fields: [
      ['c', '°C', ''],
      ['ft', 'Fuß', ''],
      ['nm', 'Nautische Meilen', ''],
      ['kt', 'Knoten', '']
    ],
    calc: v => [
      ['°C → °F', f(v.c * 9 / 5 + 32, 1)],
      ['ft → m', f(v.ft * 0.3048)],
      ['NM → km', f(v.nm * 1.852, 1)],
      ['kt → km/h', f(v.kt * 1.852)],
      ['kt → m/s', f(v.kt * 0.514444, 1)]
    ]
  },
  {
    title: 'Wind-Komponenten',
    fields: [
      ['rwy', 'Pistenkurs (°) oder RWY-Nr.', ''],
      ['wdir', 'Windrichtung (°)', ''],
      ['wspd', 'Wind (kt)', ''],
      ['gust', 'Böen (kt, optional)', '']
    ],
    calc: v => {
      let hdg = v.rwy;
      if (hdg > 0 && hdg <= 36) hdg = hdg * 10;
      const comp = spd => {
        const a = rad(v.wdir - hdg);
        return { head: spd * Math.cos(a), cross: spd * Math.sin(a) };
      };
      const c = comp(v.wspd);
      const g = v.gust ? comp(v.gust) : null;
      const side = c.cross > 0.5 ? 'von rechts' : c.cross < -0.5 ? 'von links' : '';
      return [
        [c.head >= 0 ? 'Gegenwind' : 'Rückenwind', `${f(Math.abs(c.head))} kt`],
        ['Seitenwind', `${f(Math.abs(c.cross))} kt ${side}`],
        ...(g ? [['Seitenwind in Böen', `${f(Math.abs(g.cross))} kt`], [g.head >= 0 ? 'Gegenwind in Böen' : 'Rückenwind in Böen', `${f(Math.abs(g.head))} kt`]] : [])
      ];
    }
  },
  {
    title: 'Sinkflugplanung (TOD)',
    fields: [
      ['alt', 'Aktuelle Höhe (ft)', ''],
      ['target', 'Zielhöhe (ft)', ''],
      ['gs', 'Groundspeed (kt)', ''],
      ['angle', 'Bahnwinkel (°)', '3']
    ],
    calc: v => {
      const dh = v.alt - v.target;
      const ang = v.angle || 3;
      const dist = dh / (6076.12 * Math.tan(rad(ang)));
      const vs = v.gs * 101.27 * Math.tan(rad(ang));
      return [
        ['Höhendifferenz', `${f(dh)} ft`],
        ['Benötigte Distanz', `${f(dist, 1)} NM`],
        ['Faustformel (3:1)', `${f((dh / 1000) * 3, 1)} NM`],
        ['Sinkrate', `${f(vs)} ft/min`],
        ['Dauer', `${f(dh / vs, 1)} min`]
      ];
    }
  },
  {
    title: 'Druck- und Dichtehöhe',
    fields: [
      ['elev', 'Platzhöhe (ft)', ''],
      ['qnh', 'QNH (hPa)', '1013'],
      ['oat', 'OAT (°C)', '15']
    ],
    calc: v => {
      const pa = v.elev + (1013.25 - v.qnh) * 27;
      const isa = 15 - 1.98 * (pa / 1000);
      const da = pa + 118.8 * (v.oat - isa);
      return [
        ['Druckhöhe', `${f(pa)} ft`],
        ['ISA-Temperatur', `${f(isa, 1)} °C`],
        ['ISA-Abweichung', `${v.oat - isa >= 0 ? '+' : ''}${f(v.oat - isa, 1)} °C`],
        ['Dichtehöhe', `${f(da)} ft`]
      ];
    }
  },
  {
    title: 'Kältekorrektur Minima (Faustformel)',
    fields: [
      ['height', 'Höhe über Platz (ft)', ''],
      ['oat', 'Platztemperatur (°C)', '']
    ],
    calc: v => {
      // Faustformel: 4 % Korrektur je 10 °C unter ISA (Platz in Meereshöhe angenommen)
      const dev = 15 - v.oat;
      const corr = dev > 0 ? v.height * 0.04 * (dev / 10) : 0;
      return [
        ['Korrektur', `+${f(corr)} ft`],
        ['Korrigierte Höhe', `${f(v.height + corr)} ft`]
      ];
    },
    note: 'Nur Faustformel. Maßgeblich sind die Tabellen des Flugzeugherstellers bzw. ICAO Doc 8168.'
  },
  {
    title: 'TAS und Mach (Näherung)',
    fields: [
      ['ias', 'IAS (kt)', ''],
      ['alt', 'Höhe (ft)', ''],
      ['oat', 'OAT (°C, optional)', '']
    ],
    calc: v => {
      const tas = v.ias * (1 + 0.02 * (v.alt / 1000));
      const t = isFinite(v.oat) && v.oat !== 0 ? v.oat : 15 - 1.98 * (v.alt / 1000);
      const a = 38.967854 * Math.sqrt(t + 273.15);
      return [
        ['TAS (Faustformel 2 %/1000 ft)', `${f(tas)} kt`],
        ['Schallgeschwindigkeit', `${f(a)} kt`],
        ['Mach (aus TAS)', f(tas / a, 2)]
      ];
    },
    note: 'Faustformel, in großen Höhen ungenau. Für Planung SimBrief bzw. FMS verwenden.'
  },
  {
    title: 'Kraftstoff-Reichweite',
    fields: [
      ['fuel', 'Kraftstoff an Bord', ''],
      ['burn', 'Verbrauch pro Stunde', ''],
      ['gs', 'Groundspeed (kt, optional)', '']
    ],
    calc: v => {
      const h = v.fuel / v.burn;
      const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
      return [
        ['Endurance', isFinite(h) ? `${hh} h ${String(mm).padStart(2, '0')} min` : '–'],
        ['Reichweite', v.gs ? `${f(h * v.gs)} NM` : '–']
      ];
    }
  }
];

// ---------- Performance ----------

const LS_PERF = 'efb.perf.inputs';
const num0 = (v, d = 0) => (isFinite(v) ? Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');

const DEFAULTS = {
  to: { tow: '', rwy: '', rwyHdg: '', tora: '', toda: '', asda: '', elev: 0, slope: 0, oat: 15, qnh: 1013, wdir: '', wspd: 0, conf: 'auto', thrust: 'flex', rwyCond: 'dry', packs: true, antiIce: 'off' },
  ldg: { lw: '', rwy: '', rwyHdg: '', lda: '', elev: 0, slope: 0, oat: 15, qnh: 1013, wdir: '', wspd: 0, vapp: '', conf: 'FULL', autobrake: 'MED', rwyCond: 'dry', reverse: true, autoland: false }
};

function loadInputs() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_PERF)) || {};
    return { to: { ...DEFAULTS.to, ...(s.to || {}) }, ldg: { ...DEFAULTS.ldg, ...(s.ldg || {}) } };
  } catch (_) {
    return { to: { ...DEFAULTS.to }, ldg: { ...DEFAULTS.ldg } };
  }
}

const hdgFromRwy = r => {
  const m = String(r || '').match(/^(\d{1,2})/);
  return m ? (Number(m[1]) * 10) % 360 || 360 : '';
};

function sel(key, options, value) {
  return `<select class="input" data-k="${key}">${options.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
}

// ---------- Grafiken ----------

function rwySvgTakeoff(r, x) {
  const { tora, toda, asda } = r.limits;
  const d = x.dist;
  const maxLen = Math.max(toda, asda, d.tod, d.asd) * 1.04;
  const W = 1000, pl = 10, sx = v => pl + (v / maxLen) * (W - 2 * pl);
  const bar = (y, from, to, cls, label) => `<rect x="${sx(from)}" y="${y}" width="${Math.max(0, sx(to) - sx(from))}" height="18" rx="4" class="${cls}"/><text x="${sx(from) + 8}" y="${y + 13}" class="lbl in">${label}</text>`;
  return `<svg class="perf-svg" viewBox="0 0 ${W} 196">
    <rect x="${sx(0)}" y="70" width="${sx(tora) - sx(0)}" height="40" class="rwy"/>
    <line x1="${sx(0) + 6}" x2="${sx(tora) - 6}" y1="90" y2="90" class="cl"/>
    ${toda > tora ? `<rect x="${sx(tora)}" y="70" width="${sx(toda) - sx(tora)}" height="40" class="cwy"/>` : ''}
    ${asda > tora ? `<rect x="${sx(tora)}" y="100" width="${sx(asda) - sx(tora)}" height="10" class="swy"/>` : ''}
    <text x="${sx(0) + 6}" y="62" class="lbl">TORA ${num0(tora)} m${toda > tora ? ` · TODA ${num0(toda)} m` : ''}${asda > tora ? ` · ASDA ${num0(asda)} m` : ''}</text>
    <line x1="${sx(d.v1Dist)}" x2="${sx(d.v1Dist)}" y1="66" y2="118" class="mk"/><text x="${sx(d.v1Dist) - 4}" y="62" class="lbl b" text-anchor="end">V1</text>
    <line x1="${sx(d.vrDist)}" x2="${sx(d.vrDist)}" y1="66" y2="118" class="mk"/><text x="${sx(d.vrDist) + 4}" y="62" class="lbl b">VR</text>
    ${bar(128, 0, d.tod, d.tod <= toda ? 'ok' : 'bad', `Startstrecke (TOD) ${num0(d.tod)} m`)}
    ${bar(151, 0, d.asd, d.asd <= asda ? 'ok2' : 'bad', `Startabbruch (ASD) ${num0(d.asd)} m`)}
    ${bar(174, 0, d.tor, d.tor <= tora ? 'ok3' : 'bad', `Startlauf (TOR) ${num0(d.tor)} m`)}
  </svg>`;
}

function rwySvgLanding(l) {
  const maxLen = Math.max(l.lda, l.fold, l.dispatch || 0) * 1.04;
  const W = 1000, pl = 10, sx = v => pl + (v / maxLen) * (W - 2 * pl);
  const a = l.airDist, t = a + l.transition, s = l.old;
  return `<svg class="perf-svg" viewBox="0 0 ${W} 190">
    <rect x="${sx(0)}" y="70" width="${sx(l.lda) - sx(0)}" height="40" class="rwy"/>
    <line x1="${sx(0) + 6}" x2="${sx(l.lda) - 6}" y1="90" y2="90" class="cl"/>
    <text x="${sx(0) + 6}" y="64" class="lbl">LDA ${num0(l.lda)} m</text>
    <path d="M${sx(0)},30 Q${sx(a * 0.7)},34 ${sx(a)},70" class="path"/>
    <rect x="${sx(0)}" y="128" width="${sx(a) - sx(0)}" height="16" class="air"/>
    <rect x="${sx(a)}" y="128" width="${sx(t) - sx(a)}" height="16" class="trans"/>
    <rect x="${sx(t)}" y="128" width="${sx(s) - sx(t)}" height="16" class="${l.ok ? 'ok' : 'bad'}"/>
    <rect x="${sx(s)}" y="128" width="${sx(l.fold) - sx(s)}" height="16" class="marg"/>
    <line x1="${sx(l.fold)}" x2="${sx(l.fold)}" y1="64" y2="150" class="mk dash"/>
    <text x="${sx(l.fold)}" y="166" class="lbl b" text-anchor="middle">+15 %: ${num0(l.fold)} m</text>
    <line x1="${sx(s)}" x2="${sx(s)}" y1="70" y2="110" class="stop"/>
    <text x="${sx(a / 2)}" y="160" class="lbl" text-anchor="middle">Luft ${num0(a)} m</text>
    <text x="${sx((t + s) / 2)}" y="182" class="lbl" text-anchor="middle">Ausrollen ${num0(s - t)} m</text>
  </svg>`;
}

function abBars(list, lda) {
  const max = Math.max(lda, ...list.map(x => x.fold)) * 1.05;
  return `<div class="perf-bars">${list.map(x => `
    <div class="perf-bar-row">
      <span class="perf-bar-label">${esc(x.label)}</span>
      <div class="perf-bar-track"><div class="perf-bar ${x.fold <= lda ? 'ok' : 'bad'}" style="width:${(x.fold / max * 100).toFixed(1)}%"></div>
        <div class="perf-bar-lda" style="left:${(lda / max * 100).toFixed(1)}%"></div></div>
      <span class="perf-bar-val">${num0(x.fold)} m</span>
    </div>`).join('')}
    <div class="hint">Strecke inkl. 15 % Zuschlag; senkrechte Linie = LDA.</div>
  </div>`;
}

export default {
  id: 'calc',
  title: 'Rechner',
  icon: 'calc',
  group: 'EFB',
  mount(page, ctx) {
    let mode = localStorage.getItem('efb.calc.mode4') || 'fenix';
    let fenixPage = localStorage.getItem('efb.calc.fenixPage') || 'depperf';
    let perfTab = localStorage.getItem('efb.calc.perfTab') || 'to';
    const inputs = loadInputs();
    const saveInputs = () => localStorage.setItem(LS_PERF, JSON.stringify(inputs));

    const acType = () => aircraftById(ctx.settings.aircraft && ctx.settings.aircraft.type);

    const render = () => {
      page.innerHTML = `
        <div class="page-head">
          <h1>Rechner</h1>
          <div class="seg">
            <button class="seg-btn ${mode === 'fenix' ? 'active' : ''}" data-mode="fenix">Fenix-Performance</button>
            <button class="seg-btn ${mode === 'perf' ? 'active' : ''}" data-mode="perf">Performance-Rechner</button>
            <button class="seg-btn ${mode === 'sb' ? 'active' : ''}" data-mode="sb">SimBrief-TLR (OFP)</button>
            <button class="seg-btn ${mode === 'conv' ? 'active' : ''}" data-mode="conv">Umrechnung</button>
          </div>
        </div>
        <div data-r="body"></div>`;
      page.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
        mode = b.dataset.mode;
        localStorage.setItem('efb.calc.mode4', mode);
        render();
      }));
      const body = page.querySelector('[data-r=body]');
      if (mode === 'conv') renderConv(body);
      else if (mode === 'fenix') renderFenix(body);
      else if (mode === 'sb') renderSb(body);
      else renderPerf(body);
    };

    // ----- Fenix-EFB-Performance (Departure/Arrival) eingebettet -----
    // Adresse: eigene Einstellung, sonst die des Panels „Fenix EFB“
    const fenixBase = () => {
      const own = ctx.settings.perf && ctx.settings.perf.fenixUrl;
      const panel = (ctx.settings.panels || []).find(p => p.id === 'fenix');
      const raw = own || (panel && panel.url) || 'http://localhost:8083';
      try { return new URL(raw).origin; } catch (_) { return 'http://localhost:8083'; }
    };
    const renderFenix = body => {
      const base = fenixBase();
      const url = `${base}/#/efb/${fenixPage}`;
      body.innerHTML = `
        <div class="row perf-tools" style="margin-bottom:10px;align-items:center">
          <div class="seg">
            <button class="seg-btn ${fenixPage === 'depperf' ? 'active' : ''}" data-fp="depperf">Departure</button>
            <button class="seg-btn ${fenixPage === 'arrperf' ? 'active' : ''}" data-fp="arrperf">Arrival</button>
          </div>
          <label class="hint" style="display:flex;align-items:center;gap:8px">Fenix-EFB-Adresse
            <input class="input" data-r="fx-url" value="${esc(base)}" style="width:230px" placeholder="http://192.168.x.x:8083"></label>
          <button class="btn secondary small" data-a="fx-save">Übernehmen</button>
          <span class="grow"></span>
          <button class="btn secondary small" data-a="fx-reload">Neu laden</button>
          <button class="btn secondary small" data-a="fx-ext">Im Browser</button>
        </div>
        <div class="fx-frame">
          <div class="panel-msg" data-r="fx-msg" hidden></div></div>`;
      const wv = createFrame(url);
      const msg = body.querySelector('[data-r=fx-msg]');
      body.querySelector('.fx-frame').prepend(wv);
      wv.addEventListener('did-fail-load', e => {
        if (!e.isMainFrame || e.errorCode === -3) return;
        msg.hidden = false;
        msg.innerHTML = `<h2>Fenix-EFB nicht erreichbar</h2><p class="mono">${esc(url)}<br>${esc(e.errorDescription || '')}</p>
          <p>Das Fenix-EFB läuft nur, solange der Fenix A320 im Simulator geladen ist. Läuft der Sim auf einem anderen PC, oben dessen IP-Adresse mit Port 8083 eintragen.</p>
          <button class="btn" data-a="fx-retry">Erneut versuchen</button>`;
        msg.querySelector('[data-a=fx-retry]').addEventListener('click', () => { msg.hidden = true; wv.reload(); });
      });
      wv.addEventListener('did-start-loading', () => (msg.hidden = true));
      body.querySelectorAll('[data-fp]').forEach(b => b.addEventListener('click', () => {
        fenixPage = b.dataset.fp;
        localStorage.setItem('efb.calc.fenixPage', fenixPage);
        body.querySelectorAll('[data-fp]').forEach(x => x.classList.toggle('active', x === b));
        const next = `${fenixBase()}/#/efb/${fenixPage}`;
        try { wv.loadURL(next); } catch (_) { wv.src = next; }
      }));
      body.querySelector('[data-a=fx-save]').addEventListener('click', async () => {
        let v = body.querySelector('[data-r=fx-url]').value.trim();
        if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v;
        try { if (v) v = new URL(v).origin; } catch (_) { return ctx.toast('Ungültige Adresse.', true); }
        await ctx.saveSettings({ perf: { ...(ctx.settings.perf || {}), fenixUrl: v } });
        renderFenix(body);
      });
      body.querySelector('[data-a=fx-reload]').addEventListener('click', () => { try { wv.reload(); } catch (_) { /* noch nicht bereit */ } });
      body.querySelector('[data-a=fx-ext]').addEventListener('click', () => ctx.api.openExternal(resolveUrl(`${fenixBase()}/#/efb/${fenixPage}`)));
    };

    // ----- SimBrief-Performance (TLR aus dem OFP) -----
    const renderSb = body => {
      const s = ofpSummary(ctx.ofp);
      const html = tlrHtml(s);
      body.innerHTML = `
        <div class="row perf-tools" style="margin-bottom:14px;align-items:center">
          <span class="hint">${s ? `OFP ${esc(s.callsign || '')} ${esc(s.origin.icao_code || '')}–${esc(s.destination.icao_code || '')}` : 'Kein OFP geladen'}</span>
          <span class="grow"></span>
          <button class="btn secondary small" data-a="sb-open">SimBrief öffnen</button>
          <button class="btn small" data-a="sb-load">OFP neu laden</button>
        </div>
        ${html || `<div class="card empty">
          <h2>Keine Startbahnanalyse im OFP</h2>
          <p>SimBrief rechnet Takeoff- und Landing-Performance (TLR), wenn beim Planen <b>Runway Analysis</b> eingeschaltet ist
          (SimBrief Dispatch › New Flight › Option „Runway Analysis“). Danach den Flug erzeugen und hier „OFP neu laden“.</p>
          <p class="hint">Für eine Rechnung mit geänderten Werten: in SimBrief Dispatch das Menü „Performance & Tools“ nutzen (Button „SimBrief öffnen“), oder hier unter „Performance“ selbst rechnen.</p>
        </div>`}
        ${html ? '<p class="hint perf-disclaimer">Werte aus der SimBrief-Startbahnanalyse zum Zeitpunkt der OFP-Erstellung. Bei geändertem Wetter oder Gewicht in SimBrief neu rechnen. Nur für die Flugsimulation.</p>' : ''}`;
      body.querySelector('[data-a=sb-open]').addEventListener('click', () => ctx.navigate('panel:simbrief'));
      body.querySelector('[data-a=sb-load]').addEventListener('click', async () => {
        try {
          await ctx.loadOfp();
          ctx.toast('OFP geladen.');
        } catch (e) {
          ctx.toast(String(e.message || e), true);
        }
      });
    };

    // ----- Umrechnung (bisherige Rechner) -----
    const renderConv = body => {
      body.innerHTML = `<div class="grid cols-3">
        ${CALCS.map((c, i) => `
          <div class="card accent" data-calc="${i}">
            <h2>${esc(c.title)}</h2>
            <div class="grid" style="gap:8px">
              ${c.fields.map(([k, label, def]) => `<label class="field">${esc(label)}<input type="number" step="any" data-k="${k}" value="${esc(def)}"></label>`).join('')}
            </div>
            <dl class="kv" data-r="out" style="margin-top:12px"></dl>
            ${c.note ? `<p class="hint">${esc(c.note)}</p>` : ''}
          </div>`).join('')}
      </div>`;
      body.querySelectorAll('[data-calc]').forEach(card => {
        const c = CALCS[Number(card.dataset.calc)];
        const out = card.querySelector('[data-r=out]');
        const update = () => {
          const v = {};
          card.querySelectorAll('input[data-k]').forEach(i => (v[i.dataset.k] = i.value === '' ? NaN : Number(i.value.replace(',', '.'))));
          if (c.allOptional) {
            out.innerHTML = c.calc(v).map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('');
            return;
          }
          const required = c.fields.filter(([, label]) => !/optional/.test(label)).map(([k]) => k);
          if (required.some(k => !isFinite(v[k]))) {
            out.innerHTML = '<dt class="muted">Werte eingeben</dt><dd></dd>';
            return;
          }
          for (const k of Object.keys(v)) if (!isFinite(v[k])) v[k] = 0;
          out.innerHTML = c.calc(v).map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('');
        };
        card.addEventListener('input', update);
        update();
      });
    };

    // ----- Performance -----
    // Eingabemaske nach dem Aufbau von SimBrief „Takeoff/Landing Performance“; gerechnet wird erst mit „Calculate“
    const renderPerf = body => {
      const isTo = perfTab === 'to';
      const v = isTo ? inputs.to : inputs.ldg;
      const s0 = ofpSummary(ctx.ofp);
      if (!v.acType) v.acType = acType().id;
      const ac = aircraftById(v.acType);
      v.lenUnit = v.lenUnit || 'ft';
      v.wtUnit = v.wtUnit || 'kg';
      v.presUnit = v.presUnit || 'inhg';
      v.windRef = v.windRef || 'true';
      // Bahnen aus der SimBrief-Startbahnanalyse des OFP, falls der Flughafen passt
      const tlrPart = s0 && s0.tlr && (isTo ? s0.tlr.takeoff : s0.tlr.landing);
      const tlrRwys = tlrPart && tlrPart.conditions && String(tlrPart.conditions.airport_icao || '').toUpperCase() === String(v.apt || '').toUpperCase()
        ? asArr(tlrPart.runway) : [];
      const tlrUnit = tlrRwys.length && Math.max(...tlrRwys.map(r => Number(r.length_tora || r.length) || 0)) > 5200 ? 'ft' : 'm';
      const lenKey = isTo ? 'tora' : 'lda';
      // Bahn gewählt: Länge, Kurs, Höhe und Neigung aus der Startbahnanalyse
      const applyRwy = () => {
        const r = tlrRwys.find(x => String(x.identifier).toUpperCase() === String(v.rwy).toUpperCase());
        if (!r) return;
        const toUnit = x => (x == null || x === '' ? '' : Math.round(tlrUnit === v.lenUnit ? Number(x) : tlrUnit === 'ft' ? Number(x) * 0.3048 : Number(x) / 0.3048));
        v[lenKey] = toUnit(isTo ? (r.length_tora || r.length) : (r.length_lda || r.length));
        if (isTo) { v.toda = r.length_toda ? toUnit(r.length_toda) : ''; v.asda = r.length_asda ? toUnit(r.length_asda) : ''; }
        if (r.magnetic_course !== undefined) v.rwyHdg = Number(r.magnetic_course);
        if (r.true_course !== undefined) v.rwyHdgTrue = Number(r.true_course);
        if (r.elevation !== undefined) v.elev = Number(r.elevation);
        if (r.gradient !== undefined) v.slope = Number(r.gradient);
      };

      if (v.pendingRwy) { delete v.pendingRwy; applyRwy(); saveInputs(); }
      const sel2 = (k, opts, val) => sel(k, opts, val);
      const field = (label, inner, cls = '') => `<label class="sbf ${cls}"><span>${label}</span>${inner}</label>`;
      const inp = (k, ph = '', type = 'text', extra = '') => `<input class="input" data-k="${k}" type="${type}" ${type === 'number' ? 'step="any"' : ''} value="${esc(v[k] ?? '')}" placeholder="${esc(ph)}" ${extra}>`;

      body.innerHTML = `
        <div class="row perf-tools" style="margin-bottom:12px;align-items:center">
          <div class="seg">
            <button class="seg-btn ${isTo ? 'active' : ''}" data-tab="to">Takeoff</button>
            <button class="seg-btn ${!isTo ? 'active' : ''}" data-tab="ldg">Landing</button>
          </div>
          <span class="grow"></span>
          <button class="btn secondary small" data-a="from-ofp">Aus OFP übernehmen</button>
        </div>
        <div class="card sbmask">
          <div class="sbmask-head"><b>${isTo ? 'Takeoff Performance' : 'Landing Performance'}</b><span class="muted"> · ${isTo ? 'Startgeschwindigkeiten und Schub berechnen' : 'Landegeschwindigkeit und Landestrecke berechnen'}</span></div>
          <div class="sbrow c2">
            ${field('Aircraft Type', sel2('acType', AIRCRAFT.map(a => [a.id, a.name]), v.acType))}
            ${field('Max. Gewichte', `<div class="sbinfo">MTOW ${num0(ac.mtow)} kg · MLW ${num0(ac.mlw)} kg</div>`)}
          </div>
          <div class="sbrow c6">
            ${field('Airport', inp('apt', 'ZZZZ', 'text', 'maxlength="4" style="text-transform:uppercase"'))}
            ${field('Runway', inp('rwy', 'N/A', 'text', 'list="sb-rwys" style="text-transform:uppercase"') + `<datalist id="sb-rwys">${tlrRwys.map(r => `<option value="${esc(r.identifier)}">`).join('')}</datalist>`)}
            ${field(isTo ? 'TORA Length' : 'LDA Length', inp(lenKey, 'N/A', 'number'))}
            ${field('Lengths', sel2('lenUnit', [['ft', 'Feet'], ['m', 'Meters']], v.lenUnit))}
            ${field('Weights', sel2('wtUnit', [['kg', 'Kilograms'], ['lb', 'Pounds']], v.wtUnit))}
            ${field('Elevation (ft)', inp('elev', '0', 'number'))}
          </div>
          <div class="sbsep"></div>
          <div class="sbrow c5">
            ${field(isTo ? 'Takeoff Weight' : 'Landing Weight', inp(isTo ? 'tow' : 'lw', 'Required', 'number'), 'req')}
            ${field('Flap Setting', isTo ? sel2('conf', [['auto', 'Optimum'], ['1+F', 'CONF 1+F'], ['2', 'CONF 2'], ['3', 'CONF 3']], v.conf) : sel2('conf', [['FULL', 'CONF FULL'], ['3', 'CONF 3']], v.conf))}
            ${isTo ? field('Thrust Setting', sel2('thrust', [['flex', 'FLEX'], ['toga', 'TOGA']], v.thrust)) : field('Autobrake', sel2('autobrake', AUTOBRAKE.map(x => [x.id, x.id === 'MAX' ? 'MAX MAN' : x.name]), v.autobrake))}
            ${isTo ? field('Bleed Setting', sel2('bleed', [['auto', 'Auto'], ['on', 'Packs ON'], ['off', 'Packs OFF']], v.bleed || 'auto')) : field('Reverser', sel2('reverse', [['true', 'MAX REV'], ['false', 'Keine']], v.reverse))}
            ${field('Anti-ice Setting', sel2('antiIce', [['auto', 'Auto'], ['off', 'Off'], ['eng', 'Engine'], ['engwing', 'Engine + Wing']], v.antiIce || 'auto'))}
          </div>
          <div class="sbrow c5">
            ${field(`Wind ${sel2('windRef', [['true', 'True'], ['mag', 'Mag']], v.windRef).replace('class="input"', 'class="input mini"')}`, inp('wind', '000/00', 'text'))}
            ${field('Temperature (°C)', inp('oat', '15', 'number'))}
            ${field(`Pressure ${sel2('presUnit', [['inhg', 'inHg'], ['hpa', 'hPa']], v.presUnit).replace('class="input"', 'class="input mini"')}`, inp('pres', v.presUnit === 'hpa' ? '1013' : '29.92', 'number'))}
            ${field('Surface Condition', sel2('rwyCond', RWY_CONDITIONS.map(r => [r.id, r.name]), v.rwyCond))}
            <button class="btn secondary sb-wx" data-a="from-wx">${icon('settings')} Populate Weather</button>
          </div>
          <div class="sbsep"></div>
          <div class="sbrow c3">
            ${isTo ? field('Flex/Assumed Temperature', sel2('flexEnabled', [['true', 'Enabled'], ['false', 'Disabled']], v.flexEnabled ?? 'true')) : field('Autoland', sel2('autoland', [['false', 'Nein'], ['true', 'Ja']], v.autoland))}
            ${isTo ? '<div></div>' : field('VAPP (kt, leer = automatisch)', inp('vapp', 'Auto', 'number'))}
            <button class="btn sb-calc" data-a="calc">Calculate ${icon('plane')}</button>
          </div>
        </div>
        <div data-r="result" class="perf-result"></div>
        <p class="hint perf-disclaimer">SimBrief bietet für diese Rechnung keine Schnittstelle an. Die Maske folgt dem Aufbau von SimBrief, gerechnet wird mit dem eigenen Näherungsmodell von SimEFB (CS-25-Definitionen für V-Speeds und Startstrecken, TALPA/EASA für die Landestrecke). Liegt im OFP eine SimBrief-Startbahnanalyse für dieselbe Piste vor, stehen deren Werte zum Vergleich über dem Ergebnis. Nur für die Flugsimulation.</p>`;

      body.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
        perfTab = b.dataset.tab;
        localStorage.setItem('efb.calc.perfTab', perfTab);
        renderPerf(body);
      }));

      const read = () => {
        body.querySelectorAll('.sbmask [data-k]').forEach(el => {
          let val = el.value;
          if (el.tagName === 'SELECT' && (val === 'true' || val === 'false') && el.dataset.k !== 'flexEnabled') val = val === 'true';
          if (el.dataset.k === 'rwy' || el.dataset.k === 'apt') val = val.toUpperCase().trim();
          v[el.dataset.k] = val;
        });
        saveInputs();
      };
      const out = body.querySelector('[data-r=result]');
      const markStale = () => { if (out.firstElementChild) out.classList.add('stale'); };

      body.querySelector('.sbmask').addEventListener('change', e => {
        const k = e.target.dataset.k;
        const prevLen = v.lenUnit, prevWt = v.wtUnit, prevPres = v.presUnit;
        read();
        // Einheitenwechsel rechnet vorhandene Werte um
        if (k === 'lenUnit' && prevLen !== v.lenUnit) for (const key of [lenKey, 'toda', 'asda']) if (v[key] !== '' && v[key] != null) v[key] = Math.round(v.lenUnit === 'm' ? v[key] * 0.3048 : v[key] / 0.3048);
        if (k === 'wtUnit' && prevWt !== v.wtUnit) { const key = isTo ? 'tow' : 'lw'; if (v[key] !== '') v[key] = Math.round(v.wtUnit === 'lb' ? v[key] / 0.453592 : v[key] * 0.453592); }
        if (k === 'presUnit' && prevPres !== v.presUnit && v.pres !== '') v.pres = v.presUnit === 'hpa' ? Math.round(v.pres * 33.8639) : (v.pres / 33.8639).toFixed(2);
        if (k === 'acType') { saveInputs(); return renderPerf(body); }
        if (k === 'rwy') { v.rwyHdg = ''; applyRwy(); }
        if (k === 'apt' || ['lenUnit', 'wtUnit', 'presUnit', 'rwy'].includes(k)) { saveInputs(); renderPerf(body); return; }
        markStale();
      });
      body.querySelector('.sbmask').addEventListener('input', markStale);

      body.querySelector('[data-a=calc]').addEventListener('click', () => {
        read();
        const num = x => (x === '' || x == null ? NaN : Number(String(x).replace(',', '.')));
        const m = x => (isFinite(num(x)) ? (v.lenUnit === 'ft' ? num(x) * 0.3048 : num(x)) : NaN);
        const kg = x => (isFinite(num(x)) ? (v.wtUnit === 'lb' ? num(x) * 0.453592 : num(x)) : NaN);
        const wm = String(v.wind || '').match(/^\s*(\d{1,3})\s*\/\s*(\d{1,3})/);
        const hdg = isFinite(num(v.rwyHdg)) ? num(v.rwyHdg) : hdgFromRwy(v.rwy);
        // Wind „True“: auf den rechtweisenden Pistenkurs beziehen, wenn bekannt
        const rwyHdg = v.windRef === 'true' && isFinite(num(v.rwyHdgTrue)) ? num(v.rwyHdgTrue) : hdg;
        const pres = num(v.pres);
        const qnh = !isFinite(pres) ? 1013.25 : v.presUnit === 'inhg' ? pres * 33.8639 : pres;
        const missing = [];
        if (!v.rwy && !isFinite(num(v.rwyHdg))) missing.push('Runway');
        if (!isFinite(m(v[lenKey]))) missing.push(isTo ? 'TORA' : 'LDA');
        if (!isFinite(kg(isTo ? v.tow : v.lw))) missing.push(isTo ? 'Takeoff Weight' : 'Landing Weight');
        out.classList.remove('stale');
        if (missing.length) { out.innerHTML = `<div class="card empty">Bitte ausfüllen: ${missing.join(', ')}.</div>`; return; }
        const antiIce = v.antiIce === 'auto' ? ((isFinite(num(v.oat)) ? num(v.oat) : 15) <= 10 && /RA|SN|DZ|FG|BR/.test(v.wxText || '') ? 'eng' : 'off') : v.antiIce;
        const common = {
          aircraft: ac.id, rwyCond: v.rwyCond, elev: num(v.elev) || 0, qnh, oat: isFinite(num(v.oat)) ? num(v.oat) : 15,
          rwyHdg: Number(rwyHdg) || 0, wdir: wm ? Number(wm[1]) : 0, wspd: wm ? Number(wm[2]) : 0, slope: num(v.slope) || 0
        };
        try {
          out.innerHTML = isTo
            ? toResultHtml({ ...common, tow: kg(v.tow), tora: m(v.tora), toda: m(v.toda) || 0, asda: m(v.asda) || 0, conf: v.conf,
              thrust: v.flexEnabled === 'false' ? 'toga' : v.thrust, packs: v.bleed !== 'off', antiIce })
            : ldgResultHtml({ ...common, lw: kg(v.lw), lda: m(v.lda), conf: v.conf, autobrake: v.autobrake, reverse: v.reverse !== false, autoland: v.autoland === true, vapp: num(v.vapp) || 0 });
          out.innerHTML = sbCompareHtml(ofpSummary(ctx.ofp), isTo, v.rwy) + out.innerHTML;
        } catch (e) {
          out.innerHTML = `<div class="card"><p class="error">Berechnung fehlgeschlagen: ${esc(e.message)}</p></div>`;
        }
      });

      body.querySelector('[data-a=from-ofp]').addEventListener('click', () => {
        const s = ofpSummary(ctx.ofp);
        if (!s) return ctx.toast('Kein OFP geladen.', true);
        const apt = isTo ? s.origin : s.destination;
        const w = Number(isTo ? s.weights.est_tow : s.weights.est_ldw);
        const wKg = s.unit === 'lb' ? w * 0.453592 : w;
        if (w) v[isTo ? 'tow' : 'lw'] = Math.round(v.wtUnit === 'lb' ? wKg / 0.453592 : wKg);
        v.apt = apt.icao_code || v.apt;
        const part = s.tlr && (isTo ? s.tlr.takeoff : s.tlr.landing);
        v.rwy = (part && part.conditions && part.conditions.airport_icao === apt.icao_code && part.conditions.planned_runway) || apt.plan_rwy || v.rwy;
        if (apt.elevation !== undefined) v.elev = Number(apt.elevation);
        v.rwyHdg = '';
        v.rwyHdgTrue = '';
        v.pendingRwy = true;
        saveInputs();
        renderPerf(body);
        ctx.toast((part && part.conditions && part.conditions.airport_icao === apt.icao_code) ? 'Übernommen: Gewicht, Flughafen, Piste und Pistendaten.' : 'Übernommen: Gewicht, Flughafen und Piste. Pistenlänge bitte eintragen.');
      });

      body.querySelector('[data-a=from-wx]').addEventListener('click', async () => {
        read();
        const icao = String(v.apt || '').toUpperCase();
        if (!/^[A-Z0-9]{4}$/.test(icao)) return ctx.toast('Erst den Flughafen (ICAO) eintragen.', true);
        try {
          const res = await ctx.api.weather(icao, { taf: false });
          const mt = res.stations[icao] && res.stations[icao].metar[0];
          if (!mt) return ctx.toast(`Kein METAR für ${icao}.`, true);
          const p = parseMetar(mt);
          if (p.temp != null) v.oat = p.temp;
          if (p.qnh) v.pres = v.presUnit === 'hpa' ? Math.round(p.qnh) : (p.qnh / 33.8639).toFixed(2);
          if (p.wind) v.wind = `${String(p.wind.dir ?? 0).padStart(3, '0')}/${String(p.wind.speed).padStart(2, '0')}`;
          // METAR-Wind ist rechtweisend
          v.windRef = 'true';
          v.wxText = mt;
          if (/\b(RA|SHRA|DZ|TSRA)\b/.test(mt) && v.rwyCond === 'dry') v.rwyCond = 'wet';
          saveInputs();
          renderPerf(body);
          ctx.toast(`Wetter übernommen: ${mt}`);
        } catch (e) {
          ctx.toast(e.message, true);
        }
      });
    };

    const toResultHtml = inp => {
      const r = calcTakeoff(inp);
      const w = r.warnings.map(x => `<p class="error" style="margin:4px 0">${esc(x)}</p>`).join('');
      if (!r.possible) {
        return `<div class="card perf-out bad">
          <h2>Start nicht möglich</h2>${w}
          <p>Auch mit TOGA passt die Startstrecke nicht (TOD ${num0(r.toga.dist.tod)} m, ASD ${num0(r.toga.dist.asd)} m, TOR ${num0(r.toga.dist.tor)} m). Gewicht reduzieren oder längere Piste wählen.</p>
          ${rwySvgTakeoff(r, r.toga)}
        </div>`;
      }
      const x = r.flex || r.toga;
      const flexText = inp.thrust === 'flex' ? (r.flex ? `FLEX ${r.flex.temp} °C` : 'kein FLEX möglich – TOGA') : 'TOGA';
      return `<div class="card perf-out">
        ${w}
        <div class="perf-speeds">
          <div><span>V1</span><b>${x.speeds.v1}</b></div>
          <div><span>VR</span><b>${x.speeds.vr}</b></div>
          <div><span>V2</span><b>${x.speeds.v2}</b></div>
          <div><span>CONF</span><b>${esc(r.flex ? r.flex.conf : r.conf)}</b></div>
          <div class="wide"><span>Schub</span><b>${flexText}</b></div>
        </div>
        ${rwySvgTakeoff(r, x)}
        <dl class="kv">
          <dt>Gegen-/Rückenwind</dt><dd>${num0(r.wind.head, 0)} kt ${r.wind.head < 0 ? '(Rückenwind)' : ''} · Seitenwind ${num0(Math.abs(r.wind.cross))} kt</dd>
          <dt>Druckhöhe / Temperatur</dt><dd>${num0(r.atm.pa)} ft · ISA ${Math.round(r.atm.isaDev) > 0 ? '+' : Math.round(r.atm.isaDev) === 0 ? '±' : ''}${Math.round(r.atm.isaDev) || 0} °C</dd>
          <dt>Reserve Startstrecke</dt><dd>${num0(r.limits.toda - x.dist.tod)} m (TODA) · ${num0(r.limits.asda - x.dist.asd)} m (ASDA)</dd>
          ${r.flex ? `<dt>Schubreduktion</dt><dd>${num0(r.flex.reduction * 100)} % gegenüber TOGA</dd>` : ''}
          <dt>VS1g (${esc(r.flex ? r.flex.conf : r.conf)})</dt><dd>${num0(x.speeds.vs)} kt</dd>
        </dl>
      </div>`;
    };

    const ldgResultHtml = inp => {
      const l = calcLanding(inp);
      const w = l.warnings.map(x => `<p class="error" style="margin:4px 0">${esc(x)}</p>`).join('');
      const variants = AUTOBRAKE.map(a => ({ label: a.id === 'MAX' ? 'MAX/manuell' : a.id, fold: calcLanding({ ...inp, autobrake: a.id }).fold }));
      return `<div class="card perf-out ${l.ok ? '' : 'bad'}">
        ${w}
        <div class="perf-speeds">
          <div><span>VLS</span><b>${l.vls}</b></div>
          <div><span>VAPP</span><b>${l.vapp}</b></div>
          <div><span>Landestrecke</span><b class="m">${num0(l.old)} m</b></div>
          <div class="wide ${l.ok ? 'ok' : 'bad'}"><span>Mit 15 % Zuschlag</span><b class="m">${num0(l.fold)} m · Reserve ${l.margin >= 0 ? '+' : ''}${num0(l.margin)} m</b></div>
        </div>
        ${rwySvgLanding(l)}
        <h3 style="margin-top:6px">Vergleich Autobrake</h3>
        ${abBars(variants, l.lda)}
        <dl class="kv" style="margin-top:10px">
          <dt>Gegen-/Rückenwind</dt><dd>${num0(l.wind.head)} kt · Seitenwind ${num0(Math.abs(l.wind.cross))} kt · VAPP-Zuschlag ${num0(l.appCorr)} kt</dd>
          <dt>Planung (Dispatch)</dt><dd>${l.dispatch ? `${num0(l.dispatch)} m erforderlich (${l.cond.wet ? 'nass: ' : ''}zertifizierte Strecke ${num0(l.aldDry)} m / 0,6${l.cond.wet ? ' × 1,15' : ''})` : 'für kontaminierte Bahn nicht berechnet'}</dd>
          ${l.frictionLimited ? `<dt>Hinweis</dt><dd>Bahn begrenzt die Verzögerung – Autobrake-Sollwert wird nicht erreicht.</dd>` : ''}
        </dl>
      </div>`;
    };

    ctx.on('settings', () => mode === 'perf' && render());
    ctx.on('ofp', () => mode === 'sb' && render());
    render();
  }
};

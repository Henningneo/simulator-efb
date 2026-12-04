// Rechner: Performance (Start/Landung, A320-Familie) und Umrechnungen

import { esc } from '../util.js';
import { ofpSummary } from './ofp-util.js';
import { parseMetar } from './metar.js';
import { aircraftById } from './perf-data.js';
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

const TO_FIELDS = [
  ['tow', 'TOW (kg)', 'number'],
  ['rwy', 'Piste (z. B. 26R)', 'text'],
  ['rwyHdg', 'Pistenkurs (°)', 'number'],
  ['tora', 'TORA (m)', 'number'],
  ['toda', 'TODA (m, leer = TORA)', 'number'],
  ['asda', 'ASDA (m, leer = TORA)', 'number'],
  ['elev', 'Platzhöhe (ft)', 'number'],
  ['slope', 'Neigung (%; + bergauf)', 'number'],
  ['oat', 'OAT (°C)', 'number'],
  ['qnh', 'QNH (hPa)', 'number'],
  ['wdir', 'Windrichtung (°)', 'number'],
  ['wspd', 'Wind (kt)', 'number']
];
const LDG_FIELDS = [
  ['lw', 'Landegewicht (kg)', 'number'],
  ['rwy', 'Piste (z. B. 27L)', 'text'],
  ['rwyHdg', 'Pistenkurs (°)', 'number'],
  ['lda', 'LDA (m)', 'number'],
  ['elev', 'Platzhöhe (ft)', 'number'],
  ['slope', 'Neigung (%; + bergauf)', 'number'],
  ['oat', 'OAT (°C)', 'number'],
  ['qnh', 'QNH (hPa)', 'number'],
  ['wdir', 'Windrichtung (°)', 'number'],
  ['wspd', 'Wind (kt)', 'number'],
  ['vapp', 'VAPP (kt, leer = automatisch)', 'number']
];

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
            <button class="seg-btn ${mode === 'perf' ? 'active' : ''}" data-mode="perf">Eigene Rechnung</button>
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
        <div class="fx-frame"><webview partition="persist:efb-panels" src="${esc(url)}"></webview>
          <div class="panel-msg" data-r="fx-msg" hidden></div></div>`;
      const wv = body.querySelector('webview');
      const msg = body.querySelector('[data-r=fx-msg]');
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
      body.querySelector('[data-a=fx-ext]').addEventListener('click', () => ctx.api.openExternal(`${fenixBase()}/#/efb/${fenixPage}`));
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
    const renderPerf = body => {
      const ac = acType();
      const isTo = perfTab === 'to';
      const v = isTo ? inputs.to : inputs.ldg;
      const fields = isTo ? TO_FIELDS : LDG_FIELDS;
      body.innerHTML = `
        <div class="row perf-tools" style="margin-bottom:14px;align-items:center">
          <div class="seg">
            <button class="seg-btn ${isTo ? 'active' : ''}" data-tab="to">Takeoff</button>
            <button class="seg-btn ${!isTo ? 'active' : ''}" data-tab="ldg">Landing</button>
          </div>
          <span class="badge neutral" title="In den Einstellungen änderbar">${esc(ac.name)}</span>
          <span class="hint">MTOW ${num0(ac.mtow)} kg · MLW ${num0(ac.mlw)} kg</span>
          <span class="grow"></span>
          <button class="btn secondary small" data-a="from-ofp">Aus OFP</button>
          <button class="btn secondary small" data-a="from-wx">Wetter aus METAR</button>
          <button class="btn secondary small" data-a="sb-calc" title="SimBrief Dispatch › Performance &amp; Tools">In SimBrief rechnen</button>
        </div>
        <div class="perf-layout">
          <div class="card accent perf-inputs">
            <div class="perf-grid">
              ${fields.map(([k, label, type]) => `<label class="field">${esc(label)}<input type="${type}" ${type === 'number' ? 'step="any"' : ''} data-k="${k}" value="${esc(v[k])}" ${k === 'rwy' ? 'style="text-transform:uppercase"' : ''}></label>`).join('')}
              <label class="field">Bahnzustand${sel('rwyCond', RWY_CONDITIONS.map(r => [r.id, r.name]), v.rwyCond)}</label>
              ${isTo ? `
                <label class="field">Klappen${sel('conf', [['auto', 'Optimal (automatisch)'], ['1+F', 'CONF 1+F'], ['2', 'CONF 2'], ['3', 'CONF 3']], v.conf)}</label>
                <label class="field">Schub${sel('thrust', [['flex', 'FLEX (reduziert)'], ['toga', 'TOGA']], v.thrust)}</label>
                <label class="field">Packs${sel('packs', [['true', 'ON'], ['false', 'OFF']], v.packs)}</label>
                <label class="field">Anti-Ice${sel('antiIce', [['off', 'OFF'], ['eng', 'ENG'], ['engwing', 'ENG + WING']], v.antiIce)}</label>`
              : `
                <label class="field">Klappen${sel('conf', [['FULL', 'CONF FULL'], ['3', 'CONF 3']], v.conf)}</label>
                <label class="field">Autobrake${sel('autobrake', AUTOBRAKE.map(a => [a.id, a.name]), v.autobrake)}</label>
                <label class="field">Umkehrschub${sel('reverse', [['true', 'Ja (MAX REV)'], ['false', 'Nein']], v.reverse)}</label>
                <label class="field">Autoland${sel('autoland', [['false', 'Nein'], ['true', 'Ja']], v.autoland)}</label>`}
            </div>
          </div>
          <div data-r="result" class="perf-result"></div>
        </div>
        <p class="hint perf-disclaimer">SimBrief bietet für seine Performance-Berechnung keine Schnittstelle an; die Werte hier rechnet SimEFB selbst. Liegt im OFP eine SimBrief-Startbahnanalyse für dieselbe Piste vor, stehen deren Werte oben zum Vergleich. Näherung für die Flugsimulation: eigenes physikalisches Modell nach den Definitionen von CS-25 (V-Speeds, TOD/ASD) und TALPA/EASA (Landestrecke). Die echten Airbus-Leistungsdaten sind nicht öffentlich; Werte können deutlich von Flugzeug-EFBs (z. B. Fenix, FlyByWire) abweichen. Nicht enthalten: Steigflug-/Hindernisgrenzen, Bremsenergie, MEL. Nicht für den realen Flugbetrieb.</p>`;

      body.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
        perfTab = b.dataset.tab;
        localStorage.setItem('efb.calc.perfTab', perfTab);
        renderPerf(body);
      }));

      const read = () => {
        body.querySelectorAll('[data-k]').forEach(el => {
          let val = el.value;
          if (el.tagName === 'SELECT' && (val === 'true' || val === 'false')) val = val === 'true';
          if (el.dataset.k === 'rwy') val = val.toUpperCase();
          v[el.dataset.k] = val;
        });
        // Pistenkurs aus der Pistenbezeichnung, wenn leer
        if (v.rwy && (v.rwyHdg === '' || v.rwyHdg == null)) {
          v.rwyHdg = hdgFromRwy(v.rwy);
          const h = body.querySelector('[data-k=rwyHdg]');
          if (h) h.value = v.rwyHdg;
        }
        saveInputs();
      };

      const compute = () => {
        read();
        const n = k => (v[k] === '' || v[k] == null ? NaN : Number(String(v[k]).replace(',', '.')));
        const out = body.querySelector('[data-r=result]');
        const need = isTo ? ['tow', 'tora', 'rwyHdg'] : ['lw', 'lda', 'rwyHdg'];
        const missing = need.filter(k => !isFinite(n(k)));
        if (missing.length) {
          out.innerHTML = `<div class="card empty">Bitte ${isTo ? 'TOW, TORA' : 'Landegewicht, LDA'} und Piste bzw. Pistenkurs eingeben.</div>`;
          return;
        }
        const common = {
          aircraft: ac.id, rwyCond: v.rwyCond, elev: n('elev') || 0, qnh: n('qnh') || 1013.25, oat: isFinite(n('oat')) ? n('oat') : 15,
          rwyHdg: n('rwyHdg'), wdir: n('wdir') || 0, wspd: n('wspd') || 0, slope: n('slope') || 0
        };
        try {
          out.innerHTML = isTo ? toResultHtml({ ...common, tow: n('tow'), tora: n('tora'), toda: n('toda') || 0, asda: n('asda') || 0, conf: v.conf, thrust: v.thrust, packs: v.packs !== false, antiIce: v.antiIce })
            : ldgResultHtml({ ...common, lw: n('lw'), lda: n('lda'), conf: v.conf, autobrake: v.autobrake, reverse: v.reverse !== false, autoland: v.autoland === true, vapp: n('vapp') || 0 });
          out.innerHTML = sbCompareHtml(ofpSummary(ctx.ofp), isTo, v.rwy) + out.innerHTML;
        } catch (e) {
          out.innerHTML = `<div class="card"><p class="error">Berechnung fehlgeschlagen: ${esc(e.message)}</p></div>`;
        }
      };

      body.querySelector('.perf-inputs').addEventListener('change', compute);
      body.querySelector('.perf-inputs').addEventListener('input', e => e.target.tagName === 'INPUT' && e.target.dataset.k !== 'rwy' && compute());

      body.querySelector('[data-a=from-ofp]').addEventListener('click', () => {
        const s = ofpSummary(ctx.ofp);
        if (!s) return ctx.toast('Kein OFP geladen.', true);
        const apt = isTo ? s.origin : s.destination;
        if (isTo) v.tow = Math.round(Number(s.weights.est_tow) * (s.unit === 'lb' ? 0.453592 : 1)) || v.tow;
        else v.lw = Math.round(Number(s.weights.est_ldw) * (s.unit === 'lb' ? 0.453592 : 1)) || v.lw;
        if (apt.plan_rwy) {
          v.rwy = apt.plan_rwy;
          v.rwyHdg = hdgFromRwy(apt.plan_rwy);
        }
        if (apt.elevation !== undefined) v.elev = Number(apt.elevation);
        // Piste der SimBrief-Startbahnanalyse hat Vorrang (dieselbe Bahn wie im OFP geplant)
        const part = s.tlr && (isTo ? s.tlr.takeoff : s.tlr.landing);
        if (part && part.conditions && part.conditions.planned_runway && part.conditions.airport_icao === apt.icao_code) v.rwy = String(part.conditions.planned_runway);
        const tr = tlrRunway(s, isTo, v.rwy);
        let msg = `Übernommen: Gewicht, Piste und Platzhöhe ${apt.icao_code || ''}.`;
        if (tr) {
          const m = x => (x === null ? '' : Math.round(tr.unit === 'ft' ? x * 0.3048 : x));
          if (isTo) {
            v.tora = m(tr.num(tr.r.length_tora) ?? tr.num(tr.r.length));
            v.toda = m(tr.num(tr.r.length_toda));
            v.asda = m(tr.num(tr.r.length_asda));
          } else v.lda = m(tr.num(tr.r.length_lda) ?? tr.num(tr.r.length));
          if (tr.num(tr.r.magnetic_course) !== null) v.rwyHdg = tr.num(tr.r.magnetic_course);
          if (tr.num(tr.r.elevation) !== null) v.elev = tr.num(tr.r.elevation);
          if (tr.num(tr.r.gradient) !== null) v.slope = tr.num(tr.r.gradient);
          const c = tr.cond;
          if (tr.num(c.temperature) !== null) v.oat = tr.num(c.temperature);
          if (tr.num(c.altimeter) !== null) v.qnh = tr.num(c.altimeter) < 40 ? Math.round(tr.num(c.altimeter) * 33.8639) : tr.num(c.altimeter);
          if (tr.num(c.wind_speed) !== null) { v.wdir = tr.num(c.wind_direction) ?? ''; v.wspd = tr.num(c.wind_speed); }
          msg += ' Pistendaten und Wetter aus der SimBrief-Startbahnanalyse.';
        } else msg += ' Pistenlänge bitte aus der Karte eintragen (im OFP ist keine Startbahnanalyse).';
        saveInputs();
        renderPerf(body);
        ctx.toast(msg);
      });

      body.querySelector('[data-a=sb-calc]').addEventListener('click', () => ctx.navigate('panel:simbrief'));

      body.querySelector('[data-a=from-wx]').addEventListener('click', async () => {
        const s = ofpSummary(ctx.ofp);
        const icao = s ? (isTo ? s.origin.icao_code : s.destination.icao_code) : '';
        if (!icao) return ctx.toast('Kein OFP geladen, daher kein Flughafen bekannt.', true);
        try {
          const res = await ctx.api.weather(icao, { taf: false });
          const m = res.stations[icao] && res.stations[icao].metar[0];
          if (!m) return ctx.toast(`Kein METAR für ${icao}.`, true);
          const p = parseMetar(m);
          if (p.temp != null) v.oat = p.temp;
          if (p.qnh) v.qnh = p.qnh;
          if (p.wind) {
            v.wdir = p.wind.dir ?? '';
            v.wspd = p.wind.speed;
          }
          saveInputs();
          renderPerf(body);
          ctx.toast(`Wetter übernommen: ${m}`);
        } catch (e) {
          ctx.toast(e.message, true);
        }
      });

      compute();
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

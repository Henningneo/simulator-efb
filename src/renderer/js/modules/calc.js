// Rechner: Umrechnungen und Flugplanungs-Hilfen

import { esc } from '../util.js';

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

export default {
  id: 'calc',
  title: 'Rechner',
  icon: 'calc',
  group: 'EFB',
  mount(page) {
    page.innerHTML = `
      <div class="page-head"><h1>Rechner</h1></div>
      <p class="hint">Für Startleistung (V-Speeds, Flex-Temperatur) und Landestrecke bitte die Performance-Rechner des Flugzeugs nutzen, z. B. im Fenix EFB. Hier gibt es bewusst keine erfundenen Leistungsdaten.</p>
      <div class="grid cols-3">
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

    page.querySelectorAll('[data-calc]').forEach(card => {
      const c = CALCS[Number(card.dataset.calc)];
      const out = card.querySelector('[data-r=out]');
      const update = () => {
        const v = {};
        card.querySelectorAll('input[data-k]').forEach(i => (v[i.dataset.k] = i.value === '' ? NaN : Number(i.value.replace(',', '.'))));
        // optionale Felder als 0 behandeln, Pflichtfelder müssen gesetzt sein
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
  }
};

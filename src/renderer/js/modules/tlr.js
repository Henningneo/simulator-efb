// SimBrief-Startbahnanalyse (TLR) aus dem OFP grafisch darstellen

import { esc, num, asArray } from '../util.js';

const n = v => (v === undefined || v === null || v === '' || isNaN(Number(v)) ? null : Number(v));
const qnh = v => (n(v) === null ? '–' : n(v) < 40 ? `${Number(v).toFixed(2)} inHg` : `${num(v)} hPa`);
const show = (v, unit = '') => (n(v) === null ? (v ? esc(v) : '–') : num(v) + (unit ? ' ' + unit : ''));

// SimBrief gibt keine Längeneinheit mit aus. Pistenlängen liegen in Metern bei etwa
// 1000–5000, in Fuß bei 3000–16000; die längste Piste entscheidet.
function lengthUnit(rwys) {
  const max = Math.max(0, ...rwys.map(r => n(r.length_tora) || n(r.length) || 0));
  return max > 5200 ? 'ft' : 'm';
}

function barSvg(total, marks, unit) {
  if (!total) return '';
  const W = 1000, H = 92, L = 10, R = 990;
  const x = v => L + Math.min(1.08, Math.max(0, v / total)) * (R - L) / 1.08;
  const end = x(total);
  return `<svg class="tlr-bar" viewBox="0 0 ${W} ${H}">
    <rect x="${L}" y="34" width="${end - L}" height="24" rx="4" class="rw"/>
    <line x1="${L + 8}" x2="${end - 8}" y1="46" y2="46" class="cl"/>
    ${marks.filter(m => n(m.v)).map((m, i) => {
      const xv = x(n(m.v));
      const up = i % 2 === 0;
      return `<line x1="${xv}" x2="${xv}" y1="${up ? 26 : 34}" y2="${up ? 58 : 66}" class="mk ${m.cls}"/>
        <text x="${xv}" y="${up ? 20 : 82}" text-anchor="${xv > 900 ? 'end' : xv < 100 ? 'start' : 'middle'}" class="t ${m.cls}">${esc(m.label)} ${num(m.v)}</text>`;
    }).join('')}
    <text x="${L}" y="20" text-anchor="start" class="t">Bahn ${num(total)} ${unit}</text>
  </svg>`;
}

export function tlrHtml(s) {
  const t = s && s.tlr;
  if (!t || (!t.takeoff && !t.landing)) return '';
  const u = s.unit;
  const out = [];

  if (t.takeoff) {
    const c = t.takeoff.conditions || {};
    const rwys = asArray(t.takeoff.runway);
    const lu = lengthUnit(rwys);
    const plan = rwys.find(r => r.identifier === c.planned_runway) || rwys[0];
    if (plan) {
      out.push(`<div class="card tlr-card">
        <div class="tlr-head"><h2>Takeoff ${esc(c.airport_icao || '')} RWY ${esc(plan.identifier)}</h2>
          <span class="badge neutral">${show(c.planned_weight, u)}</span></div>
        <div class="tlr-vs">
          ${[['V1', plan.speeds_v1], ['VR', plan.speeds_vr], ['V2', plan.speeds_v2]].map(([l, v]) => `<div class="tlr-v"><span>${l}</span><b>${show(v)}</b><i>kt</i></div>`).join('')}
          <div class="tlr-v"><span>FLEX</span><b>${n(plan.flex_temperature) ? show(plan.flex_temperature) : '–'}</b><i>°C</i></div>
        </div>
        <div class="ofp-chips">
          <div class="ofp-chip"><div><span>Klappen</span><b>${esc(plan.flap_setting || '–')}</b></div></div>
          <div class="ofp-chip"><div><span>Schub</span><b>${esc(plan.thrust_setting || '–')}</b></div></div>
          <div class="ofp-chip"><div><span>Packs / Bleed</span><b>${esc(plan.bleed_setting || '–')}</b></div></div>
          <div class="ofp-chip"><div><span>Anti-Ice</span><b>${esc(plan.anti_ice_setting || '–')}</b></div></div>
          <div class="ofp-chip"><div><span>Max. Gewicht</span><b>${show(plan.max_weight, u)}</b></div></div>
          <div class="ofp-chip"><div><span>Begrenzung</span><b>${esc(plan.limit_code || '–')}</b></div></div>
        </div>
        ${barSvg(n(plan.length_tora) || n(plan.length), [
          { label: 'Entscheidung', v: plan.distance_decide, cls: 'v1' },
          { label: 'Startabbruch', v: plan.distance_reject, cls: 'asd' },
          { label: 'Startstrecke', v: plan.distance_continue, cls: 'tod' }
        ], lu)}
        <p class="hint" style="margin:4px 0 0">Bedingungen: Wind ${show(c.wind_direction)}°/${show(c.wind_speed)} kt · ${show(c.temperature)} °C · QNH ${qnh(c.altimeter)} · Bahn ${esc(c.surface_condition || '–')} · Gegenwind ${show(plan.headwind_component)} kt, Seitenwind ${show(plan.crosswind_component)} kt · Reserve ${show(plan.distance_margin, lu)}</p>
      </div>`);
      if (rwys.length > 1) {
        out.push(`<div class="card"><h3>Alle Bahnen ${esc(c.airport_icao || '')}</h3><div class="tbl-wrap"><table class="tbl ofp-tbl">
          <thead><tr><th>RWY</th><th class="num">TORA ${lu}</th><th>CONF</th><th>Schub</th><th class="num">FLEX</th><th class="num">V1/VR/V2</th><th class="num">Max. Gewicht</th><th>Limit</th><th class="num">HW/XW kt</th></tr></thead>
          <tbody>${rwys.map(r => `<tr class="${r === plan ? 'special' : ''}">
            <td><b>${esc(r.identifier)}</b></td><td class="num">${show(r.length_tora || r.length)}</td><td>${esc(r.flap_setting || '')}</td><td>${esc(r.thrust_setting || '')}</td>
            <td class="num">${show(r.flex_temperature)}</td><td class="num">${show(r.speeds_v1)}/${show(r.speeds_vr)}/${show(r.speeds_v2)}</td>
            <td class="num">${show(r.max_weight)}</td><td>${esc(r.limit_code || '')}</td><td class="num">${show(r.headwind_component)}/${show(r.crosswind_component)}</td></tr>`).join('')}</tbody>
        </table></div></div>`);
      }
    }
  }

  if (t.landing) {
    const c = t.landing.conditions || {};
    const rwys = asArray(t.landing.runway);
    const lu = lengthUnit(rwys);
    const plan = rwys.find(r => r.identifier === c.planned_runway) || rwys[0];
    const wet = /wet/i.test(c.surface_condition || '');
    const d = (wet ? t.landing.distance_wet : t.landing.distance_dry) || t.landing.distance_dry || {};
    if (plan) {
      out.push(`<div class="card tlr-card">
        <div class="tlr-head"><h2>Landing ${esc(c.airport_icao || '')} RWY ${esc(plan.identifier)}</h2>
          <span class="badge neutral">${show(c.planned_weight || d.weight, u)}</span></div>
        <div class="tlr-vs">
          <div class="tlr-v"><span>VREF</span><b>${show(d.speeds_vref)}</b><i>kt</i></div>
          <div class="tlr-v"><span>CONF</span><b>${esc(d.flap_setting || c.flap_setting || '–')}</b><i></i></div>
          <div class="tlr-v"><span>Bremse</span><b class="small">${esc(d.brake_setting || '–')}</b><i></i></div>
          <div class="tlr-v"><span>Reverser</span><b class="small">${esc(d.reverser_credit || '–')}</b><i></i></div>
        </div>
        ${barSvg(n(plan.length_lda) || n(plan.length), [
          { label: 'Tatsächlich', v: d.actual_distance, cls: 'v1' },
          { label: 'Faktorisiert', v: d.factored_distance, cls: 'tod' }
        ], lu)}
        <p class="hint" style="margin:4px 0 0">Werte für ${wet ? 'nasse' : 'trockene'} Bahn · Wind ${show(c.wind_direction)}°/${show(c.wind_speed)} kt · ${show(c.temperature)} °C · Max. Landegewicht trocken ${show(plan.max_weight_dry, u)}, nass ${show(plan.max_weight_wet, u)}</p>
      </div>`);
    }
  }
  return out.join('');
}

// Bahn aus der Startbahnanalyse passend zur eingegebenen Piste (sonst geplante Piste)
export function tlrRunway(s, isTo, rwy) {
  const part = s && s.tlr && (isTo ? s.tlr.takeoff : s.tlr.landing);
  if (!part) return null;
  const rwys = asArray(part.runway);
  const cond = part.conditions || {};
  const apt = isTo ? s.origin.icao_code : s.destination.icao_code;
  if (apt && cond.airport_icao && apt !== cond.airport_icao) return null;
  const id = String(rwy || cond.planned_runway || '').toUpperCase();
  const r = rwys.find(x => String(x.identifier).toUpperCase() === id) || null;
  if (!r) return null;
  return { r, cond, part, unit: lengthUnit(rwys), num: n };
}

// Strecken für den Vergleich in Metern (wie im eigenen Rechner)
const toM = (v, unit) => (n(v) === null ? '–' : unit === 'ft' ? num(Math.round(n(v) * 0.3048)) + ' m' : num(v) + ' m');

// Kompakter Vergleich mit den SimBrief-Werten aus dem OFP
export function sbCompareHtml(s, isTo, rwy) {
  const t = tlrRunway(s, isTo, rwy);
  if (!t) return '';
  const { r, cond, part } = t;
  const cell = (l, v) => `<div class="sbc-cell"><span>${l}</span><b>${v}</b></div>`;
  let cells;
  if (isTo) {
    cells = [cell('V1', show(r.speeds_v1)), cell('VR', show(r.speeds_vr)), cell('V2', show(r.speeds_v2)),
      cell('FLEX', n(r.flex_temperature) ? show(r.flex_temperature) + '°' : '–'), cell('CONF', esc(r.flap_setting || '–')), cell('Schub', esc(r.thrust_setting || '–'))];
  } else {
    const wet = /wet/i.test(cond.surface_condition || '');
    const d = (wet ? part.distance_wet : part.distance_dry) || part.distance_dry || {};
    cells = [cell('VREF', show(d.speeds_vref)), cell('CONF', esc(d.flap_setting || cond.flap_setting || '–')), cell('Bremse', esc(d.brake_setting || '–')),
      cell('Strecke', toM(d.actual_distance, t.unit)), cell('Faktorisiert', toM(d.factored_distance, t.unit))];
  }
  return `<div class="card sbc"><div class="sbc-head">SimBrief (OFP) · ${esc(cond.airport_icao || '')} RWY ${esc(r.identifier)} · ${show(cond.planned_weight, s.unit)}, ${show(cond.temperature)} °C, Wind ${show(cond.wind_direction)}°/${show(cond.wind_speed)} kt</div>
    <div class="sbc-row">${cells.join('')}</div></div>`;
}

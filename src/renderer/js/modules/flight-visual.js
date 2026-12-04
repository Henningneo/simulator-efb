// Grafische Flugdarstellung (Übersicht): Strecke, Kennzahlen, Zeitleiste, Kraftstoff

import { esc, num, hhmm, durationHM } from '../util.js';
import { airportLine } from './ofp-util.js';
import { icon } from '../icons.js';

const fl = v => (v ? 'FL' + String(Math.round(Number(v) / 100)).padStart(3, '0') : '–');

export function heroHtml(s) {
  const o = s.origin, d = s.destination;
  const chip = (ic, label, val) => `<div class="ofp-chip"><span class="chip-ic">${icon(ic)}</span><div><span>${label}</span><b>${val}</b></div></div>`;
  return `
  <div class="card ofp-hero">
    <div class="ofp-hero-top">
      <span class="ofp-callsign">${esc(s.callsign || '–')}</span>
      ${s.flightNo && s.flightNo !== s.callsign ? `<span class="badge neutral">${esc(s.flightNo)}</span>` : ''}
      <span class="badge neutral">${esc(s.aircraft.icaocode || '')} ${esc(s.aircraft.reg || '')}</span>
    </div>
    <div class="ofp-od">
      <div class="ofp-apt">
        <div class="ofp-icao">${esc(o.icao_code || '----')}</div>
        <div class="ofp-apt-name">${esc(o.name || '')}</div>
        <div class="ofp-apt-meta">${o.plan_rwy ? 'RWY ' + esc(o.plan_rwy) + ' · ' : ''}OUT ${hhmm(s.sched.out)}Z</div>
      </div>
      <div class="ofp-od-line">
        <span class="ofp-od-ete">${durationHM(s.ete)}</span>
        <div class="ofp-od-track"><span class="ofp-od-plane">${icon('plane')}</span></div>
        <span class="ofp-od-dist">${num(s.routeDistance || s.airDistance)} NM</span>
      </div>
      <div class="ofp-apt right">
        <div class="ofp-icao">${esc(d.icao_code || '----')}</div>
        <div class="ofp-apt-name">${esc(d.name || '')}</div>
        <div class="ofp-apt-meta">${d.plan_rwy ? 'RWY ' + esc(d.plan_rwy) + ' · ' : ''}IN ${hhmm(s.sched.in)}Z</div>
      </div>
    </div>
    <div class="ofp-chips">
      ${chip('track', 'Reiseflughöhe', fl(s.cruise))}
      ${chip('clock', 'Blockzeit', durationHM(s.block))}
      ${chip('fuel', 'Block Fuel', num(s.fuel.plan_ramp) + ' ' + s.unit)}
      ${chip('weight', 'TOW', num(s.weights.est_tow) + ' ' + s.unit)}
      ${chip('globe', 'Ausweich', esc(airportLine(s.alternate)))}
      ${chip('people', 'Passagiere', esc(s.pax || '–'))}
    </div>
  </div>`;
}

export function timelineHtml(s) {
  const steps = [['OUT', 'out'], ['OFF', 'off'], ['ON', 'on'], ['IN', 'in']];
  return `<div class="card">
    <div class="ofp-timeline">
      ${steps.map(([l, k]) => `
        <div class="ofp-tl-step">
          <div class="ofp-tl-dot"></div>
          <div class="ofp-tl-label">${l}</div>
          <div class="ofp-tl-val">${hhmm(s.sched[k])}</div>
          <div class="ofp-tl-sub">Est ${hhmm(s.est[k])}</div>
        </div>`).join('')}
    </div>
  </div>`;
}

// Kraftstoff wie im OFP: Bestandteile, dann Summenzeilen
export function fuelBarHtml(s) {
  const f = s.fuel, u = s.unit;
  const has = v => v !== undefined && v !== null && v !== '' && !isNaN(Number(v));
  const rows = [
    ['Trip', f.enroute_burn], ['Contingency', f.contingency], ['Alternate', f.alternate_burn],
    ['Final Reserve', f.reserve], ['ETOPS', Number(f.etops) > 0 ? f.etops : undefined], ['Extra', f.extra]
  ].filter(r => has(r[1]));
  const sums = [
    ['Min. Takeoff Fuel', f.min_takeoff, 'sum'], ['Takeoff Fuel', f.plan_takeoff, 'sum'],
    ['Taxi', f.taxi, ''], ['Block Fuel', f.plan_ramp, 'total'], ['Landing Fuel (geplant)', f.plan_landing, 'muted']
  ].filter(r => has(r[1]));
  if (!rows.length && !sums.length) return '';
  return `<div class="card fuel-card">
    <div class="fuel-card-head"><span class="chip-ic">${icon('fuel')}</span><h3>Kraftstoff</h3><span class="muted">${u}</span></div>
    <table class="fuel-tbl">
      ${rows.map(r => `<tr><td>${r[0]}</td><td class="num">${num(r[1])}</td></tr>`).join('')}
      ${sums.map(r => `<tr class="${r[2]}"><td>${r[0]}</td><td class="num">${num(r[1])}</td></tr>`).join('')}
    </table>
  </div>`;
}

// Auslesen eines SimBrief-OFP (JSON aus xml.fetcher.php?json=1).
// Alle Zugriffe sind defensiv, da einzelne Felder je nach Flug/Layout fehlen können.

import { asArray } from '../util.js';

export function ofpSummary(o) {
  if (!o) return null;
  const g = o.general || {};
  const units = (o.params && o.params.units) || 'kgs';
  const unit = /lb/i.test(units) ? 'lb' : 'kg';
  const t = o.times || {};
  const toDate = v => (v ? new Date(Number(v) * 1000) : null);

  return {
    callsign: (o.atc && o.atc.callsign) || `${g.icao_airline || ''}${g.flight_number || ''}`,
    flightNo: `${g.icao_airline || ''}${g.flight_number || ''}`,
    origin: o.origin || {},
    destination: o.destination || {},
    alternate: asArray(o.alternate)[0] || {},
    aircraft: o.aircraft || {},
    route: g.route || '',
    cruise: g.initial_altitude,
    costIndex: g.costindex,
    airDistance: g.air_distance,
    routeDistance: g.route_distance,
    avgWind: g.avg_wind_comp,
    unit,
    fuel: o.fuel || {},
    weights: o.weights || {},
    sched: { out: toDate(t.sched_out), off: toDate(t.sched_off), on: toDate(t.sched_on), in: toDate(t.sched_in) },
    est: { out: toDate(t.est_out), off: toDate(t.est_off), on: toDate(t.est_on), in: toDate(t.est_in) },
    ete: t.est_time_enroute,
    block: t.est_block,
    pax: (o.weights && (o.weights.pax_count_actual || o.weights.pax_count)) || '',
    pdfUrl: o.files && o.files.directory && o.files.pdf && o.files.pdf.link ? o.files.directory + o.files.pdf.link : null,
    planHtml: o.text && o.text.plan_html,
    navlog: asArray(o.navlog && o.navlog.fix),
    vatsimPrefile: o.prefile && o.prefile.vatsim && o.prefile.vatsim.link,
    weather: o.weather || {},
    notams: {
      origin: asArray(o.origin && o.origin.notam),
      destination: asArray(o.destination && o.destination.notam),
      alternate: asArray(asArray(o.alternate)[0] && asArray(o.alternate)[0].notam)
    },
    atcText: o.atc && o.atc.flightplan_text,
    impacts: o.impacts && typeof o.impacts === 'object' ? o.impacts : null,
    tlr: o.tlr && typeof o.tlr === 'object' ? o.tlr : null,
    general: g,
    generated: o.params && o.params.time_generated ? new Date(Number(o.params.time_generated) * 1000) : null,
    staticId: o.params && o.params.static_id,
    sbVersion: o.params && o.params.ofp_layout
  };
}

export function airportLine(a) {
  if (!a || !a.icao_code) return '–';
  const rwy = a.plan_rwy ? ` RWY ${a.plan_rwy}` : '';
  return `${a.icao_code}${a.iata_code ? ' / ' + a.iata_code : ''}${rwy}`;
}

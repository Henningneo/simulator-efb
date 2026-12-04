// OFP-Seite: SimBrief-Flugplan laden und als durchgehendes Dokument mit Seitenleiste anzeigen

import { esc, num, hhmm, durationHM, errMsg, asArray } from '../util.js';
import { ofpSummary, airportLine } from './ofp-util.js';

export default {
  id: 'ofp',
  title: 'OFP (SimBrief)',
  icon: 'ofp',
  group: 'EFB',
  mount(page, ctx) {
    let observer = null;

    const render = () => {
      if (observer) { observer.disconnect(); observer = null; }
      const s = ofpSummary(ctx.ofp);
      const sb = ctx.settings.simbrief || {};
      const who = sb.userid ? `Pilot-ID ${esc(sb.userid)}` : sb.username ? `Username ${esc(sb.username)}` : 'nicht eingerichtet';

      const head = `
        <div class="page-head">
          <h1>Operational Flight Plan</h1>
          ${s && s.pdfUrl ? `<button class="btn secondary small" data-a="pdf">PDF öffnen</button>` : ''}
          ${s && s.vatsimPrefile ? `<button class="btn secondary small" data-a="prefile">Auf VATSIM filen</button>` : ''}
          <button class="btn" data-a="load">Neuesten OFP laden</button>
        </div>
        <div data-r="status"></div>`;

      if (!s) {
        page.innerHTML = `${head}
          <div class="card empty">
            <p>Noch kein OFP geladen.</p>
            <p class="hint">SimBrief-Konto: ${who}. Lädt immer den zuletzt in SimBrief erzeugten Flug.</p>
          </div>`;
        bindHead(s);
        return;
      }

      const sections = buildSections(s).filter(x => x.html);
      page.innerHTML = `${head}
        <div class="ofp-layout">
          <aside class="ofp-toc">
            <div class="ofp-toc-title">Abschnitte</div>
            ${sections.map(x => `<a href="#" class="ofp-toc-link" data-sec="${x.id}">${esc(x.title)}</a>`).join('')}
            <div class="ofp-toc-foot">Generiert<br>${s.generated ? esc(s.generated.toISOString().replace('T', ' ').slice(0, 16)) + ' UTC' : '–'}</div>
          </aside>
          <div class="ofp-doc">
            ${sections.map(x => `
              <section class="ofp-sec" id="ofp-${x.id}" data-sec="${x.id}">
                ${x.id === 'flight' ? '' : `<h2 class="ofp-sec-title">${esc(x.title)}</h2>`}
                ${x.html}
              </section>`).join('')}
          </div>
        </div>`;
      bindHead(s);

      // Seitenleiste: Sprung zum Abschnitt
      const links = [...page.querySelectorAll('.ofp-toc-link')];
      links.forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault();
        const target = page.querySelector(`#ofp-${a.dataset.sec}`);
        if (target) page.scrollTo({ top: target.offsetTop - 12, behavior: 'smooth' });
      }));

      // Aktiven Abschnitt in der Seitenleiste markieren
      const setActive = id => links.forEach(a => a.classList.toggle('active', a.dataset.sec === id));
      setActive(sections[0].id);
      const visible = new Set();
      observer = new IntersectionObserver(entries => {
        entries.forEach(e => (e.isIntersecting ? visible.add(e.target.dataset.sec) : visible.delete(e.target.dataset.sec)));
        const first = sections.find(x => visible.has(x.id));
        if (first) setActive(first.id);
      }, { root: page, rootMargin: '0px 0px -65% 0px' });
      page.querySelectorAll('.ofp-sec').forEach(el => observer.observe(el));

      // Route kopieren
      page.querySelector('[data-a=copy-route]')?.addEventListener('click', () => {
        navigator.clipboard.writeText(s.route || '').then(() => ctx.toast('Route kopiert.'));
      });

      // Original-OFP von SimBrief (ohne Skripte, Höhe passt sich dem Inhalt an)
      const frame = page.querySelector('iframe.ofp-frame');
      if (frame) {
        frame.addEventListener('load', () => {
          try {
            const d = frame.contentDocument;
            frame.style.height = Math.max(200, d.documentElement.scrollHeight + 4) + 'px';
          } catch { /* Höhe bleibt beim Standardwert */ }
        });
        frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
          body{margin:16px;font-family:Consolas,'Courier New',monospace;font-size:13px;color:#111;background:#fff;overflow-x:auto}
          pre{font-family:inherit;white-space:pre} img{max-width:100%}</style></head><body>${s.planHtml}</body></html>`;
      }
    };

    const bindHead = s => {
      page.querySelector('[data-a=load]').addEventListener('click', load);
      page.querySelector('[data-a=pdf]')?.addEventListener('click', () => ctx.api.openExternal(s.pdfUrl));
      page.querySelector('[data-a=prefile]')?.addEventListener('click', () => {
        // Link stammt aus dem OFP selbst (SimBrief-Prefile-Funktion)
        ctx.openInPanel('vatsim-fp', s.vatsimPrefile);
      });
    };

    const load = async () => {
      const st = page.querySelector('[data-r=status]');
      st.innerHTML = '<p class="hint">Lade OFP von SimBrief …</p>';
      try {
        await ctx.loadOfp();
        ctx.toast('OFP geladen.');
      } catch (e) {
        st.innerHTML = `<div class="card"><p class="error">${esc(errMsg(e))}</p>
          <button class="btn secondary small" data-a="go-settings">Zu den Einstellungen</button></div>`;
        st.querySelector('[data-a=go-settings]').addEventListener('click', () => ctx.navigate('settings'));
      }
    };

    ctx.on('ofp', render);
    ctx.on('settings', render);
    render();
  }
};

// ---------- Abschnitte ----------

function buildSections(s) {
  return [
    { id: 'flight', title: 'Flug', html: heroHtml(s) },
    { id: 'times', title: 'Zeiten', html: timesHtml(s) },
    { id: 'fuel', title: 'Kraftstoff', html: fuelHtml(s) },
    { id: 'weights', title: 'Gewichte', html: weightsHtml(s) },
    { id: 'route', title: 'Route', html: routeHtml(s) },
    { id: 'profile', title: 'Höhenprofil', html: profileHtml(s) },
    { id: 'navlog', title: 'Navlog', html: navlogHtml(s) },
    { id: 'wx', title: 'Wetter', html: weatherHtml(s) },
    { id: 'notam', title: 'NOTAMs', html: notamHtml(s) },
    { id: 'impacts', title: 'Alternativen (FL/CI)', html: impactsHtml(s) },
    { id: 'atc', title: 'ATC-Flugplan', html: s.atcText ? `<div class="card"><p class="pre ofp-atc">${esc(s.atcText)}</p></div>` : '' },
    { id: 'raw', title: 'Original-OFP', html: s.planHtml ? `<div class="card ofp-paper"><iframe class="ofp-frame" sandbox="allow-same-origin" title="OFP"></iframe></div>` : '' }
  ];
}

const fl = v => (v ? 'FL' + String(Math.round(Number(v) / 100)).padStart(3, '0') : '–');

function heroHtml(s) {
  const o = s.origin, d = s.destination, a = s.alternate;
  const chip = (label, val) => `<div class="ofp-chip"><span>${label}</span><b>${val}</b></div>`;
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
        <div class="ofp-apt-meta">${o.plan_rwy ? 'RWY ' + esc(o.plan_rwy) + ' · ' : ''}OFF ${hhmm(s.sched.off)} UTC</div>
      </div>
      <div class="ofp-od-line">
        <span class="ofp-od-ete">${durationHM(s.ete)}</span>
        <div class="ofp-od-track"><span class="ofp-od-plane">✈</span></div>
        <span class="ofp-od-dist">${num(s.routeDistance || s.airDistance)} NM</span>
      </div>
      <div class="ofp-apt right">
        <div class="ofp-icao">${esc(d.icao_code || '----')}</div>
        <div class="ofp-apt-name">${esc(d.name || '')}</div>
        <div class="ofp-apt-meta">${d.plan_rwy ? 'RWY ' + esc(d.plan_rwy) + ' · ' : ''}ON ${hhmm(s.sched.on)} UTC</div>
      </div>
    </div>
    <div class="ofp-chips">
      ${chip('Reiseflughöhe', fl(s.cruise))}
      ${chip('Cost Index', esc(s.costIndex ?? '–'))}
      ${chip('Blockzeit', durationHM(s.block))}
      ${chip('Block Fuel', num(s.fuel.plan_ramp) + ' ' + s.unit)}
      ${chip('Ø Wind', esc(s.avgWind ?? '–') + ' kt')}
      ${chip('Ausweich', esc(airportLine(a)))}
      ${chip('Passagiere', esc(s.pax || '–'))}
    </div>
  </div>`;
}

function timesHtml(s) {
  const steps = [['OUT', 'out'], ['OFF', 'off'], ['ON', 'on'], ['IN', 'in']];
  return `<div class="card">
    <div class="ofp-timeline">
      ${steps.map(([l, k]) => `
        <div class="ofp-tl-step">
          <div class="ofp-tl-dot"></div>
          <div class="ofp-tl-label">${l}</div>
          <div class="ofp-tl-val">${hhmm(s.sched[k])}</div>
          <div class="ofp-tl-sub">Est. ${hhmm(s.est[k])}</div>
        </div>`).join('')}
    </div>
    <dl class="kv" style="margin-top:14px">
      <dt>Flugzeit (ETE)</dt><dd>${durationHM(s.ete)}</dd>
      <dt>Blockzeit</dt><dd>${durationHM(s.block)}</dd>
    </dl>
  </div>`;
}

function fuelHtml(s) {
  const f = s.fuel, u = s.unit;
  const parts = [
    ['Taxi', f.taxi, 'taxi'],
    ['Trip', f.enroute_burn, 'trip'],
    ['Contingency', f.contingency, 'cont'],
    ['Alternate', f.alternate_burn, 'altn'],
    ['Final Reserve', f.reserve, 'res'],
    ['ETOPS', f.etops, 'etops'],
    ['Extra', f.extra, 'extra']
  ].filter(r => Number(r[1]) > 0);
  const total = Number(f.plan_ramp) || parts.reduce((t, r) => t + Number(r[1]), 0) || 1;
  const bar = parts.map(r => `<div class="ofp-fuel-seg ${r[2]}" style="flex:${Number(r[1])}" title="${r[0]}: ${num(r[1])} ${u}"></div>`).join('');
  const rows = [
    ...parts,
    ['Min. Takeoff', f.min_takeoff],
    ['Takeoff (geplant)', f.plan_takeoff],
    ['Landung (geplant)', f.plan_landing]
  ].filter(r => r[1] !== undefined);
  return `<div class="card">
    <div class="ofp-fuel-total"><span>Block Fuel</span><b>${num(f.plan_ramp)} ${u}</b></div>
    <div class="ofp-fuel-bar">${bar}</div>
    <table class="tbl ofp-tbl" style="margin-top:14px">
      ${rows.map(r => `<tr><td>${r[2] ? `<span class="ofp-dot ${r[2]}"></span>` : ''}${r[0]}</td><td class="num">${num(r[1])}</td><td class="num muted">${r[2] ? Math.round(Number(r[1]) / total * 100) + ' %' : ''}</td></tr>`).join('')}
    </table>
  </div>`;
}

function weightsHtml(s) {
  const w = s.weights, u = s.unit;
  const rows = [['ZFW', w.est_zfw, w.max_zfw], ['TOW', w.est_tow, w.max_tow], ['LW', w.est_ldw, w.max_ldw]]
    .filter(r => r[1] !== undefined);
  const gauge = ([l, v, m]) => {
    const raw = m ? Number(v) / Number(m) * 100 : 0;
    const cls = raw > 100 ? 'over' : raw > 97 ? 'near' : '';
    return `<div class="ofp-gauge ${cls}">
      <div class="ofp-gauge-head"><b>${l}</b><span>${num(v)} / ${m ? num(m) : '–'} ${u}</span></div>
      <div class="ofp-gauge-bar"><div style="width:${Math.min(100, raw).toFixed(1)}%"></div></div>
      <div class="ofp-gauge-foot">${m ? `${raw.toFixed(1)} % vom Maximum · Reserve ${num(Number(m) - Number(v))} ${u}` : ''}</div>
    </div>`;
  };
  return `<div class="card">
    <div class="ofp-chips" style="margin:0 0 14px">
      ${w.oew !== undefined ? `<div class="ofp-chip"><span>OEW</span><b>${num(w.oew)} ${u}</b></div>` : ''}
      ${w.payload !== undefined ? `<div class="ofp-chip"><span>Payload</span><b>${num(w.payload)} ${u}</b></div>` : ''}
      ${w.cargo !== undefined ? `<div class="ofp-chip"><span>Fracht</span><b>${num(w.cargo)} ${u}</b></div>` : ''}
      <div class="ofp-chip"><span>Passagiere</span><b>${esc(s.pax || '–')}</b></div>
    </div>
    ${rows.map(gauge).join('')}
  </div>`;
}

function routeHtml(s) {
  const o = s.origin, d = s.destination;
  return `<div class="card">
    <div class="ofp-route">
      <span class="ofp-route-apt">${esc(o.icao_code || '')}${o.plan_rwy ? '/' + esc(o.plan_rwy) : ''}</span>
      ${s.route ? esc(s.route) : '<span class="muted">Keine Route im OFP</span>'}
      <span class="ofp-route-apt">${esc(d.icao_code || '')}${d.plan_rwy ? '/' + esc(d.plan_rwy) : ''}</span>
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn secondary small" data-a="copy-route">Route kopieren</button>
      <span class="hint">Distanz Route ${num(s.routeDistance)} NM · Luftdistanz ${num(s.airDistance)} NM</span>
    </div>
  </div>`;
}

function profileHtml(s) {
  const fixes = s.navlog;
  if (fixes.length < 2) return '';
  let dist = 0;
  const pts = [{ d: 0, alt: Number(s.origin.elevation) || 0, ident: s.origin.icao_code || '' }];
  fixes.forEach(fx => {
    dist += Number(fx.distance) || 0;
    pts.push({ d: dist, alt: Number(fx.altitude_feet) || 0, ident: fx.ident });
  });
  const maxD = dist || 1;
  const maxA = Math.max(...pts.map(p => p.alt), 1000) * 1.15;
  const W = 1000, H = 220, pl = 52, pb = 26, pt = 10;
  const x = v => pl + v / maxD * (W - pl - 8);
  const y = v => pt + (1 - v / maxA) * (H - pt - pb);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.alt).toFixed(1)}`).join(' ');
  const area = `${line} L${x(maxD).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`;
  const grid = [];
  const step = maxA > 30000 ? 10000 : 5000;
  for (let a = step; a < maxA; a += step) {
    grid.push(`<line x1="${pl}" x2="${W - 8}" y1="${y(a)}" y2="${y(a)}" class="g"/><text x="${pl - 6}" y="${y(a) + 4}" class="t" text-anchor="end">${fl(a)}</text>`);
  }
  const marks = pts.filter(p => /^(TOC|TOD)$/.test(p.ident)).map(p =>
    `<circle cx="${x(p.d)}" cy="${y(p.alt)}" r="5" class="m"/><text x="${x(p.d)}" y="${y(p.alt) - 10}" class="t b" text-anchor="middle">${esc(p.ident)}</text>`).join('');
  return `<div class="card">
    <svg class="ofp-profile" viewBox="0 0 ${W} ${H}">
      ${grid.join('')}
      <path d="${area}" class="a"/>
      <path d="${line}" class="l"/>
      ${marks}
      <text x="${pl}" y="${H - 6}" class="t">${esc(s.origin.icao_code || '')}</text>
      <text x="${W - 8}" y="${H - 6}" class="t" text-anchor="end">${esc(s.destination.icao_code || '')} · ${num(dist)} NM</text>
    </svg>
  </div>`;
}

function navlogHtml(s) {
  if (!s.navlog.length) return '';
  let dist = 0;
  const rows = s.navlog.map(fx => {
    dist += Number(fx.distance) || 0;
    const special = /^(TOC|TOD)$/.test(fx.ident) ? 'special' : '';
    const stage = String(fx.stage || '').toUpperCase().replace(/[^A-Z]/g, '');
    return `<tr class="${special}">
      <td><b>${esc(fx.ident)}</b>${fx.name && fx.name !== fx.ident ? `<div class="sub">${esc(fx.name)}</div>` : ''}</td>
      <td>${esc(fx.via_airway || '')}</td>
      <td>${stage ? `<span class="ofp-stage ${stage}">${stage}</span>` : ''}</td>
      <td class="num">${fx.altitude_feet ? num(fx.altitude_feet) : ''}</td>
      <td class="num">${esc(fx.track_mag ?? '')}</td>
      <td class="num">${esc(fx.wind_dir || '')}${fx.wind_spd ? '/' + esc(fx.wind_spd) : ''}</td>
      <td class="num">${esc(fx.oat ?? '')}</td>
      <td class="num">${esc(fx.groundspeed ?? '')}</td>
      <td class="num">${esc(fx.distance ?? '')}</td>
      <td class="num">${num(dist)}</td>
      <td class="num">${fx.time_total ? durationHM(fx.time_total) : ''}</td>
      <td class="num">${fx.fuel_plan_onboard ? num(fx.fuel_plan_onboard) : ''}</td>
      <td>${fx.frequency ? esc(fx.frequency) : ''}</td>
    </tr>`;
  }).join('');
  return `<div class="card"><div class="tbl-wrap ofp-navlog">
    <table class="tbl ofp-tbl">
      <thead><tr><th>Fix</th><th>Via</th><th>Phase</th><th class="num">Höhe ft</th><th class="num">MT</th><th class="num">Wind</th><th class="num">OAT</th><th class="num">GS</th><th class="num">Leg NM</th><th class="num">Ges. NM</th><th class="num">Zeit</th><th class="num">FOB ${s.unit}</th><th>Freq</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div></div>`;
}

function weatherHtml(s) {
  const wx = s.weather;
  const txt = v => asArray(v).filter(x => typeof x === 'string' && x).join('\n');
  const blocks = [
    ['Abflug', s.origin.icao_code, wx.orig_metar, wx.orig_taf],
    ['Ziel', s.destination.icao_code, wx.dest_metar, wx.dest_taf],
    ['Ausweich', s.alternate.icao_code, wx.altn_metar, wx.altn_taf]
  ].filter(b => txt(b[2]) || txt(b[3]));
  if (!blocks.length) return '';
  return `<div class="grid cols-2">${blocks.map(([l, icao, m, t]) => `
    <div class="card">
      <h3>${l} <span class="muted">${esc(icao || '')}</span></h3>
      ${txt(m) ? `<div class="ofp-wx-label">METAR</div><p class="pre ofp-wx">${esc(txt(m))}</p>` : ''}
      ${txt(t) ? `<div class="ofp-wx-label">TAF</div><p class="pre ofp-wx">${esc(txt(t))}</p>` : ''}
    </div>`).join('')}
  </div>
  <p class="hint" style="margin-top:8px">Stand: Zeitpunkt der OFP-Erstellung. Aktuelles Wetter unter „METAR / TAF“.</p>`;
}

function notamText(n) {
  if (typeof n === 'string') return n;
  if (!n || typeof n !== 'object') return '';
  const t = n.notam_text || n.notam_raw || n.text || '';
  return typeof t === 'string' ? t : '';
}

function notamHtml(s) {
  const groups = [
    ['Abflug', s.origin.icao_code, s.notams.origin],
    ['Ziel', s.destination.icao_code, s.notams.destination],
    ['Ausweich', s.alternate.icao_code, s.notams.alternate]
  ].map(g => [g[0], g[1], g[2].map(n => ({ id: (n && n.notam_id) || '', text: notamText(n) })).filter(n => n.text)])
    .filter(g => g[2].length);
  if (!groups.length) return '';
  return groups.map(([l, icao, list]) => `
    <details class="card ofp-notams">
      <summary><b>${l} ${esc(icao || '')}</b> <span class="badge neutral">${list.length}</span></summary>
      ${list.map(n => `<div class="ofp-notam">${n.id ? `<div class="ofp-notam-id">${esc(n.id)}</div>` : ''}<p class="pre">${esc(n.text)}</p></div>`).join('')}
    </details>`).join('');
}

function impactsHtml(s) {
  const imp = s.impacts;
  if (!imp) return '';
  const labels = {
    minus_6000ft: '−6000 ft', minus_4000ft: '−4000 ft', minus_2000ft: '−2000 ft',
    plus_2000ft: '+2000 ft', plus_4000ft: '+4000 ft', plus_6000ft: '+6000 ft',
    higher_ci: 'Höherer CI', lower_ci: 'Niedrigerer CI',
    zfw_plus_1000: 'ZFW +1000', zfw_minus_1000: 'ZFW −1000'
  };
  const rows = Object.entries(imp).filter(([, v]) => v && typeof v === 'object' && (v.burn_difference !== undefined || v.time_difference !== undefined));
  if (!rows.length) return '';
  const sign = v => (Number(v) > 0 ? '+' : '') + num(v);
  return `<div class="card"><table class="tbl ofp-tbl">
    <thead><tr><th>Variante</th><th class="num">Höhe</th><th class="num">CI</th><th class="num">Δ Zeit</th><th class="num">Δ Trip Fuel ${s.unit}</th></tr></thead>
    <tbody>${rows.map(([k, v]) => `<tr>
      <td>${esc(labels[k] || k)}</td>
      <td class="num">${v.initial_altitude ? fl(v.initial_altitude) : esc(v.initial_fl || '')}</td>
      <td class="num">${esc(v.cost_index ?? '')}</td>
      <td class="num">${v.time_difference !== undefined ? (Number(v.time_difference) < 0 ? '−' : '+') + durationHM(Math.abs(Number(v.time_difference))) : ''}</td>
      <td class="num">${v.burn_difference !== undefined ? sign(v.burn_difference) : ''}</td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

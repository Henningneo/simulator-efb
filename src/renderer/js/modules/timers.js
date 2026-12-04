// Uhren (UTC und Lokalzeit), Stoppuhr und Estimated Times aus dem OFP

import { hhmm, durationHMS, durationHM } from '../util.js';
import { ofpSummary } from './ofp-util.js';
import { icon } from '../icons.js';

const LS = 'efb.timers';

export default {
  id: 'timers',
  title: 'Uhren & Zeiten',
  icon: 'clock',
  group: 'EFB',
  mount(page, ctx) {
    let st;
    try {
      st = JSON.parse(localStorage.getItem(LS)) || {};
    } catch (_) {
      st = {};
    }
    st.chrono = st.chrono || { start: null, acc: 0 };
    st.est = st.est || null; // aus dem OFP übernommene Estimated Times
    delete st.countdown;
    delete st.block;
    const save = () => localStorage.setItem(LS, JSON.stringify(st));
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Lokal';

    page.innerHTML = `
      <div class="page-head"><h1>Uhren &amp; Zeiten</h1></div>
      <div class="grid cols-3">
        <div class="card clock-card"><div class="clock-head"><span class="chip-ic">${icon('globe')}</span><h2>UTC</h2></div>
          <div class="clock-big" data-r="utc"></div><p class="muted" data-r="utc-date"></p></div>
        <div class="card clock-card"><div class="clock-head"><span class="chip-ic">${icon('homeSmall')}</span><h2>Lokalzeit</h2></div>
          <div class="clock-big" data-r="lt"></div><p class="muted" data-r="lt-date"></p></div>
        <div class="card clock-card"><div class="clock-head"><span class="chip-ic">${icon('clock')}</span><h2>Stoppuhr</h2></div>
          <div class="clock-big" data-r="chrono">00:00:00</div>
          <div class="row" style="margin-top:10px">
            <button class="btn" data-a="chrono-toggle">Start</button>
            <button class="btn secondary" data-a="chrono-reset">Reset</button>
          </div></div>
      </div>
      <h2 style="margin-top:24px">Estimated Times (OFP)</h2>
      <div class="card">
        <div data-r="est"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn" data-a="est-load">Aus OFP übernehmen</button>
          <button class="btn secondary small" data-a="est-clear">Entfernen</button>
          <span class="hint" data-r="est-info"></span>
        </div>
      </div>`;

    const $r = n => page.querySelector(`[data-r="${n}"]`);

    const EST = [['out', 'EOBT / OUT', 'Off-Block'], ['off', 'ETOT / OFF', 'Takeoff'], ['on', 'ELDT / ON', 'Landung'], ['in', 'EIBT / IN', 'On-Block']];
    const rel = ms => {
      const m = Math.round(ms / 60000);
      if (Math.abs(m) < 1) return 'jetzt';
      const t = durationHM(Math.abs(m) * 60);
      return m > 0 ? `in ${t}` : `vor ${t}`;
    };
    const renderEst = () => {
      const e = st.est;
      if (!e) {
        $r('est').innerHTML = '<p class="hint" style="margin:0">Noch keine Zeiten übernommen. „Aus OFP übernehmen“ holt die geschätzten Zeiten des geladenen SimBrief-Flugs.</p>';
        $r('est-info').textContent = '';
        return;
      }
      const now = Date.now();
      const next = EST.find(([k]) => e[k] && e[k] > now);
      $r('est').innerHTML = `<div class="est-grid">${EST.map(([k, label, sub]) => {
        const t = e[k] ? new Date(e[k]) : null;
        return `<div class="est-cell ${next && next[0] === k ? 'next' : ''} ${t && t < now ? 'done' : ''}">
          <div class="est-label">${label}</div>
          <div class="big">${t ? hhmm(t) : '--:--'}<small> UTC</small></div>
          <div class="hint">${sub}${t ? ' · ' + hhmm(t, false) + ' LT · ' + rel(t - now) : ''}</div>
        </div>`;
      }).join('')}</div>
      <dl class="kv" style="margin-top:12px">
        <dt>Flugzeit (ETE)</dt><dd>${e.ete ? durationHM(e.ete) : '–'}</dd>
        <dt>Blockzeit</dt><dd>${e.block ? durationHM(e.block) : '–'}</dd>
        <dt>Taxi out / in</dt><dd>${e.out && e.off ? durationHM((e.off - e.out) / 1000) : '–'} / ${e.on && e.in ? durationHM((e.in - e.on) / 1000) : '–'}</dd>
      </dl>`;
      $r('est-info').textContent = `${e.flight || ''}${e.flight ? ' · ' : ''}übernommen ${hhmm(new Date(e.at))} UTC`;
    };

    const tick = () => {
      const d = new Date();
      $r('utc').textContent = d.toISOString().slice(11, 19);
      $r('utc-date').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
      $r('lt').textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const off = -d.getTimezoneOffset() / 60;
      $r('lt-date').textContent = `${d.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} · ${tz} (UTC${off >= 0 ? '+' : ''}${off})`;
      const c = st.chrono;
      $r('chrono').textContent = durationHMS(c.acc + (c.start ? Date.now() - c.start : 0));
      page.querySelector('[data-a=chrono-toggle]').textContent = c.start ? 'Stopp' : 'Start';
    };

    page.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      const c = st.chrono;
      if (a === 'chrono-toggle') {
        if (c.start) {
          c.acc += Date.now() - c.start;
          c.start = null;
        } else c.start = Date.now();
      }
      if (a === 'chrono-reset') st.chrono = { start: null, acc: 0 };
      if (a === 'est-load') {
        const s = ofpSummary(ctx.ofp);
        if (!s) {
          ctx.toast('Kein OFP geladen. Zuerst unter „OFP“ den SimBrief-Flug laden.', true);
          return;
        }
        const ms = d => (d instanceof Date && !isNaN(d) ? d.getTime() : null);
        st.est = {
          out: ms(s.est.out) ?? ms(s.sched.out), off: ms(s.est.off) ?? ms(s.sched.off),
          on: ms(s.est.on) ?? ms(s.sched.on), in: ms(s.est.in) ?? ms(s.sched.in),
          ete: s.ete, block: s.block,
          flight: `${s.callsign || ''} ${s.origin.icao_code || ''}–${s.destination.icao_code || ''}`.trim(),
          at: Date.now()
        };
        save();
        renderEst();
        ctx.toast('Estimated Times übernommen.');
        return;
      }
      if (a === 'est-clear') {
        st.est = null;
        save();
        renderEst();
        return;
      }
      save();
      tick();
    });

    setInterval(tick, 250);
    setInterval(renderEst, 30000);
    tick();
    renderEst();
    save();
  }
};

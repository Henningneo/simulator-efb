// Uhren, Stoppuhr, Countdown und Blockzeiten-Log

import { esc, hhmm, durationHMS, durationHM } from '../util.js';
import { ofpSummary } from './ofp-util.js';

const LS = 'efb.timers';

function beep() {
  try {
    const ac = new AudioContext();
    [0, 0.35, 0.7].forEach(t => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.15;
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + t);
      o.stop(ac.currentTime + t + 0.2);
    });
  } catch (_) {
    // Audio nicht verfügbar
  }
}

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
    st.countdown = st.countdown || { end: null, minutes: 5, fired: false };
    st.block = st.block || {};
    st.est = st.est || null; // aus dem OFP übernommene Estimated Times
    const save = () => localStorage.setItem(LS, JSON.stringify(st));

    page.innerHTML = `
      <div class="page-head"><h1>Uhren &amp; Zeiten</h1></div>
      <div class="grid cols-3">
        <div class="card accent"><h2>UTC</h2><div class="big" data-r="utc" style="font-size:44px"></div><p class="muted" data-r="date"></p></div>
        <div class="card accent"><h2>Stoppuhr</h2><div class="big" data-r="chrono" style="font-size:44px">00:00:00</div>
          <div class="row" style="margin-top:10px">
            <button class="btn" data-a="chrono-toggle">Start</button>
            <button class="btn secondary" data-a="chrono-reset">Reset</button>
          </div></div>
        <div class="card accent"><h2>Countdown</h2><div class="big" data-r="cd" style="font-size:44px">00:00:00</div>
          <div class="row" style="margin-top:10px">
            <label class="field" style="width:90px">Minuten<input type="number" min="0" step="1" data-r="cd-min"></label>
            <button class="btn" data-a="cd-toggle">Start</button>
            <button class="btn secondary" data-a="cd-reset">Reset</button>
          </div></div>
      </div>
      <h2 style="margin-top:24px">Estimated Times (OFP)</h2>
      <div class="card accent">
        <div data-r="est"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn" data-a="est-load">Aus OFP übernehmen</button>
          <button class="btn secondary small" data-a="est-clear">Entfernen</button>
          <span class="hint" data-r="est-info"></span>
        </div>
      </div>
      <h2 style="margin-top:24px">Blockzeiten</h2>
      <div class="card accent">
        <div class="grid cols-4" data-r="block"></div>
        <dl class="kv" data-r="block-sum" style="margin-top:14px"></dl>
        <div class="row" style="margin-top:10px"><button class="btn secondary small" data-a="block-reset">Blockzeiten zurücksetzen</button></div>
      </div>`;

    const $r = n => page.querySelector(`[data-r="${n}"]`);
    $r('cd-min').value = st.countdown.minutes;

    const PHASES = [['out', 'OUT (Off-Block)'], ['off', 'OFF (Takeoff)'], ['on', 'ON (Landung)'], ['in', 'IN (On-Block)']];
    const renderBlock = () => {
      const s = ofpSummary(ctx.ofp);
      $r('block').innerHTML = PHASES.map(([k, label]) => {
        const t = st.block[k] ? new Date(st.block[k]) : null;
        const plan = s ? s.sched[k] : null;
        return `<div><div class="muted">${label}</div>
          <div class="big">${t ? hhmm(t) : '--:--'}</div>
          <div class="hint">Plan ${plan ? hhmm(plan) : '--:--'}${st.est && st.est[k] ? ' · Est ' + hhmm(new Date(st.est[k])) : ''}</div>
          <button class="btn small ${t ? 'secondary' : ''}" data-blk="${k}" style="margin-top:6px">${t ? 'Korrigieren: jetzt' : 'Jetzt setzen'}</button></div>`;
      }).join('');
      const b = st.block;
      const diff = (a, c) => (b[a] && b[c] ? (b[c] - b[a]) / 1000 : null);
      $r('block-sum').innerHTML = `
        <dt>Blockzeit</dt><dd>${diff('out', 'in') != null ? durationHM(diff('out', 'in')) : '–'}${s && s.block ? ` <span class="muted">(Plan ${durationHM(s.block)})</span>` : ''}</dd>
        <dt>Flugzeit</dt><dd>${diff('off', 'on') != null ? durationHM(diff('off', 'on')) : '–'}${s && s.ete ? ` <span class="muted">(Plan ${durationHM(s.ete)})</span>` : ''}</dd>
        <dt>Taxi out / in</dt><dd>${diff('out', 'off') != null ? durationHM(diff('out', 'off')) : '–'} / ${diff('on', 'in') != null ? durationHM(diff('on', 'in')) : '–'}</dd>`;
      page.querySelectorAll('[data-blk]').forEach(btn => btn.addEventListener('click', () => {
        st.block[btn.dataset.blk] = Date.now();
        save();
        renderBlock();
        renderEst();
      }));
    };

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
      const next = EST.find(([k]) => e[k] && e[k] > now && !st.block[k]);
      $r('est').innerHTML = `<div class="est-grid">${EST.map(([k, label, sub]) => {
        const t = e[k] ? new Date(e[k]) : null;
        const actual = st.block[k] ? new Date(st.block[k]) : null;
        const dev = t && actual ? Math.round((actual - t) / 60000) : null;
        return `<div class="est-cell ${next && next[0] === k ? 'next' : ''} ${actual ? 'done' : ''}">
          <div class="est-label">${label}</div>
          <div class="big">${t ? hhmm(t) : '--:--'}</div>
          <div class="hint">${sub}${t && !actual ? ' · ' + rel(t - now) : ''}${actual ? ` · Ist ${hhmm(actual)} (${dev > 0 ? '+' : ''}${dev} min)` : ''}</div>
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
      $r('date').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' }) + ' (UTC)';
      const c = st.chrono;
      $r('chrono').textContent = durationHMS(c.acc + (c.start ? Date.now() - c.start : 0));
      const cd = st.countdown;
      if (cd.end) {
        const left = cd.end - Date.now();
        $r('cd').textContent = durationHMS(Math.max(0, left));
        $r('cd').style.color = left <= 0 ? 'var(--danger)' : '';
        if (left <= 0 && !cd.fired) {
          cd.fired = true;
          save();
          beep();
          ctx.toast('Countdown abgelaufen.');
        }
      } else {
        $r('cd').textContent = durationHMS((Number($r('cd-min').value) || 0) * 60000);
        $r('cd').style.color = '';
      }
      page.querySelector('[data-a=chrono-toggle]').textContent = c.start ? 'Stopp' : 'Start';
      page.querySelector('[data-a=cd-toggle]').textContent = cd.end ? 'Stopp' : 'Start';
    };

    page.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      const c = st.chrono, cd = st.countdown;
      if (a === 'chrono-toggle') {
        if (c.start) {
          c.acc += Date.now() - c.start;
          c.start = null;
        } else c.start = Date.now();
      }
      if (a === 'chrono-reset') st.chrono = { start: null, acc: 0 };
      if (a === 'cd-toggle') {
        if (cd.end) cd.end = null;
        else {
          cd.minutes = Number($r('cd-min').value) || 0;
          cd.end = Date.now() + cd.minutes * 60000;
          cd.fired = false;
        }
      }
      if (a === 'cd-reset') st.countdown = { end: null, minutes: Number($r('cd-min').value) || 5, fired: false };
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
        renderBlock();
        ctx.toast('Estimated Times übernommen.');
        return;
      }
      if (a === 'est-clear') {
        st.est = null;
        save();
        renderEst();
        return;
      }
      if (a === 'block-reset') {
        st.block = {};
        renderBlock();
        renderEst();
      }
      save();
      tick();
    });

    // Countdown läuft auch, wenn die Seite nicht sichtbar ist
    setInterval(tick, 250);
    setInterval(renderEst, 30000);
    tick();
    renderBlock();
    renderEst();
    ctx.on('ofp', renderBlock);
  }
};

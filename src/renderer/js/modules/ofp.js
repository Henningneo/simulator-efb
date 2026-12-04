// OFP-Seite: Original-OFP von SimBrief als Dokumentansicht mit „Auf dieser Seite“-Leiste

import { esc, errMsg } from '../util.js';
import { ofpSummary } from './ofp-util.js';
import { icon } from '../icons.js';

const LS_ZOOM = 'efb.ofp.zoom';

// Abschnitts-Erkennung im OFP-Text. Jede Kategorie wird beim ersten Treffer verankert.
// Die Muster prüfen nur Zeilen in Großbuchstaben, die mit dem Schlüsselwort beginnen.
const KINDS = [
  ['fuel', 'Fuel Planning', /^(FUEL( PLAN(NING)?| CALCULATION| SUMMARY)?|PLANNED FUEL|FUEL\s*\/)\b/],
  ['routing', 'Routing', /^(ROUTING|ROUTE( TO DEST(INATION)?)?|ATS ROUTE|ROUTE\s*:)\b/],
  ['times', 'Times', /^(TIMES?|SCHEDULE[D]?( TIMES)?|BLOCK TIMES?)\b/],
  ['weights', 'Weights', /^(WEIGHTS?|LOAD ?SHEET|WEIGHT AND BALANCE|MASS(ES)?)\b/],
  ['log', 'Flight Log', /^(FLIGHT LOG|FLT LOG|NAV ?LOG|ENROUTE( FLIGHT)? LOG|WAYPOINT\b.*\bAWY|AWY\b.*\bWPT)/],
  ['altn', 'Alternate', /^(ALTERNATE|ALTN (PLANNING|ROUTE|FLIGHT LOG|PLAN)|DESTINATION ALTERNATE)\b/],
  ['wind', 'Wind / Temp', /^(WIND( INFORMATION|\/TEMP| \/ TEMP|S ALOFT)?|STEP ?CLIMB|CLIMB WIND|DESCENT WIND)\b/],
  ['perf', 'Performance', /^(TAKE ?-?OFF PERF(ORMANCE)?|T\/O PERF|LANDING PERF(ORMANCE)?|RUNWAY ANALYSIS|TLR)\b/],
  ['wx', 'Weather', /^(WEATHER|WX\b|AIRPORT W(EATHER|X)|DEPARTURE W(EATHER|X)|METAR\b|TAF\b|SIGMET)/],
  ['notam', 'NOTAM', /^((COMPANY |AIRPORT |FIR |ENROUTE )?NOTAMS?)\b/],
  ['dispatch', 'Dispatch Information', /^(DISPATCH(ER)? (INFORMATION|INFO|RELEASE|REMARKS|NOTES)|DISPATCH RELEASE)\b/],
  ['crew', 'Crew Information', /^(CREW( INFORMATION| LIST| BRIEFING)?)\b/],
  ['raim', 'RAIM', /^((GPS )?RAIM)\b/],
  ['atc', 'ATC Flight Plan', /^(\(FPL-|ATC FLIGHT ?PLAN|ICAO FLIGHT ?PLAN|ATC FPL)/]
];
// Allgemeine Überschriften wie "[ OFP ]" oder "---- DISPATCH NOTES ----"
const GENERIC = [/^\[\s*([A-Z0-9][A-Z0-9 \/&.,()-]{2,40}?)\s*\]$/, /^[-=*#]{3,}\s*([A-Z][A-Z0-9 \/&.,()-]{2,40}?)\s*[-=*#]{3,}$/];

const title = t => t.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Ofp|Atc|Etops|Notams?|Wx|Mel|Cdl|Tlr|Icao)\b/g, w => w.toUpperCase());

// Original-HTML ohne aktive Inhalte übernehmen
function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<div id="root">${html || ''}</div>`, 'text/html');
  const root = doc.getElementById('root');
  root.querySelectorAll('script,style,iframe,object,embed,link,meta,form,base').forEach(n => n.remove());
  root.querySelectorAll('*').forEach(n => {
    for (const a of [...n.attributes]) {
      const v = a.value.trim().toLowerCase();
      if (a.name.startsWith('on') || ((a.name === 'href' || a.name === 'src') && v.startsWith('javascript:'))) n.removeAttribute(a.name);
    }
    // Seitenumbrüche des Druck-OFP werden zu sichtbaren Blattgrenzen
    const st = (n.getAttribute('style') || '').toLowerCase();
    if (/page-break-(after|before)\s*:\s*always|break-(after|before)\s*:\s*page/.test(st)) {
      const br = doc.createElement('div');
      br.className = 'docv-break';
      if (/before/.test(st)) n.before(br); else n.after(br);
      if (!n.textContent.trim() && !n.querySelector('img,table')) n.remove();
    }
  });
  return root;
}

// SimBrief-Lesezeichen (Kommentare) in Anker umwandeln
function bookmarkSections(root) {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const found = [];
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const c of nodes) {
    const m = /^BKMK\/\/\/(.+?)\/\/\/(\d+)$/.exec(c.nodeValue.trim());
    if (!m) continue;
    const a = doc.createElement('span');
    a.className = 'ofp-anchor';
    a.dataset.sec = 'b' + found.length;
    c.replaceWith(a);
    found.push({ id: a.dataset.sec, label: m[1].trim(), lvl: Number(m[2]) });
  }
  // Steht das erste Lesezeichen ganz am Anfang, ersetzt es den Eintrag „OFP“ für den Kopf
  if (found.length) {
    const first = root.querySelector('.ofp-anchor');
    const before = doc.createRange();
    before.setStart(root, 0);
    before.setEndBefore(first);
    if (!before.toString().trim()) found[0].first = true;
  }
  return found;
}

// Anker vor erkannte Überschriften setzen; liefert die Liste der Abschnitte
function anchorSections(root) {
  const found = [];
  const used = new Set();
  const usedGeneric = new Set();
  const texts = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode);

  for (const node of texts) {
    const txt = node.nodeValue;
    const re = /(^|\n)([^\n]*)/g;
    const hits = [];
    let m;
    while ((m = re.exec(txt))) {
      const line = m[2].trim();
      const start = m.index + m[1].length;
      if (m[0] === '' && re.lastIndex >= txt.length) break;
      if (!line || line.length > 64 || line !== line.toUpperCase() || !/[A-Z]{2}/.test(line)) {
        if (re.lastIndex === m.index) re.lastIndex++;
        continue;
      }
      let hit = null;
      // Überschriften enthalten keine Ziffern (sonst trifft z. B. "WX PROG 2912" im Kopf); Ausnahme ATC-Flugplan
      const kind = KINDS.find(k => !used.has(k[0]) && k[2].test(line) && (k[0] === 'atc' || !/\d/.test(line)));
      if (kind) hit = { id: kind[0], label: kind[1] };
      else {
        for (const g of GENERIC) {
          const gm = line.match(g);
          if (gm && !usedGeneric.has(gm[1]) && !/^(OFP|OPERATIONAL FLIGHT PLAN)$/.test(gm[1])) {
            hit = { id: 'g' + found.length, label: title(gm[1]) };
            usedGeneric.add(gm[1]);
            break;
          }
        }
      }
      if (hit) {
        if (KINDS.some(k => k[0] === hit.id)) used.add(hit.id);
        hits.push({ ...hit, offset: start });
      }
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    // von hinten einfügen, damit die Offsets gültig bleiben
    for (const h of hits.reverse()) {
      const rest = h.offset > 0 ? node.splitText(h.offset) : node;
      const a = root.ownerDocument.createElement('span');
      a.className = 'ofp-anchor';
      a.dataset.sec = h.id;
      rest.before(a);
      found.push(h);
    }
  }
  // Reihenfolge im Dokument
  const order = [...root.querySelectorAll('.ofp-anchor')].map(a => a.dataset.sec);
  return order.map(id => found.find(f => f.id === id)).filter(Boolean);
}

export default {
  id: 'ofp',
  title: 'OFP (SimBrief)',
  icon: 'ofp',
  group: 'EFB',
  mount(page, ctx) {
    let resizeObs = null;
    let fitNow = () => {};
    window.addEventListener('resize', () => fitNow());

    const render = () => {
      const s = ofpSummary(ctx.ofp);
      const sb = ctx.settings.simbrief || {};
      const who = sb.userid ? `Pilot-ID ${esc(sb.userid)}` : sb.username ? `Username ${esc(sb.username)}` : 'nicht eingerichtet';
      const zoom = Number(localStorage.getItem(LS_ZOOM)) || 100;
      if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
      fitNow = () => {};

      const head = `
        <div class="page-head">
          <h1>OFP ${s ? `<span class="muted" style="font-weight:400">${esc(s.callsign || '')} ${esc(s.origin.icao_code || '')}–${esc(s.destination.icao_code || '')}</span>` : ''}</h1>
          ${s && s.pdfUrl ? `<button class="btn secondary small" data-a="pdf">PDF</button>` : ''}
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

      if (!s.planHtml) {
        page.innerHTML = `${head}<div class="card empty"><p>Der OFP enthält keinen Plantext (plan_html).</p></div>`;
        bindHead(s);
        return;
      }

      const root = sanitize(s.planHtml);
      // SimBrief markiert die Abschnitte selbst mit Lesezeichen-Kommentaren (<!--BKMK///Titel///Ebene-->).
      // Gibt es sie, gelten nur sie; sonst Erkennung aus dem Text.
      const bk = bookmarkSections(root);
      const secs = bk.length ? bk : anchorSections(root);
      // Fallback: Blattgrenzen als Abschnitte
      if (secs.length < 2) {
        root.querySelectorAll('.docv-break').forEach((b, i) => {
          const a = root.ownerDocument.createElement('span');
          a.className = 'ofp-anchor';
          a.dataset.sec = 'p' + (i + 2);
          b.after(a);
          secs.push({ id: 'p' + (i + 2), label: 'Seite ' + (i + 2) });
        });
      }
      const toc = bk.length && bk[0].first ? secs : [{ id: 'head', label: 'OFP' }, ...secs];

      page.innerHTML = `${head}
        <div class="docv">
          <div class="docv-main">
            <div class="docv-bar">
              <div><div class="docv-src">SimBrief</div><div class="docv-title">OFP</div></div>
              <div class="docv-zoom"><button data-z="-1" title="Verkleinern">−</button><span data-r="zoom">${zoom}%</span><button data-z="1" title="Vergrößern">+</button><button data-z="0" title="100 % = Seitenbreite">Breite</button></div>
            </div>
            <div class="docv-box">
              <div class="docv-scroll"><div class="docv-content"><span class="ofp-anchor" data-sec="head"></span></div></div>
            </div>
          </div>
          <aside class="docv-toc">
            <div class="docv-toc-title">Auf dieser Seite</div>
            ${toc.map(x => `<a href="#" class="docv-link ${x.lvl ? 'sub' : ''}" data-sec="${esc(x.id)}">${esc(x.label)}</a>`).join('')}
            <div class="docv-toc-foot">Generiert ${s.generated ? esc(s.generated.toISOString().replace('T', ' ').slice(0, 16)) + ' UTC' : '–'}</div>
          </aside>
        </div>`;
      const content = page.querySelector('.docv-content');
      while (root.firstChild) content.appendChild(root.firstChild);
      content.querySelectorAll('a[href]').forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault();
        const href = a.getAttribute('href');
        if (/^https?:/i.test(href)) ctx.api.openExternal(href);
      }));
      bindHead(s);

      const scroller = page.querySelector('.docv-scroll');
      const links = [...page.querySelectorAll('.docv-link')];
      const anchors = [...page.querySelectorAll('.ofp-anchor')];
      const topOf = el => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      links.forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault();
        const t = anchors.find(x => x.dataset.sec === a.dataset.sec);
        if (t) {
          lockUntil = Date.now() + 900;
          setActive(a.dataset.sec);
          scroller.scrollTo({ top: Math.max(0, topOf(t) - 8), behavior: 'smooth' });
        }
      }));
      const setActive = id => links.forEach(a => a.classList.toggle('active', a.dataset.sec === id));
      let lockUntil = 0;
      const onScroll = () => {
        if (Date.now() < lockUntil) return;
        const y = scroller.scrollTop + 40;
        let cur = anchors[0] ? anchors[0].dataset.sec : 'head';
        let curTop = -Infinity;
        // bei gleicher Höhe gilt der erste Anker (z. B. „OFP“ vor „Summary and Fuel“)
        for (const a of anchors) {
          const tp = topOf(a);
          if (tp <= y && tp > curTop + 2 && links.some(l => l.dataset.sec === a.dataset.sec)) { cur = a.dataset.sec; curTop = tp; }
        }
        setActive(cur);
      };
      scroller.addEventListener('scroll', onScroll, { passive: true });
      onScroll();

      // 100 % = der breiteste OFP-Text füllt den Rahmen genau aus
      const fit = () => {
        const box = page.querySelector('.docv-box');
        if (!box || !box.offsetParent) return;
        box.style.height = Math.max(320, window.innerHeight - box.getBoundingClientRect().top - 20) + 'px';
        content.style.setProperty('--ofp-zoom', 1);
        const natural = content.scrollWidth;
        const cs = getComputedStyle(scroller);
        const avail = scroller.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
        const base = natural > 0 ? Math.min(2.5, Math.max(0.5, avail / natural)) : 1;
        const z = (Number(localStorage.getItem(LS_ZOOM)) || 100) / 100;
        content.style.setProperty('--ofp-zoom', (base * z).toFixed(4));
        page.querySelector('[data-r=zoom]').textContent = Math.round(z * 100) + '%';
        onScroll();
      };
      page.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => {
        const d = Number(b.dataset.z);
        const v = d === 0 ? 100 : Math.min(200, Math.max(50, (Number(localStorage.getItem(LS_ZOOM)) || 100) + d * 10));
        localStorage.setItem(LS_ZOOM, v);
        fit();
      }));
      if (resizeObs) resizeObs.disconnect();
      resizeObs = new ResizeObserver(() => fit());
      resizeObs.observe(scroller);
      fitNow = fit;
      requestAnimationFrame(fit);
    };

    const bindHead = s => {
      page.querySelector('[data-a=load]').addEventListener('click', load);
      page.querySelector('[data-a=pdf]')?.addEventListener('click', () => ctx.api.openExternal(s.pdfUrl));
      page.querySelector('[data-a=prefile]')?.addEventListener('click', () => ctx.openInPanel('vatsim-fp', s.vatsimPrefile));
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
    return { onShow: () => requestAnimationFrame(() => fitNow()) };
  }
};

export { sanitize, anchorSections, bookmarkSections };

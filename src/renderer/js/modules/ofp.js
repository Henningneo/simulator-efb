// OFP-Seite: Original-OFP von SimBrief als A4-Dokument mit Sprung-Seitenleiste

import { esc, errMsg } from '../util.js';
import { ofpSummary } from './ofp-util.js';
import { icon } from '../icons.js';

const LS_PAPER = 'efb.ofp.paper';
const LS_SIZE = 'efb.ofp.fontSize';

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
      br.className = 'a4-break';
      if (/before/.test(st)) n.before(br); else n.after(br);
      if (!n.textContent.trim() && !n.querySelector('img,table')) n.remove();
    }
  });
  return root;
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
      const kind = KINDS.find(k => !used.has(k[0]) && k[2].test(line));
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
    let onScroll = null;

    const render = () => {
      if (onScroll) { page.removeEventListener('scroll', onScroll); onScroll = null; }
      const s = ofpSummary(ctx.ofp);
      const sb = ctx.settings.simbrief || {};
      const who = sb.userid ? `Pilot-ID ${esc(sb.userid)}` : sb.username ? `Username ${esc(sb.username)}` : 'nicht eingerichtet';
      const paper = localStorage.getItem(LS_PAPER) || 'light';
      const size = Number(localStorage.getItem(LS_SIZE)) || 13;

      const head = `
        <div class="page-head">
          <h1>OFP ${s ? `<span class="muted" style="font-weight:400">${esc(s.callsign || '')} ${esc(s.origin.icao_code || '')}–${esc(s.destination.icao_code || '')}</span>` : ''}</h1>
          ${s ? `<div class="seg" data-r="paper">
              <button data-paper="light" class="seg-btn ${paper === 'light' ? 'active' : ''}">Papier hell</button>
              <button data-paper="dark" class="seg-btn ${paper === 'dark' ? 'active' : ''}">dunkel</button></div>
            <button class="btn secondary small" data-a="smaller" title="Schrift kleiner">A−</button>
            <button class="btn secondary small" data-a="bigger" title="Schrift größer">A+</button>` : ''}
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
      const secs = anchorSections(root);
      // Fallback: Blattgrenzen als Abschnitte
      if (secs.length < 2) {
        root.querySelectorAll('.a4-break').forEach((b, i) => {
          const a = root.ownerDocument.createElement('span');
          a.className = 'ofp-anchor';
          a.dataset.sec = 'p' + (i + 2);
          b.after(a);
          secs.push({ id: 'p' + (i + 2), label: 'Seite ' + (i + 2) });
        });
      }
      const toc = [{ id: 'head', label: 'Head OFP' }, ...secs];

      page.innerHTML = `${head}
        <div class="ofp-layout">
          <aside class="ofp-toc">
            <div class="ofp-toc-title">Abschnitte</div>
            ${toc.map(x => `<a href="#" class="ofp-toc-link" data-sec="${esc(x.id)}">${esc(x.label)}</a>`).join('')}
            <div class="ofp-toc-foot">Generiert<br>${s.generated ? esc(s.generated.toISOString().replace('T', ' ').slice(0, 16)) + ' UTC' : '–'}</div>
          </aside>
          <div class="a4-desk">
            <div class="a4-paper ${paper}" style="--ofp-size:${size}px"><span class="ofp-anchor" data-sec="head"></span><div class="a4-content"></div></div>
          </div>
        </div>`;
      const content = page.querySelector('.a4-content');
      while (root.firstChild) content.appendChild(root.firstChild);
      content.querySelectorAll('a[href]').forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault();
        const href = a.getAttribute('href');
        if (/^https?:/i.test(href)) ctx.api.openExternal(href);
      }));
      bindHead(s);
      layoutSheets();

      const links = [...page.querySelectorAll('.ofp-toc-link')];
      const anchors = [...page.querySelectorAll('.ofp-anchor')];
      const topOf = el => el.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
      links.forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault();
        const t = anchors.find(x => x.dataset.sec === a.dataset.sec);
        if (t) page.scrollTo({ top: Math.max(0, topOf(t) - 16), behavior: 'smooth' });
      }));
      const setActive = id => links.forEach(a => a.classList.toggle('active', a.dataset.sec === id));
      onScroll = () => {
        const y = page.scrollTop + 120;
        let cur = 'head';
        for (const a of anchors) if (topOf(a) <= y) cur = a.dataset.sec;
        setActive(cur);
      };
      page.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    };

    const bindHead = s => {
      page.querySelector('[data-a=load]').addEventListener('click', load);
      page.querySelector('[data-a=pdf]')?.addEventListener('click', () => ctx.api.openExternal(s.pdfUrl));
      page.querySelector('[data-a=prefile]')?.addEventListener('click', () => ctx.openInPanel('vatsim-fp', s.vatsimPrefile));
      page.querySelectorAll('[data-paper]').forEach(b => b.addEventListener('click', () => {
        localStorage.setItem(LS_PAPER, b.dataset.paper);
        render();
      }));
      const resize = d => {
        const v = Math.min(18, Math.max(10, (Number(localStorage.getItem(LS_SIZE)) || 13) + d));
        localStorage.setItem(LS_SIZE, v);
        page.querySelector('.a4-paper')?.style.setProperty('--ofp-size', v + 'px');
        layoutSheets();
      };
      page.querySelector('[data-a=smaller]')?.addEventListener('click', () => resize(-1));
      page.querySelector('[data-a=bigger]')?.addEventListener('click', () => resize(1));
    };

    // Jedes Blatt mindestens so hoch wie A4 hochkant (297 mm bei 210 mm Breite).
    // Die Blattgrenzen kommen aus den Seitenumbrüchen des SimBrief-OFP.
    const layoutSheets = () => {
      const paper = page.querySelector('.a4-paper');
      if (!paper || !paper.offsetWidth) return;
      const mm = paper.offsetWidth / 210;
      const sheetH = 297 * mm;
      const gapMargin = 14 * mm;
      const breaks = [...paper.querySelectorAll('.a4-break')];
      breaks.forEach(b => (b.style.marginTop = gapMargin + 'px'));
      paper.style.paddingBottom = '';
      let segStart = paper.getBoundingClientRect().top;
      for (const b of breaks) {
        const r = b.getBoundingClientRect();
        const h = r.top - segStart; // Blatt reicht bis zur Lücke
        if (h < sheetH) b.style.marginTop = gapMargin + (sheetH - h) + 'px';
        segStart = b.getBoundingClientRect().bottom;
      }
      const end = paper.getBoundingClientRect().bottom;
      if (end - segStart < sheetH) paper.style.paddingBottom = 16 * mm + (sheetH - (end - segStart)) + 'px';
    };
    new ResizeObserver(() => layoutSheets()).observe(page);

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

export { sanitize, anchorSections };

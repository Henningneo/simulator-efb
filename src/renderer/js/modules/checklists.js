// Checklisten (eingebaut + eigene JSON-Dateien im Nutzerordner)

import { esc, errMsg } from '../util.js';

const KEY = 'efb.checklists.state';

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (_) {
    return {};
  }
}

export default {
  id: 'checklists',
  title: 'Checklisten',
  icon: 'checklist',
  group: 'EFB',
  mount(page, ctx) {
    let lists = [];
    let listId = localStorage.getItem('efb.checklists.current') || null;
    let sectionIdx = 0;
    let state = loadState(); // { [listId]: { [sectionIdx]: [bool...] } }

    const save = () => localStorage.setItem(KEY, JSON.stringify(state));
    const cur = () => lists.find(l => l.id === listId) || lists[0];
    const sState = (l, i) => {
      state[skey(l)] = state[skey(l)] || {};
      state[skey(l)][i] = state[skey(l)][i] || [];
      return state[skey(l)][i];
    };
    const skey = l => l.id + (l.version ? '@' + l.version : '');
    const sectionDone = (l, i) => l.sections[i].items.every((_, k) => sState(l, i)[k]);

    const render = () => {
      const l = cur();
      if (!l) {
        page.innerHTML = '<div class="card empty">Keine Checklisten gefunden.</div>';
        return;
      }
      listId = l.id;
      if (sectionIdx >= l.sections.length) sectionIdx = 0;
      const sec = l.sections[sectionIdx];
      const st = sState(l, sectionIdx);
      const nextIdx = sec ? sec.items.findIndex((_, k) => !st[k]) : -1;

      page.innerHTML = `
        <div class="page-head">
          <h1>Checklisten</h1>
          <select class="input" data-r="list">${lists.map(x => `<option value="${esc(x.id)}">${esc(x.name)}${x.source === 'user' ? ' (eigene)' : ''}</option>`).join('')}</select>
          <button class="btn secondary small" data-a="reset-sec">Abschnitt zurücksetzen</button>
          <button class="btn secondary small" data-a="reset-all">Alle zurücksetzen</button>
          <button class="btn secondary small" data-a="folder">Eigene Checklisten …</button>
        </div>
        ${l.error ? `<div class="card"><p class="error">${esc(l.error)}</p></div>` : ''}
        ${l.disclaimer ? `<p class="hint">${esc(l.disclaimer)}</p>` : ''}
        <div class="cl-layout">
        <nav class="cl-side">
          ${l.sections.map((s, i) => {
            const done = sectionDone(l, i);
            const cnt = sState(l, i).filter(Boolean).length;
            const head = s.style === 'alt' && (i === 0 || l.sections[i - 1].style !== 'alt') ? '<div class="cl-side-head">Sonderverfahren</div>' : '';
            return `${head}<button class="cl-side-item ${s.style === 'alt' ? 'alt' : ''} ${i === sectionIdx ? 'active' : ''} ${done ? 'done' : ''}" data-sec="${i}">
              <span class="cl-side-dot">${done ? '&#10003;' : s.style === 'alt' ? '!' : i + 1}</span>
              <span class="cl-side-title">${esc(s.title.replace(/^<<\s*|\s*>>$/g, ''))}</span>
              <span class="cl-side-cnt">${cnt}/${s.items.length}</span></button>`;
          }).join('')}
        </nav>
        <div class="cl-main">
        ${sec ? `<div class="card accent cl-card ${sec.style === 'alt' ? 'alt' : ''}">
          <h2 class="cl-title">${esc(sec.title)}</h2>
          ${sec.items.map((it, k) => `
            <div class="cl-item ${st[k] ? 'checked' : ''} ${k === nextIdx ? 'next' : ''}" data-item="${k}">
              <span class="chk">${st[k] ? '&#10003;' : ''}</span>
              <span class="cl-ch">${esc(it.c)}${it.n ? `<span class="cl-note">${esc(it.n)}</span>` : ''}${Array.isArray(it.memo) ? `<span class="cl-memo">${it.memo.map(esc).join('<br>')}</span>` : ''}</span>
              <span class="cl-resp">${esc(it.r || '')}</span>
            </div>`).join('')}
          ${nextIdx === -1 ? `<div class="cl-complete-wrap">
              <button class="btn cl-complete" data-a="next-sec">${esc(sec.title)} – Checklist complete</button>
              ${sectionIdx < l.sections.length - 1 ? `<div class="hint">weiter mit ${esc(l.sections[sectionIdx + 1].title)}</div>` : '<div class="hint">Letzter Abschnitt</div>'}
            </div>` : ''}
          ${Array.isArray(sec.notes) && sec.notes.length ? `<ol class="cl-notes">${sec.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ol>` : ''}
        </div>
        <p class="hint">Tipp: Leertaste hakt den nächsten Punkt ab, Rücktaste nimmt den letzten zurück.</p>` : ''}
        </div></div>`;

      const sel = page.querySelector('[data-r=list]');
      sel.value = l.id;
      sel.addEventListener('change', () => {
        listId = sel.value;
        sectionIdx = 0;
        localStorage.setItem('efb.checklists.current', listId);
        render();
      });
      page.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => {
        sectionIdx = Number(b.dataset.sec);
        render();
      }));
      page.querySelectorAll('[data-item]').forEach(row => row.addEventListener('click', () => {
        const k = Number(row.dataset.item);
        st[k] = !st[k];
        save();
        render();
      }));
      page.querySelector('[data-a=reset-sec]').addEventListener('click', () => {
        state[skey(l)][sectionIdx] = [];
        save();
        render();
      });
      page.querySelector('[data-a=reset-all]').addEventListener('click', () => {
        state[skey(l)] = {};
        sectionIdx = 0;
        save();
        render();
      });
      page.querySelector('[data-a=folder]').addEventListener('click', () => ctx.api.openUserFolder('checklists'));
      page.querySelector('[data-a=next-sec]')?.addEventListener('click', () => {
        if (sectionIdx < l.sections.length - 1) sectionIdx++;
        else ctx.toast('Alle Checklisten abgeschlossen.');
        render();
      });
    };

    const onKey = e => {
      if (page.classList.contains('inactive')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const l = cur();
      if (!l || !l.sections[sectionIdx]) return;
      const st = sState(l, sectionIdx);
      const items = l.sections[sectionIdx].items;
      if (e.code === 'Space') {
        e.preventDefault();
        const n = items.findIndex((_, k) => !st[k]);
        if (n >= 0) st[n] = true;
        else if (sectionIdx < l.sections.length - 1) sectionIdx++;
        save();
        render();
      } else if (e.code === 'Backspace') {
        e.preventDefault();
        for (let k = items.length - 1; k >= 0; k--) if (st[k]) { st[k] = false; break; }
        save();
        render();
      }
    };
    document.addEventListener('keydown', onKey);

    const load = async () => {
      try {
        lists = await ctx.api.listChecklists();
      } catch (e) {
        lists = [];
        ctx.toast(errMsg(e), true);
      }
      render();
    };
    load();
    return { onShow: load };
  }
};

'use strict';
// Datenabrufe im Hauptprozess (keine CORS-Probleme, eigener User-Agent)
//
// Verwendete, öffentlich dokumentierte Schnittstellen:
//  - SimBrief:  https://www.simbrief.com/api/xml.fetcher.php?username=...|userid=...&json=1
//               (Navigraph Developer Docs, "Fetching a user's latest OFP data")
//  - Wetter:    aviationweather.gov, metar.vatsim.net, api.metar-taf.com (siehe weather() unten)
//  - VATSIM:    https://status.vatsim.net/status.json -> data.v3[] -> vatsim-data.json

const { net } = require('electron');

const UA = 'SimEFB/0.1 (private flight simulation EFB)';

async function getText(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await net.fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': '*/*' },
      signal: ctrl.signal
    });
    const body = await res.text();
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    const host = new URL(url).host;
    if (e && e.name === 'AbortError') throw new Error(`Zeitüberschreitung bei ${host}.`);
    throw new Error(`Keine Verbindung zu ${host} (${(e && e.message) || e}). Internetverbindung prüfen.`);
  } finally {
    clearTimeout(t);
  }
}

// ---------- SimBrief ----------
async function simbriefLatest({ username, userid }) {
  const u = String(username || '').trim();
  const id = String(userid || '').trim();
  if (!u && !id) throw new Error('Bitte SimBrief-Username oder Pilot-ID in den Einstellungen eintragen.');
  const q = id ? `userid=${encodeURIComponent(id)}` : `username=${encodeURIComponent(u)}`;
  const url = `https://www.simbrief.com/api/xml.fetcher.php?${q}&json=1`;
  const r = await getText(url, 20000);
  if (!r.ok) {
    // SimBrief antwortet bei Fehlern mit HTTP 400 und einer kurzen XML-Meldung
    const m = r.body.match(/<status>([^<]*)<\/status>/i);
    throw new Error(`SimBrief: ${m ? m[1] : 'HTTP ' + r.status}`);
  }
  try {
    return JSON.parse(r.body);
  } catch (_) {
    throw new Error('SimBrief: Antwort konnte nicht gelesen werden.');
  }
}

// ---------- Wetter ----------
function cleanIds(ids) {
  return String(ids || '')
    .toUpperCase()
    .split(/[\s,;]+/)
    .filter(s => /^[A-Z0-9]{3,4}$/.test(s))
    .slice(0, 12);
}

// Verfügbare METAR-Quellen (Stand Dez. 2026 geprüft):
//  - awc:      aviationweather.gov Data API, METAR + TAF, ohne Schlüssel
//  - vatsim:   https://metar.vatsim.net/<ICAO,ICAO>?format=json, nur METAR (das Wetter der VATSIM-Lotsen),
//              ohne Schlüssel. TAF kommt in diesem Fall von aviationweather.gov.
//  - metartaf: https://api.metar-taf.com/metar|taf?api_key=..&v=2.3&locale=..&id=.. (eigener API-Schlüssel,
//              jede Abfrage kostet ein Guthaben-Credit, daher eine Abfrage je Flughafen und TAF nur auf Wunsch)
const WX_SOURCES = {
  awc: 'aviationweather.gov (NOAA)',
  vatsim: 'VATSIM',
  metartaf: 'metar-taf.com'
};

function emptyWx(list) {
  const out = {};
  for (const id of list) out[id] = { metar: [], taf: '' };
  return out;
}

async function awcMetar(list, out) {
  const q = encodeURIComponent(list.join(','));
  const r = await getText(`https://aviationweather.gov/api/data/metar?ids=${q}&format=raw&hours=2`);
  if (!r.ok) throw new Error(`aviationweather.gov nicht erreichbar (HTTP ${r.status}).`);
  for (const line of r.body.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    const id = (line.replace(/^(METAR|SPECI)\s+/, '').split(/\s+/)[0] || '').toUpperCase();
    if (out[id]) out[id].metar.push(line);
  }
}

async function awcTaf(list, out) {
  const q = encodeURIComponent(list.join(','));
  const r = await getText(`https://aviationweather.gov/api/data/taf?ids=${q}&format=raw`);
  if (!r.ok) throw new Error(`TAF: aviationweather.gov nicht erreichbar (HTTP ${r.status}).`);
  // TAFs können mehrzeilig sein: ein neuer Block beginnt mit "TAF" oder mit
  // "<ICAO> <ddhhmm>Z", alles andere ist Fortsetzung des vorherigen Blocks.
  let current = null;
  for (const raw of r.body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const stripped = line.replace(/^TAF\s+((AMD|COR)\s+)?/, '');
    const m = stripped.match(/^([A-Z0-9]{4})\s+\d{6}Z/);
    if (/^TAF\b/.test(line) || m) {
      const id = m ? m[1] : stripped.split(/\s+/)[0];
      current = out[id] ? id : null;
      if (current) out[current].taf = line;
    } else if (current) {
      out[current].taf += '\n  ' + line;
    }
  }
}

async function vatsimMetar(list, out) {
  const r = await getText(`https://metar.vatsim.net/${list.map(encodeURIComponent).join(',')}?format=json`);
  if (!r.ok) throw new Error(`VATSIM-METAR nicht erreichbar (HTTP ${r.status}).`);
  let arr;
  try {
    arr = JSON.parse(r.body);
  } catch (_) {
    throw new Error('VATSIM-METAR: Antwort konnte nicht gelesen werden.');
  }
  for (const e of Array.isArray(arr) ? arr : []) {
    const id = String(e.id || '').toUpperCase();
    let m = String(e.metar || '').trim();
    if (!out[id] || !m) continue;
    // Die JSON-Ausgabe enthält die Station nicht immer am Anfang der Meldung
    if (!m.startsWith(id + ' ')) m = `${id} ${m}`;
    out[id].metar.push(m);
  }
}

async function metarTafCom(endpoint, id, apiKey) {
  const url = `https://api.metar-taf.com/${endpoint}?api_key=${encodeURIComponent(apiKey)}&v=2.3&locale=de-DE&id=${encodeURIComponent(id)}`;
  const r = await getText(url);
  let j = null;
  try {
    j = JSON.parse(r.body);
  } catch (_) { /* Fehlertext unten */ }
  const part = j && j[endpoint];
  if (!r.ok || !part || !part.raw) {
    const msg = (j && (j.message || j.error)) || (r.ok ? 'keine Daten' : 'HTTP ' + r.status);
    throw new Error(`metar-taf.com (${id}): ${msg}`);
  }
  return String(part.raw).replace(/\s*\n\s*/g, ' ').trim();
}

async function weather(ids, opts = {}) {
  const list = cleanIds(ids);
  if (!list.length) throw new Error('Bitte mindestens einen ICAO-Code eingeben.');
  const source = WX_SOURCES[opts.source] ? opts.source : 'vatsim';
  const wantTaf = opts.taf !== false;
  const out = emptyWx(list);
  const errors = [];

  if (source === 'metartaf') {
    const key = String(opts.apiKey || '').trim();
    if (!key) throw new Error('Für metar-taf.com bitte in den Einstellungen einen API-Schlüssel eintragen.');
    for (const id of list) {
      try {
        out[id].metar.push(await metarTafCom('metar', id, key));
      } catch (e) {
        errors.push(e.message);
      }
      if (wantTaf) {
        try {
          out[id].taf = await metarTafCom('taf', id, key);
        } catch (e) {
          errors.push(e.message);
        }
      }
    }
  } else {
    const jobs = [source === 'vatsim' ? vatsimMetar(list, out) : awcMetar(list, out)];
    if (wantTaf) jobs.push(awcTaf(list, out));
    const res = await Promise.allSettled(jobs);
    res.forEach(r => r.status === 'rejected' && errors.push(r.reason.message));
    if (res[0].status === 'rejected' && (!wantTaf || res[1].status === 'rejected')) throw new Error(errors.join(' '));
  }

  if (source === 'metartaf' && errors.length && list.every(id => !out[id].metar.length && !out[id].taf)) {
    throw new Error(errors[0]);
  }
  return {
    source,
    sourceName: WX_SOURCES[source],
    tafSourceName: source === 'metartaf' ? WX_SOURCES.metartaf : WX_SOURCES.awc,
    errors,
    stations: out
  };
}

// ---------- VATSIM ----------
let vatsimCache = { at: 0, data: null, url: null };

async function vatsimData() {
  const now = Date.now();
  if (vatsimCache.data && now - vatsimCache.at < 15000) return vatsimCache.data;
  if (!vatsimCache.url) {
    const s = await getText('https://status.vatsim.net/status.json');
    if (!s.ok) throw new Error('VATSIM-Status nicht erreichbar.');
    const status = JSON.parse(s.body);
    const urls = (status.data && status.data.v3) || [];
    if (!urls.length) throw new Error('VATSIM-Status enthält keine Datenquelle.');
    vatsimCache.url = urls[Math.floor(Math.random() * urls.length)];
  }
  const r = await getText(vatsimCache.url, 20000);
  if (!r.ok) {
    vatsimCache.url = null;
    throw new Error('VATSIM-Datenfeed nicht erreichbar.');
  }
  vatsimCache = { ...vatsimCache, at: now, data: JSON.parse(r.body) };
  return vatsimCache.data;
}

async function vatsimLookup({ callsign, cid, airports }) {
  const d = await vatsimData();
  const cs = String(callsign || '').trim().toUpperCase();
  const id = String(cid || '').trim();
  const aps = cleanIds(airports);

  const pilots = d.pilots || [];
  const prefiles = d.prefiles || [];
  const me =
    pilots.find(p => (id && String(p.cid) === id) || (cs && p.callsign === cs)) || null;
  const prefile =
    !me ? prefiles.find(p => (id && String(p.cid) === id) || (cs && p.callsign === cs)) || null : null;

  const atc = {};
  for (const ap of aps) {
    // Flughafenpositionen beginnen in der Regel mit dem ICAO-Code (EDDF_TWR, EDDF_ATIS).
    // Center-/Radarpositionen (z. B. EDGG_CTR) werden so bewusst nicht erfasst.
    const match = c => c.callsign && c.callsign.toUpperCase().startsWith(ap + '_');
    atc[ap] = {
      controllers: (d.controllers || [])
        .filter(c => match(c) && c.facility > 0)
        .map(c => ({ callsign: c.callsign, frequency: c.frequency, name: c.name, facility: c.facility, text: c.text_atis || [] })),
      atis: (d.atis || [])
        .filter(match)
        .map(c => ({ callsign: c.callsign, frequency: c.frequency, code: c.atis_code, text: c.text_atis || [], updated: c.last_updated, logon: c.logon_time }))
    };
  }

  return {
    updated: d.general && d.general.update_timestamp,
    connectedClients: d.general && d.general.connected_clients,
    me,
    prefile,
    atc
  };
}

module.exports = { simbriefLatest, weather, vatsimLookup, WX_SOURCES };

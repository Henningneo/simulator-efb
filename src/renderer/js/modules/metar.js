// Vereinfachter METAR-Decoder (für die Anzeige, ersetzt keine offizielle Auswertung)

export function parseMetar(raw) {
  const tokens = String(raw || '').replace(/=$/, '').split(/\s+/);
  const r = { raw, wind: null, visibility: null, clouds: [], temp: null, dew: null, qnh: null, weather: [], category: null };
  let i = 0;
  if (/^(METAR|SPECI)$/.test(tokens[i])) i++;
  r.station = tokens[i++];
  if (/^\d{6}Z$/.test(tokens[i])) r.time = tokens[i++];

  for (; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'RMK' || t === 'TEMPO' || t === 'BECMG' || t === 'NOSIG') break;
    let m;
    if ((m = t.match(/^(\d{3}|VRB)(\d{2,3})(G(\d{2,3}))?(KT|MPS)$/))) {
      const f = m[5] === 'MPS' ? 1.944 : 1;
      r.wind = { dir: m[1] === 'VRB' ? null : Number(m[1]), vrb: m[1] === 'VRB', speed: Math.round(Number(m[2]) * f), gust: m[4] ? Math.round(Number(m[4]) * f) : null };
    } else if (t === 'CAVOK') {
      r.visibility = 10000;
      r.cavok = true;
    } else if ((m = t.match(/^(\d{4})(NDV)?$/)) && r.visibility == null) {
      r.visibility = Number(m[1]);
    } else if ((m = t.match(/^M?(\d+)?(?:(\d)\/(\d))?SM$/)) && (m[1] || m[2])) {
      const sm = (m[1] ? Number(m[1]) : 0) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
      r.visibility = Math.round(sm * 1609);
    } else if ((m = t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3})(CB|TCU)?$/))) {
      r.clouds.push({ cover: m[1], base: Number(m[2]) * 100, type: m[3] || '' });
    } else if ((m = t.match(/^(M?\d{2})\/(M?\d{2})?$/))) {
      r.temp = Number(m[1].replace('M', '-'));
      r.dew = m[2] ? Number(m[2].replace('M', '-')) : null;
    } else if ((m = t.match(/^Q(\d{4})$/))) {
      r.qnh = Number(m[1]);
    } else if ((m = t.match(/^A(\d{4})$/))) {
      r.altimeterInHg = Number(m[1]) / 100;
      r.qnh = Math.round(r.altimeterInHg * 33.8639);
    } else if (/^(\+|-|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)+$/.test(t)) {
      r.weather.push(t);
    }
  }

  // Flugkategorie nach FAA-Definition (Ceiling = niedrigste BKN/OVC/VV)
  const ceil = r.clouds.filter(c => ['BKN', 'OVC', 'VV'].includes(c.cover)).map(c => c.base);
  const ceiling = ceil.length ? Math.min(...ceil) : Infinity;
  const visSm = r.visibility != null ? r.visibility / 1609 : Infinity;
  if (r.visibility != null || ceil.length || r.cavok) {
    if (ceiling < 500 || visSm < 1) r.category = 'LIFR';
    else if (ceiling < 1000 || visSm < 3) r.category = 'IFR';
    else if (ceiling <= 3000 || visSm <= 5) r.category = 'MVFR';
    else r.category = 'VFR';
  }
  r.ceiling = ceiling === Infinity ? null : ceiling;

  const parts = [];
  if (r.wind) parts.push(`Wind ${r.wind.vrb ? 'variabel' : String(r.wind.dir).padStart(3, '0') + '°'} ${r.wind.speed} kt${r.wind.gust ? ' Böen ' + r.wind.gust + ' kt' : ''}`);
  if (r.cavok) parts.push('CAVOK');
  else if (r.visibility != null) parts.push(`Sicht ${r.visibility >= 9999 ? '10 km+' : r.visibility + ' m'}`);
  if (r.ceiling != null) parts.push(`Ceiling ${r.ceiling} ft`);
  if (r.temp != null) parts.push(`${r.temp}/${r.dew ?? '–'} °C`);
  if (r.qnh) parts.push(`QNH ${r.qnh} hPa${r.altimeterInHg ? ' (' + r.altimeterInHg.toFixed(2) + ' inHg)' : ' (' + (r.qnh / 33.8639).toFixed(2) + ' inHg)'}`);
  if (r.weather.length) parts.push(r.weather.join(' '));
  r.summary = parts.join(' · ');
  return r;
}

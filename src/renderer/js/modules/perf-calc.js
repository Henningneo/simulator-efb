// Start- und Landeleistung – vereinfachtes physikalisches Modell für die Flugsimulation.
//
// Methode (öffentlich dokumentierte Definitionen, eigene Umsetzung):
//  - Atmosphäre: ICAO-Standardatmosphäre; Druckhöhe aus Platzhöhe und QNH (27,3 ft/hPa).
//  - Geschwindigkeiten: VS1g aus CLmax; V2 ≥ 1,13 VS1g und ≥ 1,10 VMCA (CS 25.107);
//    VR ≥ 1,05 VMCA; V1 zwischen VMCG und VR (CS 25.107). VLS (Landung) = 1,23 VS1g;
//    VAPP = VLS + max(5 kt, 1/3 Gegenwind), höchstens +15 kt (Airbus-Praxis).
//  - Start (CS 25.109/25.111/25.113): numerische Integration der Bewegungsgleichung am Boden
//    (Schub mit Geschwindigkeits- und Höhenabfall, Luftwiderstand, Rollreibung, Bahnneigung, Wind).
//    TOD = max(1,15 × Startstrecke alle Triebwerke, Startstrecke mit Triebwerksausfall bei VEF bis 35 ft
//    bzw. 15 ft auf nasser Bahn). ASD = Beschleunigen bis V1 + 2 s bei V1 + Abbremsen, ohne Umkehrschub.
//    V1 wird so gewählt, dass TOD(OEI) und ASD möglichst gleich sind (Balanced Field).
//  - FLEX (Assumed Temperature): höchste angenommene Temperatur, bei der alle Strecken noch passen;
//    Schubreduktion höchstens 25 % (FAA AC 25-13), nicht auf kontaminierter Bahn.
//  - Landung: Operational Landing Distance nach TALPA/EASA: Luftstrecke 7 s bei Anfluggeschwindigkeit
//    über Grund, 4 % Fahrtabbau bis zum Aufsetzen, dann Bremsen (Autobrake-Sollverzögerung oder
//    Reibungsgrenze der Bahn). Sicherheitszuschlag im Flug 15 %; Vorgabe für die Flugplanung (Dispatch):
//    trocken Landestrecke / 0,6, nass zusätzlich +15 %.
//
// Nicht enthalten: Steiggradienten- und Hindernisgrenzen, Reifen- und Bremsenergiegrenzen,
// MEL/CDL, Schwerpunkt. Ergebnisse sind Näherungen und NICHT für den realen Flugbetrieb geeignet.

import { WING_AREA, CLMAX, CLMAX_DS_BONUS, aircraftById } from './perf-data.js';

const G = 9.80665;
const KT = 0.514444; // m/s je kt
const FT = 0.3048;

// Bahnzustände: Rollreibung beim Beschleunigen, Zusatzwiderstand durch Kontaminant (m/s² bei 0 kt,
// sinkt mit der Geschwindigkeit), maximal nutzbare Bremsreibung (µ), RWYCC.
export const RWY_CONDITIONS = [
  { id: 'dry', name: 'Trocken (RWYCC 6)', rwycc: 6, mu: 0.42, roll: 0.02, contamDrag: 0, wet: false, contaminated: false },
  { id: 'wet', name: 'Nass (RWYCC 5)', rwycc: 5, mu: 0.22, roll: 0.02, contamDrag: 0, wet: true, contaminated: false },
  { id: 'snow', name: 'Kompakter Schnee (RWYCC 4)', rwycc: 4, mu: 0.17, roll: 0.025, contamDrag: 0, wet: true, contaminated: true },
  { id: 'slush', name: 'Schneematsch/Wasser bis 13 mm (RWYCC 3)', rwycc: 3, mu: 0.13, roll: 0.025, contamDrag: 0.35, wet: true, contaminated: true },
  { id: 'water', name: 'Stehendes Wasser/Matsch > 3 mm (RWYCC 2)', rwycc: 2, mu: 0.10, roll: 0.025, contamDrag: 0.5, wet: true, contaminated: true },
  { id: 'ice', name: 'Eis (RWYCC 1)', rwycc: 1, mu: 0.06, roll: 0.02, contamDrag: 0, wet: true, contaminated: true }
];

// Airbus-Autobrake-Sollverzögerungen (A320-Familie): LO 1,7 m/s², MED 3,0 m/s²; MAX = volle Bremsung
export const AUTOBRAKE = [
  { id: 'LO', name: 'LO', decel: 1.7 },
  { id: 'MED', name: 'MED', decel: 3.0 },
  { id: 'MAX', name: 'Maximal (manuell)', decel: 99 }
];

export function rwyCond(id) {
  return RWY_CONDITIONS.find(r => r.id === id) || RWY_CONDITIONS[0];
}

// ---------- Atmosphäre ----------
export function atmosphere(elevFt, qnh, oat) {
  const pa = elevFt + (1013.25 - qnh) * 27.3;
  const p = 101325 * Math.pow(1 - 6.8756e-6 * pa, 5.2559);
  const isa = 15 - 1.98 * pa / 1000;
  const rho = p / (287.05 * (oat + 273.15));
  return { pa, p, delta: p / 101325, isa, isaDev: oat - isa, rho, sigma: rho / 1.225 };
}

export function windComponents(rwyHdg, wdir, wspd) {
  if (!wspd) return { head: 0, cross: 0 };
  const a = (wdir - rwyHdg) * Math.PI / 180;
  return { head: wspd * Math.cos(a), cross: wspd * Math.sin(a) };
}

// Zum Rechnen: Gegenwind nur zu 50 %, Rückenwind zu 150 % (CS 25.105(d))
const factoredWind = hw => (hw >= 0 ? 0.5 * hw : 1.5 * hw);

function vs1g(massKg, rho0, cl) {
  // Kalibrierte Fahrt (Meereshöhe-Dichte), daher rho0 = 1.225
  return Math.sqrt(2 * massKg * G / (rho0 * WING_AREA * cl)) / KT;
}

function clmax(ac, phase, conf) {
  return CLMAX[phase][conf] + (ac.doubleSlotted ? CLMAX_DS_BONUS : 0);
}

// Statischer Schub je Triebwerk (N) bei Druckhöhe und Temperatur.
// Flat-Rating bis ISA+15; darüber Abfall um 0,63 % je °C (Näherung: 25 % Reduktion bei ISA+55,
// der üblichen höchsten FLEX-Temperatur der A320-Familie).
function staticThrust(ac, atm, tempC) {
  const tFlat = atm.isa + 15;
  const tempFactor = tempC > tFlat ? Math.max(0.4, 1 - 0.0063 * (tempC - tFlat)) : 1;
  return ac.thrustN * Math.pow(atm.delta, 0.8) * tempFactor;
}

const thrustAt = (t0, tasKt) => t0 * (1 - 0.0014 * tasKt); // Abfall mit der Geschwindigkeit

// ---------- Start ----------

// Integration am Boden von v0 bis vEnd (Fahrt, kt CAS). Liefert Strecke (m) und Zeit (s).
function groundRun({ mass, atm, t0Each, engines, cond, slopePct, headwind, vStart, vEnd, decel = null, dt = 0.05 }) {
  const sqrtSig = Math.sqrt(atm.sigma);
  const cd = 0.085, cl = 0.45; // Boden-Widerstands-/Auftriebsbeiwert mit Klappen und Fahrwerk (Näherung)
  const slope = (slopePct || 0) / 100;
  let vTas = (vStart / sqrtSig) * KT; // m/s Luft
  const vEndTas = (vEnd / sqrtSig) * KT;
  const hw = headwind * KT;
  let gs = Math.max(0, vTas - hw);
  let dist = 0, time = 0;
  const W = mass * G;
  for (let i = 0; i < 20000; i++) {
    if (decel ? gs <= 0 : vTas >= vEndTas) break;
    const q = 0.5 * atm.rho * vTas * vTas;
    const D = q * WING_AREA * cd;
    const L = q * WING_AREA * cl;
    const N = Math.max(0, W - L);
    let a;
    if (decel) {
      // decel: { mu (Reibungsgrenze), target (m/s², Autobrake), reverse (N) }
      // Höchstmögliche Verzögerung: Reibungsgrenze der Bremsen + Luftwiderstand + Umkehrschub + Kontaminant.
      // Autobrake regelt auf eine Soll-Gesamtverzögerung, sofern die Bahn sie hergibt.
      const avail = decel.mu * N / mass + D / mass + (decel.reverse || 0) / mass + (cond.contamDrag || 0) * Math.max(0, 1 - vTas / 60);
      a = -Math.min(avail, decel.target ?? Infinity) - G * slope;
    } else {
      const T = engines * thrustAt(t0Each, vTas / KT);
      const contam = (cond.contamDrag || 0) * mass * Math.max(0, 1 - vTas / 60); // Verdrängungswiderstand
      a = (T - D - cond.roll * N - contam) / mass - G * slope;
      if (a <= 0.05) return { dist: Infinity, time: Infinity };
    }
    vTas += a * dt;
    gs = Math.max(0, vTas - hw);
    dist += gs * dt;
    time += dt;
  }
  return { dist, time };
}

// Luftstrecke von VLOF bis Schirmhöhe (35 ft bzw. 15 ft): Näherung über mittleren Steigwinkel
function airborne(screenFt, gsMs, climbGradient) {
  const rotateDist = gsMs * 3.0; // ca. 3 s Rotation bis Abheben
  return rotateDist + (screenFt * FT) / Math.max(0.01, climbGradient);
}

function takeoffDistances(p, speeds, t0Each) {
  const { mass, atm, cond, slopePct, windCalc } = p;
  const base = { mass, atm, t0Each, cond, slopePct, headwind: windCalc };
  const tasFactor = 1 / Math.sqrt(atm.sigma);
  const gsAt = v => Math.max(0, v * tasFactor - windCalc) * KT;

  // Alle Triebwerke
  const aeo = groundRun({ ...base, engines: 2, vStart: 0, vEnd: speeds.vr });
  const torAeo = aeo.dist + airborne(17.5, gsAt(speeds.vr + 5), 0.09);
  const todAeo = aeo.dist + airborne(35, gsAt(speeds.v2 + 10), 0.09);

  // Triebwerksausfall bei VEF (1 s vor V1)
  const vef = speeds.v1 - 2;
  const toVef = groundRun({ ...base, engines: 2, vStart: 0, vEnd: vef });
  const vefToVr = groundRun({ ...base, engines: 1, vStart: vef, vEnd: speeds.vr });
  const screen = cond.wet ? 15 : 35;
  const oeiGrad = 0.03; // ca. 3 % Steiggradient mit einem Triebwerk bis zur Schirmhöhe
  const groundOei = toVef.dist + vefToVr.dist;
  const todOei = groundOei + airborne(screen, gsAt(speeds.v2), oeiGrad);
  const torOei = groundOei + airborne(screen / 2, gsAt(speeds.v2), oeiGrad);

  // Startabbruch: beschleunigen bis V1, 2 s bei V1, Vollbremsung ohne Umkehrschub
  const toV1 = groundRun({ ...base, engines: 2, vStart: 0, vEnd: speeds.v1 });
  const reaction = gsAt(speeds.v1) * 2;
  const stop = groundRun({ ...base, engines: 0, vStart: speeds.v1, vEnd: 0, decel: { mu: cond.mu * 0.9 } });
  const asd = toV1.dist + reaction + stop.dist;

  return {
    tor: Math.max(torAeo * 1.15, torOei),
    tod: Math.max(todAeo * 1.15, todOei),
    asd,
    todAeo, todOei, torAeo,
    v1Dist: toV1.dist, vrDist: aeo.dist
  };
}

function takeoffSpeeds(ac, mass, conf, v1) {
  const vs = vs1g(mass, 1.225, clmax(ac, 'takeoff', conf));
  const v2 = Math.max(1.13 * vs, 1.10 * ac.vmca);
  const vr = Math.max(v2 - 4, 1.05 * ac.vmca);
  return { vs, v2: Math.round(v2), vr: Math.round(vr), v1: Math.round(v1 ?? vr) };
}

// Bester V1 (Balanced Field) zwischen VMCG und VR
function balance(ac, p, conf, t0Each) {
  const s = takeoffSpeeds(ac, p.mass, conf);
  let best = null;
  for (let v1 = Math.ceil(ac.vmcg); v1 <= s.vr; v1++) {
    const d = takeoffDistances(p, { ...s, v1 }, t0Each);
    const ok = d.tor <= p.tora && d.tod <= p.toda && d.asd <= p.asda;
    const score = Math.max(d.tod / p.toda, d.asd / p.asda, d.tor / p.tora);
    if (!best || (ok && !best.ok) || (ok === best.ok && score < best.score)) best = { ok, score, v1, d };
  }
  return { speeds: { ...s, v1: best.v1 }, dist: best.d, ok: best.ok, margin: best.score };
}

export function calcTakeoff(inp) {
  const ac = aircraftById(inp.aircraft);
  const cond = rwyCond(inp.rwyCond);
  const atm = atmosphere(inp.elev, inp.qnh, inp.oat);
  const wind = windComponents(inp.rwyHdg, inp.wdir, inp.wspd);
  const tora = inp.tora;
  const p = {
    mass: inp.tow, atm, cond, slopePct: inp.slope || 0,
    windCalc: factoredWind(wind.head),
    tora, toda: inp.toda || tora, asda: inp.asda || tora
  };
  const warnings = [];
  if (inp.tow > ac.mtow) warnings.push(`TOW über MTOW (${ac.mtow.toLocaleString('de-DE')} kg).`);
  if (wind.head < -15) warnings.push('Rückenwind über 15 kt (übliche Grenze der A320-Familie).');
  if (Math.abs(wind.cross) > 38) warnings.push('Seitenwind über dem demonstrierten Wert von 38 kt (Böen 45 kt).');

  // Abzüge für Zapfluft (Näherung): Packs ON -2 %, Triebwerks-Enteisung -1 %, Flügelenteisung -2 %
  const bleed = 1 - (inp.packs ? 0.02 : 0) - (inp.antiIce === 'eng' ? 0.01 : inp.antiIce === 'engwing' ? 0.03 : 0);
  const toga = staticThrust(ac, atm, inp.oat) * bleed;

  // Konfiguration: automatisch die kürzeste Strecke, sonst vorgegeben
  const confs = inp.conf === 'auto' ? ['1+F', '2', '3'] : [inp.conf];
  let togaRes = null;
  for (const c of confs) {
    const r = balance(ac, p, c, toga);
    r.conf = c;
    if (!togaRes || r.margin < togaRes.margin) togaRes = r;
  }
  const conf = togaRes.conf;

  const result = {
    ac, cond, atm, wind, conf, warnings,
    toga: { ...togaRes, thrust: toga },
    flex: null,
    limits: { tora: p.tora, toda: p.toda, asda: p.asda }
  };
  if (!togaRes.ok) {
    result.possible = false;
    return result;
  }
  result.possible = true;

  // FLEX: höchste angenommene Temperatur, die noch passt (bei "auto" die Klappenstellung mit der
  // höchsten FLEX-Temperatur, bei Gleichstand die kleinere Klappenstellung)
  if (inp.thrust === 'flex' && !cond.contaminated) {
    const tFlatMin = Math.max(inp.oat + 1, Math.ceil(atm.isa + 15));
    let flex = null;
    for (const c of confs) {
      for (let t = Math.min(75, Math.round(atm.isa + 55)); t >= tFlatMin; t--) {
        if (flex && t <= flex.temp) break;
        const thr = staticThrust(ac, atm, t) * bleed;
        if (thr < 0.75 * toga) continue; // höchstens 25 % Schubreduktion
        const r = balance(ac, p, c, thr);
        if (r.ok) {
          flex = { temp: t, ...r, conf: c, thrust: thr, reduction: 1 - thr / toga };
          break;
        }
      }
    }
    result.flex = flex;
    if (flex) result.conf = flex.conf;
  } else if (inp.thrust === 'flex' && cond.contaminated) {
    warnings.push('FLEX ist auf kontaminierter Bahn nicht zulässig – Berechnung mit TOGA.');
  }
  return result;
}

// ---------- Landung ----------
export function calcLanding(inp) {
  const ac = aircraftById(inp.aircraft);
  const cond = rwyCond(inp.rwyCond);
  const atm = atmosphere(inp.elev, inp.qnh, inp.oat);
  const wind = windComponents(inp.rwyHdg, inp.wdir, inp.wspd);
  const warnings = [];
  if (inp.lw > ac.mlw) warnings.push(`LW über MLW (${ac.mlw.toLocaleString('de-DE')} kg) – Overweight Landing.`);
  if (wind.head < -10) warnings.push('Rückenwind über 10 kt (übliche Landegrenze der A320-Familie).');
  if (Math.abs(wind.cross) > 38) warnings.push('Seitenwind über dem demonstrierten Wert von 38 kt.');

  const vs = vs1g(inp.lw, 1.225, clmax(ac, 'landing', inp.conf));
  const vls = 1.23 * vs;
  const appCorr = Math.min(15, Math.max(5, Math.max(0, wind.head) / 3));
  const vapp = inp.vapp > 0 ? inp.vapp : Math.round(vls + appCorr);

  const tasFactor = 1 / Math.sqrt(atm.sigma);
  const hwCalc = factoredWind(wind.head);
  const gsApp = Math.max(0, vapp * tasFactor - hwCalc) * KT;
  // Luftstrecke: 7 s mit Fahrtabbau um 4 % (Mittel 98 %); Autoland etwas länger (+1 s)
  const airDist = gsApp * 0.98 * (7 + (inp.autoland ? 1 : 0));
  const vTd = 0.96 * vapp;

  const ab = AUTOBRAKE.find(a => a.id === inp.autobrake) || AUTOBRAKE[2];
  const revN = inp.reverse ? 0.12 * ac.thrustN * 2 * 0.5 : 0; // Umkehrschub (Leerlauf/Max gemittelt, Näherung)
  // Übergang Aufsetzen → volle Verzögerung (Spoiler, Autobrake-Einsatz): ca. 1,5 s mit Aufsetzgeschwindigkeit
  const transition = Math.max(0, vTd * tasFactor - hwCalc) * KT * 1.5;
  const decel = {
    mu: cond.mu,
    target: ab.decel,
    // Bei Autobrake LO/MED gleicht die Bremse den Umkehrschub aus (Sollverzögerung bleibt gleich);
    // er verkürzt die Strecke nur, wenn die Reibung begrenzt oder manuell maximal gebremst wird.
    reverse: 0
  };
  if (inp.reverse) decel.reverse = revN;
  const frictionLimited = cond.mu * G < ab.decel;

  const roll = groundRun({
    mass: inp.lw, atm, t0Each: 0, engines: 0, cond, slopePct: inp.slope || 0,
    headwind: hwCalc, vStart: vTd, vEnd: 0, decel
  });
  const old = airDist + transition + roll.dist;
  const fold = old * 1.15;

  // Dispatch-Vorgabe (zertifizierte Strecke mit Maximalbremsung, ohne Umkehrschub, Gegenwind 50 %)
  const rollMax = groundRun({
    mass: inp.lw, atm, t0Each: 0, engines: 0, cond: rwyCond('dry'), slopePct: 0,
    headwind: hwCalc, vStart: vTd, vEnd: 0, decel: { mu: rwyCond('dry').mu }
  });
  // Zertifizierte Luftstrecke (Flugerprobung, 50 ft bei ca. 3°) kürzer als die operationelle: ca. 300 m
  const aldAir = 50 * FT / Math.tan(3 * Math.PI / 180) * (gsApp / (vapp * KT || 1)) + gsApp * 0.5;
  const aldDry = aldAir + transition / 2 + rollMax.dist;
  const dispatch = cond.contaminated ? null : aldDry / 0.6 * (cond.wet ? 1.15 : 1);

  return {
    ac, cond, atm, wind, warnings,
    vs, vls: Math.round(vls), vapp, appCorr,
    airDist, transition, rollDist: roll.dist, old, fold, aldDry, dispatch,
    lda: inp.lda, frictionLimited,
    ok: fold <= inp.lda,
    margin: inp.lda - fold
  };
}

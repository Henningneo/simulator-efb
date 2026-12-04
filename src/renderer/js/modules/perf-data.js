// Flugzeugdaten für den Performance-Rechner (A320-Familie)
//
// Herkunft der Werte:
//  - Gewichte (MTOW, MLW, MZFW): höchste Gewichtsvariante laut Airbus "Aircraft Characteristics –
//    Airport and Maintenance Planning" (AC A319/A320/A321, Ausgaben 2023/2024, Kapitel 2-1-1).
//  - Flügelfläche 122,6 m² (gleicher Flügel bei A319/A320/A321).
//  - Statischer Startschub je Triebwerk: EASA-Musterzulassungen (TCDS) der CFM56-5B bzw. LEAP-1A,
//    jeweils eine typische Schubvariante des Musters.
//  - CLmax je Klappenstellung, VMCG/VMCA, Widerstands- und Reibwerte: NÄHERUNGEN. Airbus veröffentlicht
//    diese Daten nicht; sie sind so abgestimmt, dass V-Speeds und Strecken in der Größenordnung typischer
//    Simulator-Werte liegen. Nur für die Flugsimulation.

export const AIRCRAFT = [
  {
    id: 'A319', name: 'A319ceo (CFM56-5B6)', mtow: 76500, mlw: 62500, mzfw: 58500,
    thrustN: 104500, vmcg: 104, vmca: 108, wv: 'WV010'
  },
  {
    id: 'A320', name: 'A320ceo (CFM56-5B4)', mtow: 78000, mlw: 66000, mzfw: 62500,
    thrustN: 117900, vmcg: 107, vmca: 111, wv: 'WV017'
  },
  {
    id: 'A321', name: 'A321ceo (CFM56-5B3)', mtow: 93500, mlw: 77800, mzfw: 73800,
    thrustN: 142300, vmcg: 112, vmca: 115, wv: 'WV011', doubleSlotted: true
  },
  {
    id: 'A19N', name: 'A319neo (LEAP-1A24)', mtow: 78200, mlw: 63900, mzfw: 53800,
    thrustN: 106800, vmcg: 104, vmca: 108, wv: 'WV120 (ACJ)'
  },
  {
    id: 'A20N', name: 'A320neo (LEAP-1A26)', mtow: 79000, mlw: 67400, mzfw: 64300,
    thrustN: 120600, vmcg: 108, vmca: 112, wv: 'WV055'
  },
  {
    id: 'A21N', name: 'A321neo (LEAP-1A32)', mtow: 97000, mlw: 79200, mzfw: 75600,
    thrustN: 143100, vmcg: 113, vmca: 116, wv: 'WV072 (ACF)', doubleSlotted: true
  }
];

export const WING_AREA = 122.6; // m²

// CLmax (bezogen auf VS1g) je Konfiguration – Näherung. Die A321 hat doppelt geschlitzte Klappen
// und erreicht dadurch etwas höhere Werte.
export const CLMAX = {
  takeoff: { '1+F': 2.0, '2': 2.15, '3': 2.3 },
  landing: { '3': 2.6, 'FULL': 2.85 }
};
export const CLMAX_DS_BONUS = 0.12;

export function aircraftById(id) {
  return AIRCRAFT.find(a => a.id === id) || AIRCRAFT[1];
}

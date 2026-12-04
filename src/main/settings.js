'use strict';
// Einstellungen und Nutzerordner (Dokumente\SimEFB)

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_PANELS = [
  {
    id: 'fenix',
    name: 'Fenix EFB',
    group: 'Flugzeug',
    url: 'http://localhost:8083',
    note: 'Das Fenix-EFB läuft als Webserver auf dem Sim-PC (Port 8083), solange der Fenix A320 geladen ist.'
  },
  {
    id: 'gsx',
    name: 'GSX',
    group: 'Bodenabfertigung',
    url: '',
    note: 'GSX Pro hat kein offizielles Web-Panel. Möglich über das Community-Tool „FlightSimServer“ (Browser-Oberfläche im LAN). Dessen Adresse hier eintragen, z. B. http://localhost:PORT.'
  },
  {
    id: 'vdgs',
    name: 'VDGS',
    group: 'Bodenabfertigung',
    url: 'https://vats.im/vdgs',
    note: 'VATSIM-VDGS (vats.im/vdgs). Anmeldung mit dem VATSIM-Konto. Klappt die Anmeldung eingebettet nicht, unter Einstellungen > Panels „Öffnen: Standardbrowser“ wählen.'
  },
  {
    id: 'elevatex',
    name: 'ELEVATEX',
    group: 'Tracking',
    url: 'https://elevatex.app/',
    note: 'Web-Oberfläche des Flight-Trackers ELEVATEX. Login bleibt in der App gespeichert.'
  },
  {
    id: 'vatsim-radar',
    name: 'VATSIM Radar',
    group: 'VATSIM',
    url: 'https://vatsim-radar.com/',
    note: ''
  },
  {
    id: 'vatsim-fp',
    name: 'VATSIM Flugplan',
    group: 'VATSIM',
    url: 'https://my.vatsim.net/pilots/flightplan',
    openMode: 'external',
    note: 'Flugplan-Aufgabe über myVATSIM. myVATSIM prüft Besucher mit Cloudflare („Are you human“); diese Prüfung scheitert in eingebetteten Seiten oft. Deshalb öffnet das Panel standardmäßig den Standardbrowser.'
  },
  {
    id: 'msfs-planner',
    name: 'MSFS Flight Planner',
    group: 'Planung',
    url: 'https://planner.flightsimulator.com/',
    note: 'Offizieller Flight Planner von MSFS 2024 mit Karten/Charts. Login mit dem Xbox- bzw. PlayStation-Konto, das mit MSFS 2024 verknüpft ist.'
  },
  {
    id: 'simbrief',
    name: 'SimBrief Dispatch',
    group: 'Planung',
    url: 'https://dispatch.simbrief.com/',
    note: 'Neue Flüge in SimBrief planen. Danach unter „OFP“ neu laden.'
  }
];

const DEFAULTS = {
  theme: 'lufthansa',
  simbrief: { username: '', userid: '' },
  vatsim: { cid: '', callsign: '' },
  weather: { source: 'vatsim', metarTafKey: '' },
  aircraft: { type: 'A320' },
  perf: { fenixUrl: '' },
  pinnedNav: [],
  web: { enabled: false, port: 8095, token: '' },
  alwaysOnTop: false,
  zoom: 1,
  panels: DEFAULT_PANELS,
  blockLog: {},
  lastPage: 'dashboard'
};

function userDir() {
  return path.join(app.getPath('documents'), 'SimEFB');
}

function ensureUserDir() {
  const base = userDir();
  const dirs = [
    base,
    path.join(base, 'themes'),
    path.join(base, 'themes', 'lufthansa'),
    path.join(base, 'themes', 'condor'),
    path.join(base, 'checklists')
  ];
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });

  const readme = path.join(base, 'LIESMICH.txt');
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(readme, [
      'SimEFB - Nutzerordner',
      '=====================',
      '',
      'themes\\<theme-id>\\background.jpg|png|webp  -> eigener Hintergrund für ein Theme',
      'themes\\<theme-id>\\logo.png|svg|webp        -> eigenes Logo oben links',
      '',
      'Vorhandene Theme-IDs: lufthansa, condor',
      '',
      'Neues Theme: Ordner themes\\<neue-id>\\ anlegen und dort eine theme.json ablegen,',
      'z. B. als Kopie von themes\\_beispiel\\theme.json im Programmordner (siehe README).',
      '',
      'checklists\\*.json -> eigene Checklisten (Format wie im README beschrieben).',
      '',
      'Nach Änderungen in der App unter Einstellungen auf "Themes neu laden" klicken.',
      ''
    ].join('\r\n'), 'utf8');
  }
  return base;
}

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

// Früher vorhandene Standard-Panels, die entfernt wurden
const REMOVED_PANELS = ['vatsim-home'];

function mergePanels(saved) {
  if (!Array.isArray(saved)) return DEFAULT_PANELS.map(p => ({ ...p }));
  const result = saved.filter(p => p && !REMOVED_PANELS.includes(p.id)).map(p => ({ ...p }));
  for (const def of DEFAULT_PANELS) {
    if (!result.find(p => p.id === def.id)) result.push({ ...def });
  }
  return result;
}

// Einmalige Anpassungen gespeicherter Einstellungen an neue Standardwerte
const MIGRATIONS = {
  'v0.3-defaults': data => {
    if (data.weather && data.weather.source === 'awc') data.weather.source = 'vatsim';
    for (const p of data.panels || []) {
      if (p.id === 'vdgs' && /vdgs\.nool\.ee/i.test(p.url || '')) {
        const def = DEFAULT_PANELS.find(d => d.id === 'vdgs');
        p.url = def.url;
        p.note = def.note;
      }
      if (p.id === 'vatsim-fp' && !p.openMode) {
        const def = DEFAULT_PANELS.find(d => d.id === 'vatsim-fp');
        p.openMode = def.openMode;
        p.note = def.note;
      }
    }
  }
};

function migrate(data) {
  const done = Array.isArray(data.migrations) ? data.migrations : [];
  for (const [id, fn] of Object.entries(MIGRATIONS)) {
    if (!done.includes(id)) fn(data);
  }
  data.migrations = Object.keys(MIGRATIONS);
  return data;
}

function load() {
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch (_) {
    data = {};
  }
  migrate(data);
  return {
    ...DEFAULTS,
    ...data,
    simbrief: { ...DEFAULTS.simbrief, ...(data.simbrief || {}) },
    vatsim: { ...DEFAULTS.vatsim, ...(data.vatsim || {}) },
    weather: { ...DEFAULTS.weather, ...(data.weather || {}) },
    aircraft: { ...DEFAULTS.aircraft, ...(data.aircraft || {}) },
    perf: { ...DEFAULTS.perf, ...(data.perf || {}) },
    web: { ...DEFAULTS.web, ...(data.web || {}) },
    panels: mergePanels(data.panels)
  };
}

function save(patch) {
  const current = load();
  const next = { ...current, ...patch };
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  const tmp = settingsFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, settingsFile());
  return next;
}

module.exports = { load, save, userDir, ensureUserDir, DEFAULT_PANELS };

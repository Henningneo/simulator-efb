// Webapp-Modus: Stellt window.efb im Browser bereit (in der Desktop-App kommt es aus preload.js).
(function () {
  if (window.efb) return;
  const call = async (name, ...args) => {
    const res = await fetch('/api/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      credentials: 'same-origin'
    });
    if (res.status === 401) {
      location.reload();
      throw new Error('Nicht angemeldet');
    }
    if (!res.ok) throw new Error('Verbindung zur SimEFB-App fehlgeschlagen (' + res.status + ')');
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Fehler');
    return data.result;
  };
  const notHere = () => Promise.resolve(null);
  window.efb = {
    isWeb: true,
    getSettings: () => call('getSettings'),
    setSettings: patch => call('setSettings', patch),
    resetPanels: () => call('resetPanels'),
    listThemes: () => call('listThemes'),
    listChecklists: () => call('listChecklists'),
    simbriefLatest: args => call('simbriefLatest', args),
    weather: (ids, opts) => call('weather', ids, opts),
    vatsimLookup: args => call('vatsimLookup', args),
    appInfo: () => call('appInfo'),
    openExternal: url => {
      if (/^https?:\/\//i.test(String(url))) window.open(url, '_blank', 'noopener');
      return Promise.resolve(null);
    },
    openUserFolder: notHere,
    userFolderPath: notHere,
    clearPanelSession: notHere,
    setZoom: notHere,
    webInfo: notHere,
    webNewToken: notHere
  };
  document.documentElement.classList.add('is-web');
})();

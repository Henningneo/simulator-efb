// Eingebettete Webseite: in der Desktop-App als <webview>, in der Webapp als <iframe>
// mit den von uns genutzten webview-Methoden.

export const isWeb = !!(window.efb && window.efb.isWeb);

// In der Webapp zeigt "localhost" auf das Tablet – gemeint ist aber der Sim-PC.
export function resolveUrl(url) {
  if (!isWeb || !url) return url;
  return String(url).replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/i, `$1${location.hostname}`);
}

export function createFrame(src) {
  if (!isWeb) {
    const wv = document.createElement('webview');
    wv.setAttribute('partition', 'persist:efb-panels');
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('src', src);
    return wv;
  }
  const f = document.createElement('iframe');
  f.className = 'web-frame';
  f.setAttribute('allow', 'fullscreen; clipboard-read; clipboard-write; geolocation');
  f.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
  let current = resolveUrl(src);
  let zoom = 1;
  f.src = current;
  f.addEventListener('load', () => {
    f.dispatchEvent(new CustomEvent('did-navigate', { detail: { url: current } }));
    f.dispatchEvent(new Event('dom-ready'));
    f.dispatchEvent(new Event('did-finish-load'));
  });
  Object.assign(f, {
    loadURL(u) { current = resolveUrl(u); f.dispatchEvent(new Event('did-start-loading')); f.src = current; return Promise.resolve(); },
    reload() { f.dispatchEvent(new Event('did-start-loading')); f.src = 'about:blank'; setTimeout(() => (f.src = current), 30); },
    getURL() { return current; },
    getTitle() { return ''; },
    canGoBack() { return false; },
    canGoForward() { return false; },
    goBack() { try { f.contentWindow.history.back(); } catch (_) { /* fremde Seite */ } },
    goForward() { try { f.contentWindow.history.forward(); } catch (_) { /* fremde Seite */ } },
    setZoomFactor(z) { zoom = z; f.style.zoom = String(z); },
    getZoomFactor() { return zoom; }
  });
  return f;
}

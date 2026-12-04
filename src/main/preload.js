'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('efb', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: patch => ipcRenderer.invoke('settings:set', patch),
  resetPanels: () => ipcRenderer.invoke('settings:resetPanels'),
  listThemes: () => ipcRenderer.invoke('themes:list'),
  listChecklists: () => ipcRenderer.invoke('checklists:list'),
  openUserFolder: sub => ipcRenderer.invoke('user:openFolder', sub),
  userFolderPath: () => ipcRenderer.invoke('user:folderPath'),
  openExternal: url => ipcRenderer.invoke('shell:openExternal', url),
  clearPanelSession: () => ipcRenderer.invoke('panels:clearSession'),
  simbriefLatest: args => ipcRenderer.invoke('simbrief:latest', args),
  weather: (ids, opts) => ipcRenderer.invoke('weather:get', ids, opts),
  vatsimLookup: args => ipcRenderer.invoke('vatsim:lookup', args),
  appInfo: () => ipcRenderer.invoke('app:info'),
  setZoom: z => ipcRenderer.invoke('app:setZoom', z),
  webInfo: () => ipcRenderer.invoke('web:info'),
  webNewToken: () => ipcRenderer.invoke('web:newToken'),
  isWeb: false
});

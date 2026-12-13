'use strict';
// 최상단 바(설정) 전용 preload
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('topApi', {
  get: () => ipcRenderer.invoke('top:get'),
  set: (patch) => ipcRenderer.invoke('top:set', patch),
  open: (open) => ipcRenderer.invoke('top:open', !!open),
  version: () => ipcRenderer.invoke('top:version'),
  sync: () => ipcRenderer.invoke('top:sync'),
  stats: () => ipcRenderer.invoke('top:stats'),
  listen: () => ipcRenderer.invoke('top:listen'),
  debug: () => ipcRenderer.invoke('top:debug'),
  github: () => ipcRenderer.invoke('top:github'),
  browserLogin: () => ipcRenderer.invoke('top:browserLogin'),
  onLoginHint: (cb) => ipcRenderer.on('top:loginHint', (_e, on) => cb(!!on)),
  onReleaseHint: (cb) => ipcRenderer.on('top:releaseHint', (_e, on) => cb(!!on)),
  releaseHint: () => ipcRenderer.invoke('top:releaseHint'),
  onCloseMenu: (cb) => ipcRenderer.on('top:closeMenu', () => cb()),
  onLoading: (cb) => ipcRenderer.on('top:loading', (_e, on) => cb(!!on)),
  reload: () => ipcRenderer.invoke('top:reload'),
});

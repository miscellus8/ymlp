'use strict';
// 최상단 바(설정) 전용 preload
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('topApi', {
  get: () => ipcRenderer.invoke('top:get'),
  set: (patch) => ipcRenderer.invoke('top:set', patch),
  open: (open) => ipcRenderer.invoke('top:open', !!open),
  version: () => ipcRenderer.invoke('top:version'),
  github: () => ipcRenderer.invoke('top:github'),
  reload: () => ipcRenderer.invoke('top:reload'),
});

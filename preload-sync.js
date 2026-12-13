'use strict';
// 곡별 싱크 보정 목록 창 전용 preload
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('syncApi', {
  onInit: (cb) => ipcRenderer.on('sync:init', (_e, d) => cb(d)),
  onList: (cb) => ipcRenderer.on('sync:list', (_e, l) => cb(l)),
  list: () => ipcRenderer.invoke('sync:list'),
  remove: (keys) => ipcRenderer.invoke('sync:delete', (Array.isArray(keys) ? keys : []).map(String)),
  close: () => ipcRenderer.send('sync:close'),
});

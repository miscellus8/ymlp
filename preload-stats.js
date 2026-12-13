'use strict';
// 청취 통계 창 전용 preload
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('statsApi', {
  onInit: (cb) => ipcRenderer.on('stats:init', (_e, d) => cb(d)),
  get: () => ipcRenderer.invoke('stats:get'),
  close: () => ipcRenderer.send('stats:close'),
});

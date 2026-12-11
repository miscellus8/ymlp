'use strict';
// 미니 플레이어 창 ↔ 메인 연결 (필요한 기능만 노출)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('miniApi', {
  onState: (cb) => ipcRenderer.on('mini:state', (_e, s) => cb(s)),
  cmd: (name, arg) => ipcRenderer.invoke('mini:cmd', name, arg),
});

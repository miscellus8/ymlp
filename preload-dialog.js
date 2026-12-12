'use strict';
// 플레이어 스타일 안내 창(로그인 안내 등) 전용 preload
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dlgApi', {
  onData: (cb) => ipcRenderer.on('dlg:data', (_e, d) => cb(d)),
  choose: (i) => ipcRenderer.send('dlg:choice', Number.isInteger(i) && i >= 0 && i < 8 ? i : -1),
  size: (h) => ipcRenderer.send('dlg:size', Math.max(0, Math.min(2000, Math.round(Number(h) || 0)))),
});

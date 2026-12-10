'use strict';
// 보조 가사 창 전용 preload (유튜브 뮤직 화면에는 적용되지 않음)
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['lyrics:track', 'lyrics:data', 'lyrics:time', 'lyrics:clear'];

contextBridge.exposeInMainWorld('api', {
  seek: (sec, key) => ipcRenderer.invoke('seek', sec, key),
  close: () => ipcRenderer.invoke('close-lyrics'),
  ready: () => ipcRenderer.invoke('lyrics-ready'),
  on: (channel, fn) => {
    if (EVENTS.includes(channel)) ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});

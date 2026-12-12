'use strict';
// 업데이트 안내 창 전용 preload
const { contextBridge, ipcRenderer } = require('electron');

const CHOICES = ['update', 'close', 'cancel', 'page'];
contextBridge.exposeInMainWorld('updApi', {
  onData: (cb) => ipcRenderer.on('update:data', (_e, d) => cb(d)),
  onState: (cb) => ipcRenderer.on('update:state', (_e, d) => cb(d)),
  choose: (c) => ipcRenderer.send('update:choice', CHOICES.includes(c) ? c : 'close'),
});

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('snowscreen', {
  onTick: (cb) => ipcRenderer.on('tick', (_event, data) => cb(data)),
  onSettings: (cb) => ipcRenderer.on('settings', (_event, data) => cb(data)),
  onWindows: (cb) => ipcRenderer.on('windows', (_event, data) => cb(data)),
  onDisplay: (cb) => ipcRenderer.on('display', (_event, data) => cb(data)),
  onCommand: (cb) => ipcRenderer.on('command', (_event, name) => cb(name)),
});

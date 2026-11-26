'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('snowscreen', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (next) => ipcRenderer.invoke('settings:set', next),
  getDisplays: () => ipcRenderer.invoke('displays:get'),
  close: () => ipcRenderer.invoke('window:close'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onSettingsChanged: (cb) => ipcRenderer.on('settings:update', (_e, data) => cb(data)),
  onDisplaysChanged: (cb) => ipcRenderer.on('displays:update', (_e, data) => cb(data)),
});

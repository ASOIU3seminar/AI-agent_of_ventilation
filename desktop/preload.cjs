const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('hvacDesktop', {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch
});

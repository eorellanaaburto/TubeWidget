const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => {
  const h = (_e, v) => fn(v);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('chordPanel', {
  onCfg: on('cp-cfg'),
  onResult: on('cp-result'),
  onStatus: on('cp-status'),
  resize: (w, h) => ipcRenderer.send('cp-resize', { w, h }),
  close: () => ipcRenderer.send('cp-close'),
  cifra: () => ipcRenderer.send('cifra-open'),
  menu: () => ipcRenderer.send('menu'),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end')
});

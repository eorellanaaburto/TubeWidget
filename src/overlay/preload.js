const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => {
  const h = (_e, v) => fn(v);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('overlay', {
  onCfg: on('ovl-cfg'),
  onLyrics: on('ovl-lyrics'),
  onState: on('ovl-state'),
  onChord: on('ovl-chord'),
  onCifra: on('ovl-cifra'),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  doneAdjust: () => ipcRenderer.send('ovl-done')
});

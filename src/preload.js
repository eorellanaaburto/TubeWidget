const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => {
  const h = (_e, v) => fn(v);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('widget', {
  onState: on('state'),
  onSettings: on('settings'),
  onAuth: on('auth'),
  onToast: on('toast'),
  onOpenSearch: on('open-search'),
  onOpenView: on('open-view'),
  onVideoState: on('video-state'),
  cmd: (c) => ipcRenderer.send('cmd', c),
  set: (key, value) => ipcRenderer.send('set', { key, value }),
  search: (q, type) => ipcRenderer.invoke('search', q, type),
  detail: (kind, id) => ipcRenderer.invoke('detail', kind, id),
  myPlaylists: () => ipcRenderer.invoke('my-playlists'),
  addplOptions: () => ipcRenderer.invoke('addpl-options'),
  addToPlaylist: (id) => ipcRenderer.invoke('add-to-playlist', id),
  createPlaylist: (name) => ipcRenderer.invoke('create-playlist', name),
  importCookies: (text) => ipcRenderer.invoke('import-cookies', text),
  login: (alt) => ipcRenderer.send('login', !!alt),
  video: () => ipcRenderer.send('video-toggle'),
  videoFull: (v) => ipcRenderer.send('video-full', !!v),
  videoRect: (r) => ipcRenderer.send('video-rect', r),
  cifra: () => ipcRenderer.send('cifra-open'),
  lyricsAdjust: (v) => ipcRenderer.send('lyrics-adjust', !!v),
  resize: (w, h) => ipcRenderer.send('resize', { w, h }),
  menu: () => ipcRenderer.send('menu'),
  hide: () => ipcRenderer.send('hide'),
  focus: () => ipcRenderer.send('focus'),
  open: (what) => ipcRenderer.send('open', what),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end')
});

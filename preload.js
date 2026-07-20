const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hexstools', {
  openFolder: () => ipcRenderer.invoke('dialog:openFolder'),
  readFile: (filePath) => ipcRenderer.invoke('fs:readFile', filePath),
  saveFile: (filePath, content) => ipcRenderer.invoke('fs:saveFile', { filePath, content }),
  saveFileAs: (content, defaultName) =>
    ipcRenderer.invoke('dialog:saveFileAs', { content, defaultName }),
  onMenuAction: (callback) => {
    ipcRenderer.on('menu:action', (_event, action) => callback(action));
  },
});

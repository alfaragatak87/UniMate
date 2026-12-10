const { contextBridge, ipcRenderer } = require('electron');
const { createCredentialPreloadBridge } = require('./ipc/credentialPreloadBridge.cjs');
const { createAIBudgetPreloadBridge } = require('./ipc/budgetPreloadBridge.cjs');
const { createAIPreferencePreloadBridge } = require('./ipc/preferencePreloadBridge.cjs');
const { createOfficePreloadBridge } = require('./ipc/officePreloadBridge.cjs');

const credentialBridge = createCredentialPreloadBridge({
  ipcRenderer,
  mutationsEnabled: true,
});
const budgetBridge = createAIBudgetPreloadBridge({
  ipcRenderer,
  mutationsEnabled: false,
});
const preferenceBridge = createAIPreferencePreloadBridge({ ipcRenderer });
const officeBridge = createOfficePreloadBridge({ ipcRenderer });

contextBridge.exposeInMainWorld('electronAPI', {
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('window-toggle-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  isWindowMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onMaximizedChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, isMax) => callback(isMax);
    ipcRenderer.on('window-maximized-change', listener);
    return () => ipcRenderer.removeListener('window-maximized-change', listener);
  },
  setWidgetMode: (isWidget) => ipcRenderer.send('set-widget-mode', isWidget),
  showWindow: () => ipcRenderer.send('window-show'),
  // Mode latar belakang (tray) dan jalankan saat Windows menyala; null bila ditolak.
  getBackgroundSettings: () => ipcRenderer.invoke('unimate:app:background-settings', { operation: 'get' }),
  setBackgroundSettings: ({ runInBackground, openAtLogin }) => ipcRenderer.invoke('unimate:app:background-settings', {
    operation: 'set',
    runInBackground: runInBackground === true,
    openAtLogin: openAtLogin === true,
  }),
  ...credentialBridge,
  ...budgetBridge,
  ...preferenceBridge,
  ...officeBridge,
  getAIRuntimeStatus: () => ipcRenderer.invoke('unimate:ai:status', {
    schemaVersion: 2,
    operation: 'status',
  }),
  requestAI: (request) => ipcRenderer.invoke('unimate:ai:request', request),
  getAIProviderSettings: () => ipcRenderer.invoke('unimate:ai:provider-settings', {
    schemaVersion: 1,
    operation: 'status',
  }),
  updateAIProviderSettings: (nvidiaModel) => ipcRenderer.invoke('unimate:ai:provider-settings', {
    schemaVersion: 1,
    operation: 'update',
    nvidiaModel,
  }),
  // Hanya dipanggil dari tombol "Test koneksi" di Settings.
  testAIProviderConnection: (provider) => ipcRenderer.invoke('unimate:ai:provider-test', {
    schemaVersion: 1,
    provider,
  }),
  cancelAI: (requestId) => ipcRenderer.invoke('unimate:ai:cancel', {
    schemaVersion: 2,
    requestId,
  }),
});

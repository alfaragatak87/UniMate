const fs = require('node:fs/promises');
const path = require('node:path');

/*
 * Mode latar belakang aplikasi desktop: jendela yang ditutup disembunyikan ke ikon tray (supaya pengingat tenggat
 * tetap berjalan) dan opsi ikut menyala saat Windows dinyalakan. Pengaturan disimpan di userData sebagai JSON kecil;
 * berkas hilang atau rusak memakai nilai bawaan tanpa memblokir aplikasi.
 */
const BACKGROUND_SCHEMA_VERSION = 1;
const BACKGROUND_FILE_NAME = 'app-background.v1.json';
const MAX_FILE_BYTES = 1024;
const BACKGROUND_IPC_CHANNEL = 'unimate:app:background-settings';
// Argumen saat dijalankan otomatis oleh Windows: jendela tidak ditampilkan, hanya ikon tray.
const HIDDEN_LAUNCH_ARG = '--hidden';
const DEFAULT_SETTINGS = Object.freeze({ runInBackground: true, openAtLogin: false });

function isValidSettings(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.runInBackground === 'boolean' && typeof value.openAtLogin === 'boolean';
}

function createBackgroundSettingsStore({ directoryPath }) {
  if (typeof directoryPath !== 'string' || !path.isAbsolute(directoryPath)) throw new TypeError('Lokasi pengaturan latar belakang tidak valid');
  const filePath = path.join(directoryPath, BACKGROUND_FILE_NAME);
  let settings = { ...DEFAULT_SETTINGS };

  async function load() {
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return get();
      const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));
      if (parsed?.schemaVersion === BACKGROUND_SCHEMA_VERSION && isValidSettings(parsed)) {
        settings = { runInBackground: parsed.runInBackground, openAtLogin: parsed.openAtLogin };
      }
    } catch {
      settings = { ...DEFAULT_SETTINGS };
    }
    return get();
  }

  function get() {
    return Object.freeze({ ...settings });
  }

  async function save(next) {
    if (!isValidSettings(next)) throw new TypeError('invalid_request');
    const state = { schemaVersion: BACKGROUND_SCHEMA_VERSION, runInBackground: next.runInBackground, openAtLogin: next.openAtLogin };
    const tempPath = `${filePath}.${process.pid}.tmp`;
    await fs.mkdir(directoryPath, { recursive: true });
    await fs.writeFile(tempPath, `${JSON.stringify(state)}\n`, { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tempPath, filePath);
    settings = { runInBackground: state.runInBackground, openAtLogin: state.openAtLogin };
    return get();
  }

  return Object.freeze({ load, get, save });
}

/** Terapkan "jalankan saat Windows menyala" ke sistem. Hanya berlaku di aplikasi terpasang. */
function applyLoginItem(app, openAtLogin) {
  if (!app.isPackaged || typeof app.setLoginItemSettings !== 'function') return;
  app.setLoginItemSettings({ openAtLogin, args: [HIDDEN_LAUNCH_ARG] });
}

/*
 * IPC: { operation: 'get' } atau { operation: 'set', runInBackground, openAtLogin }.
 * Balasan: pengaturan terbaru, atau null bila pengirim tidak dipercaya / permintaan tidak valid.
 */
function registerBackgroundHandlers({ ipcMain, senderPolicy, store, app }) {
  ipcMain.handle(BACKGROUND_IPC_CHANNEL, async (event, request) => {
    try {
      senderPolicy.assertTrusted(event);
    } catch {
      return null;
    }
    if (request?.operation === 'get') return store.get();
    if (request?.operation !== 'set' || !isValidSettings(request)) return null;
    try {
      const saved = await store.save({ runInBackground: request.runInBackground, openAtLogin: request.openAtLogin });
      applyLoginItem(app, saved.openAtLogin);
      return saved;
    } catch {
      return null;
    }
  });
  return Object.freeze({ dispose: () => ipcMain.removeHandler(BACKGROUND_IPC_CHANNEL) });
}

/** Ikon tray dengan menu Buka dan Keluar. onShow menampilkan jendela; onQuit keluar sepenuhnya. */
function createAppTray({ Tray, Menu, iconPath, onShow, onQuit }) {
  const tray = new Tray(iconPath);
  tray.setToolTip('UniMate: pengingat tenggat tetap aktif');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Buka UniMate', click: onShow },
    { type: 'separator' },
    { label: 'Keluar', click: onQuit },
  ]));
  tray.on('click', onShow);
  return tray;
}

module.exports = {
  BACKGROUND_IPC_CHANNEL,
  HIDDEN_LAUNCH_ARG,
  applyLoginItem,
  createAppTray,
  createBackgroundSettingsStore,
  isValidSettings,
  registerBackgroundHandlers,
};

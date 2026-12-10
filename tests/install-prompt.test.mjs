import assert from 'node:assert/strict';
import test from 'node:test';

// Jendela tiruan minimal (tanpa DOM) supaya modul pemasangan PWA bisa diuji di Node.
const handlers = {};
let standalone = false;
globalThis.window = {
  addEventListener: (type, fn) => { handlers[type] = fn; },
  matchMedia: () => ({ matches: standalone }),
  navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140', maxTouchPoints: 5, standalone: false },
};
const { getInstallState, promptInstall, subscribeInstallState } = await import('../src/services/installPrompt.js');

test('tanpa event pasang di Android: tidak didukung (petunjuk menu browser)', () => {
  assert.equal(getInstallState(), 'unsupported');
});

test('event beforeinstallprompt ditahan lalu dipakai saat tombol ditekan', async () => {
  let prevented = false;
  let prompted = false;
  let notified = 0;
  const stop = subscribeInstallState(() => { notified += 1; });
  handlers.beforeinstallprompt({
    preventDefault: () => { prevented = true; },
    prompt: async () => { prompted = true; },
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  assert.equal(prevented, true);
  assert.equal(getInstallState(), 'available');
  assert.equal(await promptInstall(), 'accepted');
  assert.equal(prompted, true);
  assert.equal(await promptInstall(), 'unavailable', 'event hanya bisa dipakai sekali');
  assert.ok(notified >= 2);
  stop();
});

test('setelah terpasang atau dibuka layar penuh: installed', () => {
  standalone = true;
  assert.equal(getInstallState(), 'installed');
  standalone = false;
  handlers.appinstalled();
  assert.equal(getInstallState(), 'installed');
});

test('di aplikasi desktop Electron fitur pasang tidak dipakai', () => {
  window.electronAPI = {};
  assert.equal(getInstallState(), 'unsupported');
  delete window.electronAPI;
});

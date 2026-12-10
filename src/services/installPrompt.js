/*
 * Pemasangan UniMate sebagai aplikasi (PWA) dari browser. Event `beforeinstallprompt` (Chrome/Edge di Android dan
 * laptop) bisa datang sebelum React siap, jadi modul ini diimpor paling awal di main.jsx dan menyimpan event-nya.
 * iPhone/iPad tidak punya event itu: pengguna diberi petunjuk manual (Bagikan, lalu Tambah ke Layar Utama).
 * Di aplikasi desktop Electron fitur ini tidak dipakai.
 */
let deferredPrompt = null;
let installedNow = false;
const listeners = new Set();

const isBrowser = typeof window !== 'undefined';
const notify = () => listeners.forEach(listener => listener());

function isStandalone() {
  if (!isBrowser) return false;
  return window.matchMedia?.('(display-mode: standalone)').matches === true || window.navigator.standalone === true;
}

function isIos() {
  if (!isBrowser) return false;
  const ua = window.navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua) || (ua.includes('Macintosh') && window.navigator.maxTouchPoints > 1);
}

if (isBrowser) {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Tahan dialog bawaan; dialog ditampilkan saat pengguna menekan tombol "Pasang aplikasi".
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedNow = true;
    notify();
  });
}

/** 'installed' | 'available' | 'ios' | 'unsupported' */
export function getInstallState() {
  if (!isBrowser || window.electronAPI) return 'unsupported';
  if (installedNow || isStandalone()) return 'installed';
  if (deferredPrompt) return 'available';
  if (isIos()) return 'ios';
  return 'unsupported';
}

/** Tampilkan dialog pasang bawaan browser. Output: 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  const prompt = deferredPrompt;
  deferredPrompt = null;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  } finally {
    notify();
  }
}

/** Daftarkan pendengar perubahan status; kembalikan fungsi untuk berhenti. */
export function subscribeInstallState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

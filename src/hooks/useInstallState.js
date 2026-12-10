import { useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';
import { getInstallState, promptInstall, subscribeInstallState } from '../services/installPrompt';

/*
 * Status pemasangan PWA untuk komponen React ('installed' | 'available' | 'ios' | 'unsupported') dan aksi pasang
 * dengan umpan balik toast. Dipakai kartu "Pasang aplikasi" di Pengaturan dan menu profil.
 */
export function useInstallState() {
  return useSyncExternalStore(subscribeInstallState, getInstallState, () => 'unsupported');
}

export async function runInstall() {
  const outcome = await promptInstall();
  if (outcome === 'accepted') toast.success('UniMate sedang dipasang. Buka dari ikon di layar utama.');
  else if (outcome === 'unavailable') toast('Pasang lewat menu browser: Instal aplikasi atau Tambahkan ke layar utama.');
}

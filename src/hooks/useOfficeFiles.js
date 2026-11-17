import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useAppContext } from '../context/AppContext';
import { courseVaultBinaryStore } from '../services/binaryFileStore';
import { appendVersion, removeVersion } from '../services/fileVersions';
import {
  SESSION_ERROR_CODES,
  OfficeSessionError,
  closeOfficeSessionById,
  getOfficeSessionsSnapshot,
  openEntryInOffice,
  saveSessionAsVersion,
  subscribeOfficeSessions,
} from '../services/officeSessions';
import { createVersionFromUpload } from '../services/officeVersionActions';

// Daftar sesi "sedang dibuka di aplikasi Office" (disimpan di memori modul, bertahan antar halaman).
export function useOfficeSessions() {
  return useSyncExternalStore(subscribeOfficeSessions, getOfficeSessionsSnapshot, getOfficeSessionsSnapshot);
}

/*
 * Aksi berkas Office untuk item Tasks: membuka di aplikasi Office, menyimpan hasil edit sebagai versi baru, mengunggah hasil
 * edit, dan menghapus versi. Semua perubahan item lewat setTasks dengan field tambahan versions[]; berkas asli tidak diubah.
 */
export function useOfficeFileActions() {
  const { tasks, setTasks } = useAppContext();
  const tasksRef = useRef(tasks);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const getItem = useCallback(id => tasksRef.current.find(task => task.id === id) ?? null, []);

  // Ref diperbarui langsung supaya penyimpanan berurutan memakai nomor versi yang benar sebelum render ulang.
  const commitVersion = useCallback(async (itemId, entry) => {
    if (!tasksRef.current.some(task => task.id === itemId)) return false;
    tasksRef.current = tasksRef.current.map(task => (task.id === itemId ? appendVersion(task, entry) : task));
    setTasks(previous => previous.map(task => (task.id === itemId ? appendVersion(task, entry) : task)));
    return true;
  }, [setTasks]);

  const openEntry = useCallback((item, entry) => openEntryInOffice({ item, entry }), []);

  const saveSession = useCallback(
    sessionId => saveSessionAsVersion({ sessionId, getItem, commitVersion }),
    [getItem, commitVersion],
  );

  const uploadVersion = useCallback(async (item, file, basedOn) => {
    const entry = await createVersionFromUpload({ item: getItem(item.id) ?? item, file, basedOn });
    if (!(await commitVersion(item.id, entry))) {
      try { await courseVaultBinaryStore.remove(entry.ref); } catch { /* biner yatim tidak mengubah hasil */ }
      throw new OfficeSessionError(SESSION_ERROR_CODES.ITEM_MISSING);
    }
    return entry;
  }, [getItem, commitVersion]);

  // Metadata dihapus lebih dulu; bila biner gagal dihapus, hanya sisa biner yang tertinggal (tidak ada rujukan menggantung).
  const deleteVersion = useCallback(async (item, entry) => {
    const sessions = getOfficeSessionsSnapshot().filter(session => session.itemId === item.id && session.entryId === entry.id);
    for (const session of sessions) await closeOfficeSessionById(session.sessionId);
    tasksRef.current = tasksRef.current.map(task => (task.id === item.id ? removeVersion(task, entry.id) : task));
    setTasks(previous => previous.map(task => (task.id === item.id ? removeVersion(task, entry.id) : task)));
    try {
      await courseVaultBinaryStore.remove(entry.ref);
      return true;
    } catch {
      return false;
    }
  }, [setTasks]);

  const closeSession = useCallback(sessionId => closeOfficeSessionById(sessionId), []);

  return { getItem, openEntry, saveSession, uploadVersion, deleteVersion, closeSession };
}

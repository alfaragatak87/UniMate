/**
 * src/hooks/useAIChat.js
 *
 * Hook terpusat untuk state dan aksi percakapan AI di seluruh aplikasi UniMate.
 * Digunakan bersama oleh:
 * 1. Halaman Penuh AI Chat (AIChat.jsx)
 * 2. Floating Chat Widget (AIChatWidget.jsx)
 * 3. AI Scanner 2.0 (AIScanner.jsx)
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  createChatSession,
  getChatSession,
  listChatSessions,
  renameChatSession,
  deleteChatSession,
  togglePinChatSession,
} from '../services/aiChatVault';
import { sendChatMessage } from '../services/aiChatManager';
import { useAISelection } from '../components/AIModelSelector';

export function useAIChat(initialSessionId = null) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(initialSessionId);
  const [activeSession, setActiveSession] = useState(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  const { selection, setSelection, preferenceStatus, refreshPreferenceStatus } = useAISelection();
  const isMountedRef = useRef(true);

  // Muat daftar sesi
  const refreshSessions = useCallback(async (query = '') => {
    try {
      const list = await listChatSessions({ query });
      if (isMountedRef.current) {
        setSessions(list);
      }
      return list;
    } catch (e) {
      console.warn('Gagal memuat sesi chat:', e);
      return [];
    }
  }, []);

  // Muat sesi aktif
  const loadActiveSession = useCallback(async (id) => {
    if (!id) {
      setActiveSession(null);
      setIsLoadingSession(false);
      return;
    }
    setIsLoadingSession(true);
    try {
      const session = await getChatSession(id);
      if (isMountedRef.current) {
        setActiveSession(session);
      }
    } catch (e) {
      console.warn('Gagal memuat sesi aktif:', e);
      if (isMountedRef.current) setActiveSession(null);
    } finally {
      if (isMountedRef.current) setIsLoadingSession(false);
    }
  }, []);

  // Inisialisasi awal
  useEffect(() => {
    isMountedRef.current = true;
    (async () => {
      const list = await refreshSessions();
      if (list.length > 0 && !activeSessionId) {
        const firstId = list[0].id;
        setActiveSessionId(firstId);
        loadActiveSession(firstId);
      } else if (activeSessionId) {
        loadActiveSession(activeSessionId);
      } else {
        setIsLoadingSession(false);
      }
    })();

    return () => {
      isMountedRef.current = false;
    };
  }, [refreshSessions, loadActiveSession, activeSessionId]);

  // Ganti sesi aktif
  const selectSession = useCallback((id) => {
    setActiveSessionId(id);
    loadActiveSession(id);
  }, [loadActiveSession]);

  // Buat sesi baru
  const startNewSession = useCallback(async (title = 'Percakapan Baru') => {
    try {
      const newSession = await createChatSession({ title });
      await refreshSessions(searchQuery);
      setActiveSessionId(newSession.id);
      setActiveSession(newSession);
      return newSession;
    } catch (e) {
      console.error('Gagal membuat sesi baru:', e);
      return null;
    }
  }, [refreshSessions, searchQuery]);

  // Kirim pesan
  const sendMessage = useCallback(async (text, { attachments = [], attachmentPayload = [], scanResult = null } = {}) => {
    if (!text || !text.trim() || isSending) return null;

    setIsSending(true);
    let targetId = activeSessionId;

    // Jika belum ada sesi, buat sesi baru
    if (!targetId) {
      const newSess = await createChatSession({
        title: text.trim().slice(0, 48),
        attachedFileIds: attachments.map(a => a.binaryId).filter(Boolean),
      });
      targetId = newSess.id;
      setActiveSessionId(targetId);
      setActiveSession(newSess);
    }

    try {
      const result = await sendChatMessage({
        sessionId: targetId,
        text,
        selection,
        attachments,
        attachmentPayload,
        scanResult,
      });

      if (isMountedRef.current) {
        setActiveSession(result.session);
        await refreshSessions(searchQuery);
      }
      return result;
    } catch (err) {
      console.error('Kirim pesan error:', err);
      return null;
    } finally {
      if (isMountedRef.current) {
        setIsSending(false);
        // Pemakaian AI bertambah setelah permintaan; segarkan meter kuota lokal.
        void refreshPreferenceStatus();
      }
    }
  }, [activeSessionId, isSending, selection, refreshSessions, searchQuery, refreshPreferenceStatus]);

  // Ganti nama sesi
  const renameSession = useCallback(async (id, newTitle) => {
    try {
      const updated = await renameChatSession(id, newTitle);
      if (activeSessionId === id && isMountedRef.current) {
        setActiveSession(updated);
      }
      await refreshSessions(searchQuery);
      return updated;
    } catch (e) {
      console.error('Gagal mengganti nama sesi:', e);
      return null;
    }
  }, [activeSessionId, refreshSessions, searchQuery]);

  // Hapus sesi
  const removeSession = useCallback(async (id) => {
    try {
      await deleteChatSession(id);
      const remaining = await refreshSessions(searchQuery);
      if (activeSessionId === id) {
        if (remaining.length > 0) {
          selectSession(remaining[0].id);
        } else {
          setActiveSessionId(null);
          setActiveSession(null);
        }
      }
      return true;
    } catch (e) {
      console.error('Gagal menghapus sesi:', e);
      return false;
    }
  }, [activeSessionId, refreshSessions, searchQuery, selectSession]);

  // Pin / unpin sesi
  const togglePin = useCallback(async (id) => {
    try {
      const updated = await togglePinChatSession(id);
      if (activeSessionId === id && isMountedRef.current) {
        setActiveSession(updated);
      }
      await refreshSessions(searchQuery);
      return updated;
    } catch (e) {
      console.error('Gagal toggle pin sesi:', e);
      return null;
    }
  }, [activeSessionId, refreshSessions, searchQuery]);

  // Filter pencarian
  const handleSearch = useCallback((query) => {
    setSearchQuery(query);
    refreshSessions(query);
  }, [refreshSessions]);

  return {
    sessions,
    activeSessionId,
    activeSession,
    messages: activeSession?.messages || [],
    isLoadingSession,
    isSending,
    searchQuery,
    selection,
    setSelection,
    preferenceStatus,
    refreshPreferenceStatus,
    sendMessage,
    startNewSession,
    selectSession,
    renameSession,
    removeSession,
    togglePin,
    handleSearch,
    refreshSessions,
  };
}

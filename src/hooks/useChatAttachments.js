import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  classifyChatAttachment,
  extractChatAttachment,
  getChatAttachmentErrorMessage,
  normalizeAttachmentName,
  planChatAttachmentBatch,
  toAttachmentPayload,
} from '../services/chatAttachments';

let attachmentCounter = 0;
const nextAttachmentId = () => `att-${Date.now().toString(36)}-${(attachmentCounter += 1)}`;

/*
 * Status lampiran untuk satu pesan chat. Berkas dibaca satu per satu (OCR berat untuk memori),
 * dapat dibatalkan lewat remove(), dan hanya berkas siap yang sudah diizinkan pengguna yang masuk
 * ke payload. Semua state hanya di memori; tidak ada yang disimpan ke penyimpanan.
 */
export function useChatAttachments() {
  const [items, setItems] = useState([]);
  const [notices, setNotices] = useState([]);
  const itemsRef = useRef([]);
  const filesRef = useRef(new Map());
  const controllersRef = useRef(new Map());
  const queueRef = useRef(Promise.resolve());

  const commit = useCallback(nextItems => {
    itemsRef.current = nextItems;
    setItems(nextItems);
  }, []);

  const patch = useCallback((id, changes) => {
    commit(itemsRef.current.map(item => (item.id === id ? { ...item, ...changes } : item)));
  }, [commit]);

  const run = useCallback(async id => {
    const controller = controllersRef.current.get(id);
    const file = filesRef.current.get(id);
    if (!controller || !file || controller.signal.aborted) return;
    try {
      const result = await extractChatAttachment(file, { signal: controller.signal });
      if (controller.signal.aborted) return;
      patch(id, {
        status: 'ready',
        text: result.text,
        totalCharacters: result.totalCharacters,
        truncated: result.truncated,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      patch(id, { status: 'error', error: getChatAttachmentErrorMessage(error?.code) });
    } finally {
      controllersRef.current.delete(id);
      filesRef.current.delete(id);
    }
  }, [patch]);

  const add = useCallback(files => {
    const occupied = itemsRef.current.filter(item => item.status !== 'error').length;
    const { accepted, rejected } = planChatAttachmentBatch(occupied, files);
    setNotices(rejected.map(item => `${item.name}: ${item.reason}`));
    if (accepted.length === 0) return;

    const created = accepted.map(file => {
      const id = nextAttachmentId();
      filesRef.current.set(id, file);
      controllersRef.current.set(id, new AbortController());
      return {
        id,
        name: normalizeAttachmentName(file.name),
        kind: classifyChatAttachment(file),
        size: file.size,
        status: 'reading',
        text: '',
        totalCharacters: 0,
        truncated: false,
        consent: false,
        error: null,
      };
    });
    commit([...itemsRef.current, ...created]);
    for (const item of created) {
      queueRef.current = queueRef.current.then(() => run(item.id));
    }
  }, [commit, run]);

  const remove = useCallback(id => {
    controllersRef.current.get(id)?.abort();
    controllersRef.current.delete(id);
    filesRef.current.delete(id);
    commit(itemsRef.current.filter(item => item.id !== id));
  }, [commit]);

  const setConsent = useCallback((id, consent) => patch(id, { consent: consent === true }), [patch]);

  const consentAll = useCallback(() => {
    commit(itemsRef.current.map(item => (item.status === 'ready' ? { ...item, consent: true } : item)));
  }, [commit]);

  const clear = useCallback(() => {
    controllersRef.current.forEach(controller => controller.abort());
    controllersRef.current.clear();
    filesRef.current.clear();
    commit([]);
    setNotices([]);
  }, [commit]);

  const dismissNotices = useCallback(() => setNotices([]), []);

  useEffect(() => () => {
    controllersRef.current.forEach(controller => controller.abort());
    controllersRef.current.clear();
    filesRef.current.clear();
  }, []);

  return useMemo(() => {
    const ready = items.filter(item => item.status === 'ready');
    const approved = ready.filter(item => item.consent);
    return Object.freeze({
      items,
      notices,
      busy: items.some(item => item.status === 'reading'),
      awaitingConsent: ready.some(item => !item.consent),
      pendingConsentCount: ready.filter(item => !item.consent).length,
      payload: toAttachmentPayload(approved),
      summaries: approved.map(item => ({
        name: item.name,
        size: item.size,
        mimeType: '',
        source: 'chat-attachment',
      })),
      add,
      remove,
      setConsent,
      consentAll,
      clear,
      dismissNotices,
    });
  }, [items, notices, add, remove, setConsent, consentAll, clear, dismissNotices]);
}

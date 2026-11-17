import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Paperclip, Send } from 'lucide-react';
import { AI_PROVIDER_LABELS } from '../../../shared/ai/contracts.mjs';
import { isDesktopAIAvailable } from '../../services/aiClient';
import { CHAT_ATTACHMENT_ACCEPT } from '../../services/chatAttachments';
import { buildUsageMeters, worstUsageMeter } from '../../services/aiUsageMeters';
import ChatAttachments from './ChatAttachments';
import ChatModelPicker from './ChatModelPicker';
import { resolveActiveChatModel } from './chatModelState';

const MAX_TEXTAREA_HEIGHT = 200;

/*
 * Kotak input ala asisten AI: textarea yang tumbuh sendiri, lampiran berkas (klik atau seret),
 * pemilih model sebagai popover, dan tombol kirim. Enter mengirim, Shift+Enter baris baru.
 */
export default function ChatComposer({
  value,
  onChange,
  onSend,
  isSending,
  selection,
  onSelectionChange,
  preferenceStatus,
  onRefreshUsage,
  attachments,
  inputRef,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const wrapRef = useRef(null);
  const fileInputRef = useRef(null);
  const fallbackRef = useRef(null);
  const textareaRef = inputRef ?? fallbackRef;
  const wasSendingRef = useRef(false);

  // Setelah AI selesai menjawab, kembalikan fokus ke kotak pesan.
  useEffect(() => {
    if (wasSendingRef.current && !isSending) textareaRef.current?.focus();
    wasSendingRef.current = isSending;
  }, [isSending, textareaRef]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const handlePointer = event => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setPickerOpen(false);
    };
    const handleKey = event => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [pickerOpen]);

  // Angka pemakaian hanya berubah saat status dibaca lagi, jadi segarkan setiap popover dibuka.
  useEffect(() => {
    if (pickerOpen) onRefreshUsage?.();
  }, [pickerOpen, onRefreshUsage]);

  const usageAlert = worstUsageMeter(buildUsageMeters(preferenceStatus?.quota));
  const { model } = useMemo(() => resolveActiveChatModel(selection, value), [selection, value]);
  const providerName = AI_PROVIDER_LABELS[model?.provider] ?? 'provider AI';
  const consentGiven = selection.freeTierDataConsent === true;
  const hasAttachments = attachments.items.length > 0;
  const sendBlockedReason = attachments.busy
    ? 'Membaca berkas...'
    : attachments.awaitingConsent
      ? 'Izinkan berkas dulu'
      : null;
  const canSend = value.trim().length > 0 && !isSending && consentGiven && sendBlockedReason === null;

  const handleFiles = fileList => {
    if (fileList && fileList.length > 0) attachments.add(fileList);
  };
  const handleDrop = event => {
    event.preventDefault();
    setDragging(false);
    handleFiles(event.dataTransfer?.files);
  };

  const submit = () => {
    if (canSend) onSend(value);
  };
  const handleKeyDown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="chat-composer-wrap">
      <div className="chat-composer" ref={wrapRef}>
        {!isDesktopAIAvailable() && (
          <div className="chat-notice" role="note">
            AI hanya tersedia di aplikasi desktop UniMate. Di versi Web/PWA, pesan tidak dapat dikirim.
          </div>
        )}
        {usageAlert && (
          <div className="chat-notice" role="status">
            {usageAlert.tone === 'full'
              ? `Batas ${usageAlert.label.toLowerCase()} tercapai. Pesan baru mungkin ditolak. ${usageAlert.resetText}`
              : `${usageAlert.label} sudah ${usageAlert.percent}% (${usageAlert.valueText}). Batas penyedia hampir tercapai.`}
          </div>
        )}
        {!consentGiven && (
          <div className="chat-notice" role="note">
            <span>
              Pesan dikirim ke {providerName} dan dapat tunduk pada kebijakan data penyedia.
              Setujui dulu untuk mulai mengobrol.
            </span>
            <button type="button" onClick={() => onSelectionChange({ ...selection, freeTierDataConsent: true })}>
              Setuju
            </button>
          </div>
        )}

        {pickerOpen && (
          <div className="chat-popover" role="dialog" aria-label="Pengaturan model dan privasi">
            <ChatModelPicker
              selection={selection}
              onChange={onSelectionChange}
              preferenceStatus={preferenceStatus}
              onRefreshUsage={onRefreshUsage}
              message={value}
            />
          </div>
        )}

        <ChatAttachments attachments={attachments} providerName={providerName} />

        <form
          className={`chat-box${dragging ? ' is-dragging' : ''}`}
          onSubmit={event => {
            event.preventDefault();
            submit();
          }}
          onDragOver={event => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={CHAT_ATTACHMENT_ACCEPT}
            aria-label="Pilih berkas lampiran"
            onChange={event => {
              handleFiles(event.target.files);
              event.target.value = '';
            }}
          />
          <textarea
            ref={textareaRef}
            className="chat-textarea"
            rows={1}
            placeholder={hasAttachments ? 'Tanyakan sesuatu tentang berkas ini...' : 'Tanyakan apa saja...'}
            aria-label="Pesan untuk UniMate AI"
            value={value}
            onChange={event => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending}
          />
          <div className="chat-toolbar">
            <button
              type="button"
              className="chat-icon-btn"
              aria-label="Lampirkan berkas"
              title="Lampirkan PDF, gambar, TXT, atau MD (dibaca di perangkatmu)"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={17} />
            </button>
            <button
              type="button"
              className="chat-model-btn"
              aria-haspopup="dialog"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen(open => !open)}
            >
              <span>{model?.label ?? 'Pilih model'}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <span className="chat-spacer" />
            {sendBlockedReason && value.trim().length > 0 && (
              <span className="chat-send-hint" role="status">{sendBlockedReason}</span>
            )}
            <button type="submit" className="chat-send" disabled={!canSend} aria-label="Kirim pesan">
              <Send size={17} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

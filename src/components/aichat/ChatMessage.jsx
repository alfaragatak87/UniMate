import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileText, RotateCcw, Sparkles } from 'lucide-react';
import MarkdownText from '../MarkdownText';

const COPIED_RESET_MS = 1500;

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

/* Satu pesan: gelembung untuk pengguna, teks lebar tanpa gelembung untuk AI. */
export default function ChatMessage({ message, canRetry = false, onRetry }) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef(null);
  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  if (message.role === 'user') {
    return (
      <div className="chat-msg-user">
        {message.text}
        {attachments.map((attachment, index) => (
          <div key={`${attachment.name}-${index}`} className="chat-attachment">
            <FileText size={14} aria-hidden="true" />
            <span>{attachment.name}</span>
          </div>
        ))}
      </div>
    );
  }

  // Balasan tanpa providerStatus adalah pesan galat dari aplikasi, bukan jawaban model.
  const isError = !message.providerStatus;
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setCopied(false), COPIED_RESET_MS);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="chat-msg-ai">
      <div className="chat-avatar" aria-hidden="true"><Sparkles size={15} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className={`chat-ai-body${isError ? ' is-error' : ''}`} role={isError ? 'alert' : undefined}>
          <MarkdownText text={message.text} />
        </div>
        <div className="chat-msg-actions">
          <button type="button" className="chat-icon-btn" onClick={handleCopy} aria-label="Salin jawaban">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Tersalin' : 'Salin'}
          </button>
          {canRetry && (
            <button type="button" className="chat-icon-btn" onClick={onRetry} aria-label="Tanya ulang pertanyaan terakhir">
              <RotateCcw size={14} /> Tanya ulang
            </button>
          )}
          <span className="chat-meta">
            {formatTime(message.timestamp)}
            {message.providerStatus ? ` · ${message.providerStatus}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

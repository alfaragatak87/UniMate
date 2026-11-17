import { useState } from 'react';
import { FileText, Image as ImageIcon, Loader2, X } from 'lucide-react';
import { formatFileSize } from '../../services/chatAttachments';

const PREVIEW_CHARACTERS = 1500;
const numberFormat = new Intl.NumberFormat('id-ID');

function statusText(item) {
  if (item.status === 'reading') return 'Membaca...';
  if (item.status === 'error') return 'Gagal dibaca';
  const characters = `${numberFormat.format(item.totalCharacters)} karakter`;
  return item.truncated ? `${characters} · dipotong` : characters;
}

function AttachmentCard({ item, providerName, onRemove, onConsent }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const Icon = item.kind === 'image' ? ImageIcon : FileText;
  const previewId = `chat-att-preview-${item.id}`;

  return (
    <li className={`chat-att is-${item.status}`}>
      <div className="chat-att-head">
        <Icon size={16} aria-hidden="true" />
        <span className="chat-att-name" title={item.name}>{item.name}</span>
        <span className="chat-att-meta">
          {item.status === 'reading' && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
          {formatFileSize(item.size)} · {statusText(item)}
        </span>
        {item.status === 'ready' && (
          <>
            <label className="chat-att-consent">
              <input
                type="checkbox"
                checked={item.consent}
                onChange={event => onConsent(item.id, event.target.checked)}
              />
              <span>Izinkan kirim ke {providerName}</span>
            </label>
            <button
              type="button"
              className="chat-att-link"
              aria-expanded={previewOpen}
              aria-controls={previewId}
              onClick={() => setPreviewOpen(open => !open)}
            >
              {previewOpen ? 'Sembunyikan teks' : 'Lihat teks'}
            </button>
          </>
        )}
        <button
          type="button"
          className="chat-icon-btn"
          aria-label={`Hapus lampiran ${item.name}`}
          onClick={() => onRemove(item.id)}
        >
          <X size={14} />
        </button>
      </div>

      {item.status === 'ready' && previewOpen && (
        <pre id={previewId} className="chat-att-preview" tabIndex={0}>
          {item.text.slice(0, PREVIEW_CHARACTERS)}
          {item.text.length > PREVIEW_CHARACTERS ? '\n...' : ''}
        </pre>
      )}

      {item.status === 'error' && <p className="chat-att-error" role="alert">{item.error}</p>}
    </li>
  );
}

/*
 * Daftar lampiran di atas kotak input: status baca, pratinjau teks hasil baca (supaya hasil OCR
 * bisa diperiksa), dan izin kirim per berkas. Tanpa izin, berkas tidak ikut terkirim.
 */
export default function ChatAttachments({ attachments, providerName }) {
  const { items, notices, pendingConsentCount } = attachments;
  if (items.length === 0 && notices.length === 0) return null;

  return (
    <div className="chat-attachments">
      {notices.length > 0 && (
        <div className="chat-notice" role="alert">
          <span>{notices.join(' ')}</span>
          <button type="button" onClick={attachments.dismissNotices}>Tutup</button>
        </div>
      )}
      {items.length > 0 && (
        <>
          <ul className="chat-att-list" aria-label="Lampiran pesan">
            {items.map(item => (
              <AttachmentCard
                key={item.id}
                item={item}
                providerName={providerName}
                onRemove={attachments.remove}
                onConsent={attachments.setConsent}
              />
            ))}
          </ul>
          <div className="chat-att-foot">
            <span>Dibaca di perangkatmu. Teks hanya dikirim bersama pesan ini, setelah kamu izinkan.</span>
            {pendingConsentCount >= 2 && (
              <button type="button" className="chat-att-link" onClick={attachments.consentAll}>
                Izinkan semua berkas
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

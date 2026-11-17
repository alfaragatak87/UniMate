import { useState } from 'react';
import { Check, Edit2, MessageSquare, Pin, Plus, Search, Trash2, X } from 'lucide-react';

/* Bilah samping riwayat sesi: cari, ganti nama, sematkan, hapus. Di layar kecil menjadi laci. */
export default function ChatSidebar({
  sessions,
  activeSessionId,
  searchQuery,
  isOpen,
  onClose,
  onSearch,
  onNew,
  onSelect,
  onRename,
  onDelete,
  onTogglePin,
}) {
  const [editingId, setEditingId] = useState(null);
  const [titleDraft, setTitleDraft] = useState('');

  const startRename = session => {
    setEditingId(session.id);
    setTitleDraft(session.title);
  };
  const saveRename = async id => {
    const title = titleDraft.trim();
    if (title) await onRename(id, title);
    setEditingId(null);
  };

  return (
    <>
      <div className={`chat-scrim${isOpen ? ' is-open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`chat-sidebar${isOpen ? ' is-open' : ''}`} aria-label="Riwayat percakapan">
        <div className="chat-sidebar-head">
          <button type="button" className="chat-new-btn" onClick={onNew}>
            <Plus size={16} /> Obrolan Baru
          </button>
          <label className="chat-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="text"
              placeholder="Cari percakapan..."
              aria-label="Cari percakapan"
              value={searchQuery}
              onChange={event => onSearch(event.target.value)}
            />
          </label>
        </div>

        <div className="chat-session-list">
          {sessions.length === 0 ? (
            <div className="chat-session-empty">
              <MessageSquare size={28} style={{ opacity: 0.5 }} aria-hidden="true" />
              <div>Belum ada riwayat percakapan.</div>
            </div>
          ) : sessions.map(session => {
            const isActive = session.id === activeSessionId;
            if (editingId === session.id) {
              return (
                <div key={session.id} className="chat-session is-active">
                  <div className="chat-session-rename">
                    <input
                      type="text"
                      value={titleDraft}
                      aria-label="Nama percakapan"
                      autoFocus
                      onChange={event => setTitleDraft(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === 'Enter') saveRename(session.id);
                        if (event.key === 'Escape') setEditingId(null);
                      }}
                    />
                    <button type="button" className="chat-icon-btn" aria-label="Simpan nama" onClick={() => saveRename(session.id)}>
                      <Check size={14} />
                    </button>
                    <button type="button" className="chat-icon-btn" aria-label="Batal ganti nama" onClick={() => setEditingId(null)}>
                      <X size={14} />
                    </button>
                  </div>
                </div>
              );
            }
            return (
              <div key={session.id} className={`chat-session${isActive ? ' is-active' : ''}`}>
                <button
                  type="button"
                  className="chat-session-main"
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => onSelect(session.id)}
                >
                  {session.isPinned
                    ? <Pin size={13} style={{ color: '#f59e0b', transform: 'rotate(45deg)', flexShrink: 0 }} aria-hidden="true" />
                    : <MessageSquare size={14} style={{ flexShrink: 0, opacity: 0.6 }} aria-hidden="true" />}
                  <span className="chat-session-title" title={session.title}>{session.title}</span>
                </button>
                <div className="chat-session-actions">
                  <button
                    type="button"
                    className="chat-icon-btn"
                    aria-label={session.isPinned ? 'Lepas sematan' : 'Sematkan obrolan'}
                    onClick={() => onTogglePin(session.id)}
                  >
                    <Pin size={13} />
                  </button>
                  <button type="button" className="chat-icon-btn" aria-label="Ganti nama" onClick={() => startRename(session)}>
                    <Edit2 size={13} />
                  </button>
                  <button
                    type="button"
                    className="chat-icon-btn chat-icon-btn--danger"
                    aria-label="Hapus percakapan"
                    onClick={() => onDelete(session.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}

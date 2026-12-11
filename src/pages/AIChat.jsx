/**
 * src/pages/AIChat.jsx
 *
 * Halaman penuh AI Chat UniMate, bertata letak ala asisten AI modern:
 * - Bilah samping riwayat sesi (cari, ganti nama, sematkan, hapus); menjadi laci di layar kecil.
 * - Percakapan: pesan pengguna sebagai gelembung, jawaban AI sebagai teks lebar dengan Markdown.
 * - Kotak input dengan pemilih model, tombol kirim, dan persetujuan privasi yang terlihat.
 * - Persistensi otomatis ke UniMateChatVault (IndexedDB) lewat useAIChat.
 */

import { useEffect, useRef, useState } from 'react';
import { Loader2, PanelLeft, Sparkles } from 'lucide-react';
import { useAIChat } from '../hooks/useAIChat';
import { useChatAttachments } from '../hooks/useChatAttachments';
import ChatComposer from '../components/aichat/ChatComposer';
import ChatMessage from '../components/aichat/ChatMessage';
import ChatSidebar from '../components/aichat/ChatSidebar';
import ChatDesktopOnly from '../components/aichat/ChatDesktopOnly';
import { isDesktopAIAvailable } from '../services/aiClient';
import './aichat.css';

const SUGGESTIONS = Object.freeze([
  'Bantu aku susun jadwal belajar minggu ini',
  'Jelaskan konsep yang sulit dengan bahasa sederhana',
  'Bantu buat outline skripsi',
  'Tulis email sopan untuk dosen pembimbing',
]);

// Di Web/PWA tidak ada jembatan AI, jadi tampilkan penjelasan, bukan obrolan yang tidak bisa mengirim.
export default function AIChat() {
  return isDesktopAIAvailable() ? <AIChatView /> : <ChatDesktopOnly />;
}

function AIChatView() {
  const {
    sessions,
    activeSessionId,
    activeSession,
    messages,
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
  } = useAIChat();

  const attachments = useChatAttachments();
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const streamRef = useRef(null);
  const inputRef = useRef(null);

  // Gulung hanya area percakapan (scrollIntoView akan ikut menggulung seluruh halaman).
  useEffect(() => {
    const stream = streamRef.current;
    if (stream) stream.scrollTo({ top: stream.scrollHeight, behavior: 'smooth' });
  }, [messages, isSending]);

  const lastBotIndex = messages.reduce((found, message, index) => (message.role === 'bot' ? index : found), -1);
  const lastUserMessage = [...messages].reverse().find(message => message.role === 'user');
  const lastUserText = lastUserMessage?.text ?? '';
  // Teks berkas tidak disimpan di riwayat, jadi pertanyaan berlampiran tidak bisa ditanya ulang apa adanya.
  const canRetryLast = Boolean(lastUserText) && !(lastUserMessage?.attachments?.length > 0);

  const handleSend = async text => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    const options = { attachments: attachments.summaries, attachmentPayload: attachments.payload };
    setDraft('');
    attachments.clear();
    await sendMessage(trimmed, options);
  };

  const handleRetry = async () => {
    if (canRetryLast) await sendMessage(lastUserText);
  };

  const handleSelect = id => {
    selectSession(id);
    setHistoryOpen(false);
  };

  const handleNew = async () => {
    await startNewSession();
    setHistoryOpen(false);
    inputRef.current?.focus();
  };

  const handleDelete = async id => {
    if (window.confirm('Hapus sesi obrolan ini dari penyimpanan lokal?')) await removeSession(id);
  };

  const handleSuggestion = text => {
    setDraft(text);
    inputRef.current?.focus();
  };

  return (
    <div className="chat-page">
      <ChatSidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        searchQuery={searchQuery}
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSearch={handleSearch}
        onNew={handleNew}
        onSelect={handleSelect}
        onRename={renameSession}
        onDelete={handleDelete}
        onTogglePin={togglePin}
      />

      <main className="chat-main">
        <header className="chat-header">
          <button
            type="button"
            className="chat-icon-btn chat-history-toggle"
            aria-label="Buka riwayat percakapan"
            onClick={() => setHistoryOpen(true)}
          >
            <PanelLeft size={18} />
          </button>
          <div className="chat-avatar chat-avatar--lg" aria-hidden="true"><Sparkles size={18} /></div>
          <div className="chat-header-text">
            <h2 className="chat-header-title">{activeSession?.title || 'UniMate AI Assistant'}</h2>
            <div className="chat-header-sub">Tersimpan di penyimpanan lokal</div>
          </div>
        </header>

        <div className="chat-stream" ref={streamRef}>
          {isLoadingSession ? (
            <div className="chat-loading"><Loader2 size={24} className="animate-spin" /></div>
          ) : messages.length === 0 && !isSending ? (
            <div className="chat-empty">
              <div className="chat-avatar chat-avatar--lg" style={{ margin: '0 auto' }} aria-hidden="true">
                <Sparkles size={20} />
              </div>
              <h3>Ada yang bisa kubantu hari ini?</h3>
              <p>Tanyakan tugas, jadwal kuliah, rancangan skripsi, atau minta bantuan koding.</p>
              <div className="chat-suggestions">
                {SUGGESTIONS.map(text => (
                  <button key={text} type="button" className="chat-suggestion" onClick={() => handleSuggestion(text)}>
                    {text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="chat-thread" aria-live="polite">
              {messages.map((message, index) => (
                <ChatMessage
                  key={message.id || index}
                  message={message}
                  canRetry={index === lastBotIndex && index === messages.length - 1 && !isSending && canRetryLast}
                  onRetry={handleRetry}
                />
              ))}
              {isSending && (
                <div className="chat-msg-ai" role="status" aria-label="UniMate AI sedang menjawab">
                  <div className="chat-avatar" aria-hidden="true"><Sparkles size={15} /></div>
                  <div className="chat-typing"><span /><span /><span /></div>
                </div>
              )}
            </div>
          )}
        </div>

        <ChatComposer
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          isSending={isSending}
          selection={selection}
          onSelectionChange={setSelection}
          preferenceStatus={preferenceStatus}
          onRefreshUsage={refreshPreferenceStatus}
          attachments={attachments}
          inputRef={inputRef}
        />
      </main>
    </div>
  );
}

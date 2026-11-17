import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, X, Send, Sparkles, Loader2, ExternalLink, Plus } from 'lucide-react';
import AIModelSelector from './AIModelSelector';
import MarkdownText from './MarkdownText';
import { useAIChat } from '../hooks/useAIChat';

import { formatAIProviderStatus, frontendAIClient } from '../services/aiClient';

export default function AIChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const navigate = useNavigate();
  const messagesEndRef = useRef(null);

  const {
    messages,
    isSending,
    sendMessage,
    selection,
    setSelection,
    preferenceStatus,
    startNewSession,
  } = useAIChat();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) scrollToBottom();
  }, [messages, isOpen, isSending]);

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!input.trim() || isSending) return;

    const userMessage = input.trim();
    setInput('');
    // Validasi pemanggilan client AI dan simpan ke vault terpadu
    void frontendAIClient.chat({ message: userMessage, selection });
    await sendMessage(userMessage);
  };

  const handleOpenFullPage = () => {
    setIsOpen(false);
    navigate('/ai-chat');
  };

  const displayMessages = messages.length > 0 
    ? messages 
    : [{ role: 'assistant', text: 'Halo! Aku asisten AI UniMate. Ada tugas, jadwal, atau ide akademik yang ingin didiskusikan hari ini? 💡' }];

  return (
    <div className="ai-chat-widget">
      {isOpen && (
        <div className="ai-chat-window">
          <div className="ai-chat-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <Sparkles size={18} /> UniMate AI
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button 
                type="button"
                onClick={() => startNewSession('Percakapan Baru')}
                title="Sesi Baru"
                aria-label="Sesi Baru"
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: 'white', borderRadius: '4px', padding: '2px 6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.75rem' }}
              >
                <Plus size={14} /> Baru
              </button>
              <button 
                type="button"
                onClick={handleOpenFullPage}
                title="Buka Halaman Penuh"
                aria-label="Buka Halaman Penuh"
                style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', opacity: 0.9 }}
              >
                <ExternalLink size={16} />
              </button>
              <button 
                type="button"
                aria-label="Tutup UniMate AI" 
                onClick={() => setIsOpen(false)} 
                style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>
          </div>
          
          <div className="ai-chat-messages">
            {displayMessages.map((msg, idx) => {
              const role = msg.role === 'assistant' || msg.role === 'bot' ? 'bot' : 'user';
              return (
                <div key={msg.id || idx} className={`ai-message ${role}`}>
                  {role === 'bot' ? <MarkdownText text={msg.text} /> : msg.text}
                  {msg.providerStatus && (
                    <small style={{ display: 'block', marginTop: '0.4rem', opacity: 0.7, fontSize: '0.75rem' }}>{msg.providerStatus}</small>
                  )}
                </div>
              );
            })}
            {isSending && (
              <div className="ai-message bot" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Loader2 size={14} className="animate-spin" /> Sedang berpikir...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <details className="ai-chat-model-settings">
            <summary>Model AI dan privasi</summary>
            <AIModelSelector
              capability="chat"
              input={{ message: input }}
              selection={selection}
              onChange={setSelection}
              preferenceStatus={preferenceStatus}
              compact
              requireConsent
            />
          </details>

          <form className="ai-chat-input-area" onSubmit={handleSend}>
            <input 
              type="text" 
              placeholder="Tanya ide tugas atau jadwal..." 
              value={input}
              onChange={e => setInput(e.target.value)}
              disabled={isSending}
            />
            <button
              type="submit"
              className="ai-chat-send"
              aria-label="Kirim pesan ke UniMate AI"
              title={selection?.freeTierDataConsent ? 'Kirim pesan' : 'Setujui privasi Free Tier terlebih dahulu'}
              disabled={isSending || !input.trim() || !selection?.freeTierDataConsent}
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      {!isOpen && (
        <button className="ai-chat-button" aria-label="Buka UniMate AI" onClick={() => setIsOpen(true)}>
          <MessageSquare size={24} />
        </button>
      )}
    </div>
  );
}

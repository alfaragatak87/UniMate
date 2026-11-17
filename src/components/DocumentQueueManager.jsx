/**
 * src/components/DocumentQueueManager.jsx
 *
 * Komponen manajemen antrean multi-dokumen pintar untuk AI Scanner 2.0.
 * Mengelola antrean file, status sekuensial, pembatalan, dan pergantian dokumen aktif.
 */

import React from 'react';
import { Layers, FileText, CheckCircle2, Clock, X, AlertCircle, Play, Pause } from 'lucide-react';

export default function DocumentQueueManager({
  queue = [],
  activeQueueIndex = 0,
  onSelectQueueItem,
  onRemoveQueueItem,
  onCancelQueue,
  isProcessing = false,
}) {
  if (!queue || queue.length <= 1) return null;

  const completedCount = queue.filter(item => item.status === 'done').length;
  const progressPercent = Math.round((completedCount / queue.length) * 100);

  return (
    <div className="document-queue-manager" style={{
      background: 'var(--card-bg)',
      border: '1px solid var(--border-color)',
      borderRadius: '12px',
      padding: '0.875rem 1rem',
      marginBottom: '1rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.75rem',
    }}>
      {/* Header bar antrean */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Layers size={18} style={{ color: 'var(--primary-color)' }} />
          <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)' }}>
            Antrean Multi-Dokumen ({completedCount}/{queue.length} Selesai)
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {isProcessing && (
            <button
              type="button"
              onClick={onCancelQueue}
              className="btn btn-outline"
              style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', color: '#ef4444' }}
              title="Batalkan seluruh proses antrean"
            >
              Hentikan Antrean
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div style={{ width: '100%', height: '5px', background: 'var(--bg-color)', borderRadius: '3px', overflow: 'hidden' }}>
        <div style={{
          width: `${progressPercent}%`,
          height: '100%',
          background: 'var(--primary-color)',
          borderRadius: '3px',
          transition: 'width 0.3s ease',
        }} />
      </div>

      {/* Daftar Item Antrean */}
      <div style={{ display: 'flex', gap: '0.5rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
        {queue.map((item, idx) => {
          const isActive = idx === activeQueueIndex;
          const isDone = item.status === 'done';
          const isCurrentProcessing = item.status === 'processing';
          const isFailed = item.status === 'error';

          return (
            <div
              key={item.id || idx}
              onClick={() => onSelectQueueItem && onSelectQueueItem(idx)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.4rem 0.75rem',
                borderRadius: '8px',
                border: isActive ? '1.5px solid var(--primary-color)' : '1px solid var(--border-color)',
                background: isActive ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-color)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                fontSize: '0.8rem',
                flexShrink: 0,
                transition: 'all 0.15s ease',
              }}
            >
              {isDone ? (
                <CheckCircle2 size={14} color="#16a34a" />
              ) : isCurrentProcessing ? (
                <Clock size={14} className="spin-anim" color="var(--primary-color)" />
              ) : isFailed ? (
                <AlertCircle size={14} color="#ef4444" />
              ) : (
                <FileText size={14} color="var(--text-muted)" />
              )}

              <span style={{
                maxWidth: '130px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                fontWeight: isActive ? 600 : 400,
                color: isActive ? 'var(--primary-color)' : 'var(--text-main)',
              }}>
                {item.file?.name || `Dokumen ${idx + 1}`}
              </span>

              {!isProcessing && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveQueueItem && onRemoveQueueItem(idx);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    color: 'var(--text-muted)',
                    marginLeft: '0.25rem',
                  }}
                  title="Hapus dari antrean"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

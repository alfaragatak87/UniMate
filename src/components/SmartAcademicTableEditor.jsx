/**
 * src/components/SmartAcademicTableEditor.jsx
 *
 * Komponen editor tabel pintar untuk hasil ekstraksi jadwal kuliah, KRS, dan KHS SIAKAD.
 * Mendukung:
 * 1. Inline cell editing (kode mk, nama, sks, kelas, hari, jam, ruang, dosen).
 * 2. Deteksi low-confidence / data meragukan dengan highlight visual ramah.
 * 3. Tambah baris baru, hapus baris, dan pembersihan otomatis.
 * 4. Perhitungan total SKS real-time.
 */

import React, { useState } from 'react';
import { Plus, Trash2, AlertCircle, CheckCircle2, Clock, MapPin, User, BookOpen } from 'lucide-react';

const HARI_LIST = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

export default function SmartAcademicTableEditor({ courses = [], onChange }) {
  const [editingCell, setEditingCell] = useState(null); // { rowIndex, field }

  const handleCellChange = (index, field, value) => {
    const updated = [...courses];
    updated[index] = {
      ...updated[index],
      [field]: field === 'sks' ? (parseInt(value, 10) || 0) : value,
    };
    onChange(updated);
  };

  const handleAddRow = () => {
    const newRow = {
      code: '',
      name: 'Mata Kuliah Baru',
      sks: 3,
      class: 'A',
      day: 'Senin',
      timeStart: '08:00',
      timeEnd: '10:30',
      room: '',
      lecturer: '',
    };
    onChange([...courses, newRow]);
  };

  const handleRemoveRow = (index) => {
    const updated = courses.filter((_, i) => i !== index);
    onChange(updated);
  };

  // Validasi sederhana untuk mendeteksi data meragukan (low confidence)
  const isSuspicious = (course) => {
    const warnings = [];
    if (!course.name || course.name.trim().length < 3) warnings.push('Nama mata kuliah terlalu pendek atau kosong');
    if (!course.sks || course.sks <= 0 || course.sks > 8) warnings.push('SKS tidak lazim (harus 1-8)');
    if (course.timeStart && !/^\d{1,2}[:.]\d{2}$/.test(course.timeStart.trim())) warnings.push('Format jam mulai tidak standar (contoh: 08:00)');
    if (course.timeEnd && !/^\d{1,2}[:.]\d{2}$/.test(course.timeEnd.trim())) warnings.push('Format jam selesai tidak standar (contoh: 10:30)');
    return warnings;
  };

  const totalSks = courses.reduce((acc, c) => acc + (parseInt(c.sks, 10) || 0), 0);

  return (
    <div className="smart-table-editor" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '100%' }}>
      {/* Header bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-main)' }}>
            Daftar Mata Kuliah &amp; Jadwal ({courses.length})
          </span>
          <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.1)', color: '#2563eb', fontWeight: 600 }}>
            Total SKS: {totalSks}
          </span>
        </div>
        <button
          type="button"
          onClick={handleAddRow}
          className="btn btn-outline"
          style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
        >
          <Plus size={14} /> Tambah Baris Manual
        </button>
      </div>

      {/* Tabel */}
      <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px', background: 'var(--card-bg)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: 'var(--bg-color)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)' }}>
              <th style={{ padding: '0.6rem 0.5rem', width: '36px', textAlign: 'center' }}>No</th>
              <th style={{ padding: '0.6rem 0.5rem', minWidth: '90px' }}>Kode MK</th>
              <th style={{ padding: '0.6rem 0.5rem', minWidth: '180px' }}>Nama Mata Kuliah</th>
              <th style={{ padding: '0.6rem 0.5rem', width: '60px', textAlign: 'center' }}>SKS</th>
              <th style={{ padding: '0.6rem 0.5rem', width: '65px', textAlign: 'center' }}>Kelas</th>
              <th style={{ padding: '0.6rem 0.5rem', minWidth: '95px' }}>Hari</th>
              <th style={{ padding: '0.6rem 0.5rem', minWidth: '130px' }}>Waktu</th>
              <th style={{ padding: '0.6rem 0.5rem', minWidth: '100px' }}>Ruangan</th>
              <th style={{ padding: '0.6rem 0.5rem', minWidth: '140px' }}>Dosen Pengampu</th>
              <th style={{ padding: '0.6rem 0.5rem', width: '40px', textAlign: 'center' }}>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {courses.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Tidak ada mata kuliah atau jadwal terdeteksi pada dokumen ini.
                </td>
              </tr>
            ) : (
              courses.map((course, idx) => {
                const warnings = isSuspicious(course);
                const hasWarning = warnings.length > 0;

                return (
                  <tr
                    key={idx}
                    style={{
                      borderBottom: '1px solid var(--border-color)',
                      backgroundColor: hasWarning ? 'rgba(234, 179, 8, 0.04)' : 'transparent',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    {/* No */}
                    <td style={{ padding: '0.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      {idx + 1}
                    </td>

                    {/* Kode MK */}
                    <td style={{ padding: '0.4rem 0.5rem' }}>
                      <input
                        type="text"
                        value={course.code || ''}
                        placeholder="KODE"
                        onChange={(e) => handleCellChange(idx, 'code', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.25rem 0.4rem',
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)',
                          background: 'transparent',
                          fontSize: '0.8rem',
                          fontFamily: 'monospace',
                        }}
                      />
                    </td>

                    {/* Nama MK */}
                    <td style={{ padding: '0.4rem 0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <input
                          type="text"
                          value={course.name || ''}
                          placeholder="Nama Mata Kuliah"
                          onChange={(e) => handleCellChange(idx, 'name', e.target.value)}
                          style={{
                            width: '100%',
                            padding: '0.25rem 0.4rem',
                            borderRadius: '4px',
                            border: hasWarning && (!course.name || course.name.length < 3) ? '1px solid #eab308' : '1px solid var(--border-color)',
                            background: 'transparent',
                            fontSize: '0.825rem',
                            fontWeight: 500,
                          }}
                        />
                        {hasWarning && (
                          <span title={warnings.join(' • ')} style={{ color: '#ca8a04', cursor: 'help' }}>
                            <AlertCircle size={14} />
                          </span>
                        )}
                      </div>
                    </td>

                    {/* SKS */}
                    <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                      <input
                        type="number"
                        min="1"
                        max="12"
                        value={course.sks ?? ''}
                        placeholder="SKS"
                        onChange={(e) => handleCellChange(idx, 'sks', e.target.value)}
                        style={{
                          width: '45px',
                          padding: '0.25rem 0.3rem',
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)',
                          background: 'transparent',
                          fontSize: '0.8rem',
                          textAlign: 'center',
                          fontWeight: 600,
                        }}
                      />
                    </td>

                    {/* Kelas */}
                    <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                      <input
                        type="text"
                        value={course.class || ''}
                        placeholder="A"
                        onChange={(e) => handleCellChange(idx, 'class', e.target.value)}
                        style={{
                          width: '45px',
                          padding: '0.25rem 0.3rem',
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)',
                          background: 'transparent',
                          fontSize: '0.8rem',
                          textAlign: 'center',
                        }}
                      />
                    </td>

                    {/* Hari */}
                    <td style={{ padding: '0.4rem 0.5rem' }}>
                      <select
                        value={course.day || ''}
                        onChange={(e) => handleCellChange(idx, 'day', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.25rem 0.3rem',
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)',
                          background: 'var(--card-bg)',
                          color: 'var(--text-main)',
                          fontSize: '0.8rem',
                        }}
                      >
                        <option value="">-</option>
                        {HARI_LIST.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </td>

                    {/* Waktu (Start - End) */}
                    <td style={{ padding: '0.4rem 0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                        <input
                          type="text"
                          value={course.timeStart || ''}
                          placeholder="08:00"
                          onChange={(e) => handleCellChange(idx, 'timeStart', e.target.value)}
                          style={{
                            width: '52px',
                            padding: '0.25rem 0.2rem',
                            borderRadius: '4px',
                            border: '1px solid var(--border-color)',
                            background: 'transparent',
                            fontSize: '0.775rem',
                            textAlign: 'center',
                            fontFamily: 'monospace',
                          }}
                        />
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>-</span>
                        <input
                          type="text"
                          value={course.timeEnd || ''}
                          placeholder="10:30"
                          onChange={(e) => handleCellChange(idx, 'timeEnd', e.target.value)}
                          style={{
                            width: '52px',
                            padding: '0.25rem 0.2rem',
                            borderRadius: '4px',
                            border: '1px solid var(--border-color)',
                            background: 'transparent',
                            fontSize: '0.775rem',
                            textAlign: 'center',
                            fontFamily: 'monospace',
                          }}
                        />
                      </div>
                    </td>

                    {/* Ruangan */}
                    <td style={{ padding: '0.4rem 0.5rem' }}>
                      <input
                        type="text"
                        value={course.room || ''}
                        placeholder="Lab / R.201"
                        onChange={(e) => handleCellChange(idx, 'room', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.25rem 0.4rem',
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)',
                          background: 'transparent',
                          fontSize: '0.8rem',
                        }}
                      />
                    </td>

                    {/* Dosen */}
                    <td style={{ padding: '0.4rem 0.5rem' }}>
                      <input
                        type="text"
                        value={course.lecturer || ''}
                        placeholder="Nama Dosen"
                        onChange={(e) => handleCellChange(idx, 'lecturer', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.25rem 0.4rem',
                          borderRadius: '4px',
                          border: '1px solid var(--border-color)',
                          background: 'transparent',
                          fontSize: '0.8rem',
                        }}
                      />
                    </td>

                    {/* Aksi Hapus */}
                    <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        title="Hapus mata kuliah ini"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          padding: '4px',
                          borderRadius: '4px',
                        }}
                        onMouseOver={(e) => (e.currentTarget.style.color = '#ef4444')}
                        onMouseOut={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
        <CheckCircle2 size={13} color="#16a34a" />
        Koreksi pada tabel ini akan langsung digunakan saat disimpan ke Semester atau Jadwal Kuliah.
      </small>
    </div>
  );
}

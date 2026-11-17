import { useState, useRef, useEffect, useId } from 'react';
import { useAppContext } from '../context/AppContext';
import { User, Settings as SettingsIcon, RefreshCw, Trophy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const PROFILE_FIELD_COUNT = 8;

export default function ProfileBadge() {
  const { userName, instansiNickname, semesterProfile: semester, profilePicture, tasks, fullName, nim, instansi, jurusan, academicCalendar } = useAppContext();

  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const closeAndFocusTrigger = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && isOpen) {
      event.stopPropagation();
      closeAndFocusTrigger();
    }
  };

  // Menutup saat fokus keyboard pindah keluar dari tombol dan menunya.
  const handleBlur = (event) => {
    if (isOpen && !containerRef.current?.contains(event.relatedTarget)) setIsOpen(false);
  };

  const completedTasksCount = tasks.filter(t => t.done === true || t.status === 'done').length;
  const isGoldFrame = completedTasksCount >= 3;

  const calendar = academicCalendar ?? {};
  const filledFields = [
    userName && userName !== 'Mahasiswa',
    fullName && fullName.trim() !== '',
    nim && nim.trim() !== '',
    instansi && instansi.trim() !== '',
    jurusan && jurusan.trim() !== '',
    calendar.krs,
    calendar.uts,
    calendar.uas,
  ].filter(Boolean).length;
  // Kelengkapan profil dinyatakan dengan teks (bukan hanya warna cincin avatar).
  const completionText = filledFields === PROFILE_FIELD_COUNT ? 'Profil lengkap' : `Profil ${filledFields} dari ${PROFILE_FIELD_COUNT} terisi`;
  const roleText = instansiNickname ? instansiNickname : `Semester ${semester}`;

  const handleNavigate = (path) => {
    navigate(path);
    setIsOpen(false);
  };

  return (
    <div className="profile-container" ref={containerRef} onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        type="button"
        ref={triggerRef}
        className="profile-badge"
        onClick={() => setIsOpen(!isOpen)}
        title="Menu Profil"
        aria-label={`${userName} ${roleText}, menu profil. ${completionText}.`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
      >
        <span className="profile-info">
          <span className="profile-name">{userName}</span>
          <span className="profile-role">{roleText}</span>
        </span>
        <span className={`profile-avatar${isGoldFrame ? ' gold-frame-container' : ''}`}>
          <span className={`profile-avatar-inner${isGoldFrame ? ' gold-frame' : ''}`}>
            {profilePicture ? (
              <img src={profilePicture} alt="" className="profile-avatar-img" />
            ) : (
              <User size={20} aria-hidden="true" />
            )}
          </span>
          {isGoldFrame && <Trophy size={12} className="profile-trophy" aria-hidden="true" />}
        </span>
      </button>

      {isOpen && (
        <div id={menuId} className="profile-dropdown">
          <p className="profile-completion">
            {completionText}
            {isGoldFrame && <span className="profile-completion-extra">Bingkai emas aktif: tiga tugas selesai.</span>}
          </p>
          <button type="button" className="dropdown-item profile-dropdown-item" onClick={() => handleNavigate('/profile')}>
            <User size={16} aria-hidden="true" />
            Profil Saya
          </button>
          <button type="button" className="dropdown-item profile-dropdown-item" onClick={() => handleNavigate('/sync')}>
            <RefreshCw size={16} aria-hidden="true" />
            Device Sync
          </button>
          <button type="button" className="dropdown-item profile-dropdown-item" onClick={() => handleNavigate('/settings')}>
            <SettingsIcon size={16} aria-hidden="true" />
            Settings
          </button>
        </div>
      )}
    </div>
  );
}

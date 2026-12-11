import { useState, useEffect, useRef } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, BookOpen, CheckSquare, GraduationCap, BarChart2, Scan, Minus, X, Maximize2, Minimize2, Square, Calendar, Moon, Sun, Briefcase, RefreshCw, ChevronLeft, ChevronRight, MessageSquare, Ellipsis } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import LiveClockWidget from './LiveClockWidget';
import DesktopWidget from './DesktopWidget';
import ProfileBadge from './ProfileBadge';
import AIChatWidget from './AIChatWidget';
import Modal from './Modal';
import { useDeadlineReminders } from '../hooks/useDeadlineReminders';
import { isDesktopAIAvailable } from '../services/aiClient';
import './layout.css';
import '../brand-scope.css';

// Semester mulai menu Thesis Tracker tampil.
const THESIS_MIN_SEMESTER = 5;

// Helper to check missing documents (sync with Semesters.jsx logic)
function getMissingDocuments(sem) {
  if (sem.status === 'future') return [];
  let rawDocs = sem.documents || [];
  if (rawDocs.length === 0 && sem.originalFile) rawDocs = [{ type: sem.documentType || 'Dokumen Semester' }];
  const currentDocs = rawDocs.map(d => (d.type || '').toLowerCase());
  const missing = [];

  if (!currentDocs.some(d => d.includes('krs'))) missing.push('KRS');
  if (!currentDocs.some(d => d.includes('mingguan'))) missing.push('Jadwal Mingguan');
  if (!currentDocs.some(d => d.includes('ujian') || d.includes('uts') || d.includes('uas'))) missing.push('Jadwal Ujian');
  if (sem.status === 'past' && !currentDocs.some(d => d.includes('khs') && !d.includes('rekap'))) missing.push('KHS');
  return missing;
}

function NavFlag({ flag }) {
  return (
    <span className={`nav-flag nav-flag--${flag.tone}`} title={flag.title}>
      <span className="nav-flag-dot" aria-hidden="true" />
      <span className="nav-flag-text">Lengkapi</span>
    </span>
  );
}

export default function Layout() {
  const { semesterProfile: semester, semesters, academicPhase, isSidebarCollapsed, setIsSidebarCollapsed, isDarkMode, setIsDarkMode } = useAppContext();
  // Pengingat tenggat untuk seluruh aplikasi (sekali di sini, bukan per halaman).
  useDeadlineReminders();
  const [isWidget, setIsWidget] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [navTip, setNavTip] = useState(null);
  const location = useLocation();
  const isChatOrScanner = location.pathname.includes('/ai-scanner') || location.pathname.includes('/ai-chat');
  const isElectron = typeof window !== 'undefined' && window.electronAPI !== undefined;

  useEffect(() => {
    if (isElectron && typeof window.electronAPI?.onMaximizedChange === 'function') {
      const unsubscribe = window.electronAPI.onMaximizedChange((maximized) => {
        setIsMaximized(maximized);
      });
      if (typeof window.electronAPI?.isWindowMaximized === 'function') {
        window.electronAPI.isWindowMaximized().then(setIsMaximized).catch(() => {});
      }
      return unsubscribe;
    }
  }, [isElectron]);

  // Pull to refresh state
  const [pullStart, setPullStart] = useState(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const mainContentRef = useRef(null);
  const navRef = useRef(null);

  // Bar navigasi bawah bisa menggulir di dalam dirinya (layar kecil): jaga item aktif tetap terlihat.
  useEffect(() => {
    const activeItem = navRef.current?.querySelector('.nav-item.active');
    activeItem?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [location.pathname, isWidget]);

  // Tooltip mode lipat: Escape menutupnya (WCAG 1.4.13), dan berpindah halaman juga.
  useEffect(() => {
    if (navTip === null) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setNavTip(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [navTip]);

  useEffect(() => {
    setNavTip(null);
  }, [location.pathname, isSidebarCollapsed]);

  const handleTouchStart = (e) => {
    // Seretan di dalam modal atau jendela chat bukan permintaan segarkan: memuat ulang halaman menghapus draf dan percakapan.
    if (e.target instanceof Element && e.target.closest('.modal-overlay, .confirm-overlay, .ai-chat-window')) return;
    if (mainContentRef.current && mainContentRef.current.scrollTop === 0) {
      setPullStart(e.touches[0].clientY);
    }
  };

  const handleTouchMove = (e) => {
    if (pullStart !== null) {
      const distance = e.touches[0].clientY - pullStart;
      if (distance > 0 && distance < 150) {
        setPullDistance(distance);
      }
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance > 60) {
      setIsRefreshing(true);
      setTimeout(() => window.location.reload(), 500);
    } else {
      setPullDistance(0);
    }
    setPullStart(null);
  };

  // Calculate sidebar warnings
  const currentSem = semesters.find(s => s.status === 'current');
  const isJadwalWarning = academicPhase !== 'libur' && (currentSem ? (!currentSem.courses || currentSem.courses.length === 0) : true);

  const isSemestersWarning = semesters.some(sem => {
    if (sem.status === 'future') return false;
    if (!sem.courses || sem.courses.length === 0) return true;
    if (sem.status === 'past' && (!sem.gpa || sem.gpa <= 0)) return true;
    if (getMissingDocuments(sem).length > 0) return true;
    return false;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.body.classList.add('dark');
    } else {
      document.body.classList.remove('dark');
    }
  }, [isDarkMode]);

  const toggleWidgetMode = () => {
    if (isElectron) {
      const nextState = !isWidget;
      setIsWidget(nextState);
      window.electronAPI.setWidgetMode(nextState);
      if (nextState) {
        document.body.classList.add('widget-mode');
      } else {
        document.body.classList.remove('widget-mode');
      }
    }
  };

  const handleMinimize = () => {
    if (isElectron) window.electronAPI.minimizeWindow();
  };

  const handleToggleMaximize = () => {
    if (isElectron) window.electronAPI.toggleMaximizeWindow();
  };

  const handleClose = () => {
    if (isElectron) window.electronAPI.closeWindow();
  };

  /*
   * Menu dikelompokkan menurut pekerjaan mahasiswa. "primary" = tab utama di bilah bawah HP; sisanya masuk
   * lembar "Lainnya" supaya semua tab berlabel dan muat di 320px.
   */
  const hasDesktopAI = isDesktopAIAvailable();
  const navGroups = [
    {
      id: 'kuliah',
      label: 'Kuliah',
      items: [
        { to: '/', label: 'Dashboard', short: 'Dashboard', Icon: LayoutDashboard, primary: true },
        {
          to: '/timetable', label: 'Jadwal Kuliah', short: 'Jadwal', Icon: Calendar, primary: true,
          flag: isJadwalWarning ? { tone: 'danger', title: 'Jadwal belum lengkap', aria: 'jadwal belum lengkap' } : null,
        },
        {
          to: '/semesters', label: 'Semesters', short: 'Semesters', Icon: BookOpen, primary: true,
          flag: isSemestersWarning ? { tone: 'warning', title: 'Ada data semester yang belum lengkap', aria: 'ada data semester yang belum lengkap' } : null,
        },
        { to: '/tasks', label: 'Tasks & Files', short: 'Tasks', Icon: CheckSquare, primary: true },
      ],
    },
    {
      id: 'ruang',
      label: 'Ruang kerja',
      items: [
        { to: '/projects', label: 'Proyek', Icon: Briefcase },
        // Mulai semester 5 supaya mahasiswa bisa mencicil rencana judul skripsi lebih awal.
        ...(semester >= THESIS_MIN_SEMESTER ? [{ to: '/thesis', label: 'Thesis Tracker', Icon: GraduationCap }] : []),
        { to: '/analytics', label: 'Data Analytics', Icon: BarChart2 },
      ],
    },
    {
      id: 'asisten',
      label: 'Asisten',
      items: [
        { to: '/ai-scanner', label: 'AI Scanner', Icon: Scan },
        // AI Chat butuh jembatan Electron; di Web/PWA disembunyikan supaya tidak tampil seolah bisa dipakai.
        ...(hasDesktopAI ? [{ to: '/ai-chat', label: 'AI Chat', Icon: MessageSquare }] : []),
      ],
    },
  ];
  const moreItems = navGroups.flatMap(group => group.items).filter(item => !item.primary);
  const isMoreActive = moreItems.some(item => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));

  const showNavTip = (event, label) => {
    if (!isSidebarCollapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setNavTip({ label, top: rect.top + rect.height / 2, left: rect.right + 10 });
  };
  const hideNavTip = () => setNavTip(null);

  const navItemLabel = (item) => (item.flag ? `${item.label}, ${item.flag.aria}` : item.label);

  return (
    <div className={`app-layout${isElectron && !isWidget ? ' is-electron' : ''}`}>
      {/* Elemen fokus pertama (sebelum titlebar Electron) supaya Tab pertama langsung menawarkan lewati ke konten. */}
      {!isWidget && (
        <button type="button" className="shell-skip-link" onClick={() => mainContentRef.current?.focus()}>
          Lewati ke konten
        </button>
      )}

      {/* Custom Titlebar for Electron Frameless Window */}
      {isElectron && (
        <div className="electron-titlebar" role="group" aria-label="Kontrol Jendela">
          <div className="titlebar-drag-region" onDoubleClick={handleToggleMaximize}>
            <span className="titlebar-app-title">UniMate</span>
          </div>
          <div className="titlebar-controls">
            <button
              className="titlebar-btn titlebar-btn-widget"
              onClick={toggleWidgetMode}
              title={isWidget ? "Kembali ke Mode Penuh" : "Mode Widget Desktop"}
              aria-label={isWidget ? "Kembali ke Mode Penuh" : "Mode Widget Desktop"}
            >
              {isWidget ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
            </button>
            {!isWidget && (
              <>
                <button
                  className="titlebar-btn titlebar-btn-minimize"
                  onClick={handleMinimize}
                  title="Kecilkan"
                  aria-label="Kecilkan"
                >
                  <Minus size={14} />
                </button>
                <button
                  className="titlebar-btn titlebar-btn-maximize"
                  onClick={handleToggleMaximize}
                  title={isMaximized ? "Pulihkan" : "Perbesar"}
                  aria-label={isMaximized ? "Pulihkan" : "Perbesar"}
                >
                  {isMaximized ? (
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2">
                      <rect x="2.5" y="0.5" width="8" height="8" rx="1" />
                      <path d="M0.5 3.5V10.5C0.5 11.0523 0.947715 11.5 1.5 11.5H8.5" />
                    </svg>
                  ) : (
                    <Square size={12} strokeWidth={1.8} />
                  )}
                </button>
                <button
                  className="titlebar-btn titlebar-btn-close"
                  onClick={handleClose}
                  title="Tutup"
                  aria-label="Tutup"
                >
                  <X size={14} />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {isWidget ? (
        <DesktopWidget />
      ) : (
        <>
          {/* Sidebar */}
          <aside className={`sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`}>
            <div className="sidebar-header">
              <Link to="/" className="sidebar-logo" aria-label="UniMate, ke Dashboard">
                <img src="./favicon.svg" alt="" className="sidebar-logo-img" />
                {!isSidebarCollapsed && <span className="brand-text">UniMate</span>}
              </Link>
              <button
                className="sidebar-collapse-btn-top"
                onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                title={isSidebarCollapsed ? "Perluas Sidebar" : "Sembunyikan Sidebar"}
                aria-label={isSidebarCollapsed ? "Perluas Sidebar" : "Sembunyikan Sidebar"}
                aria-expanded={!isSidebarCollapsed}
              >
                {isSidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
              </button>
            </div>

            {/* aria-label: di layar kecil .nav-label disembunyikan di item "Lainnya", dan mode lipat hanya menampilkan ikon. */}
            <nav className="nav-links" aria-label="Menu halaman" ref={navRef}>
              <ul className="nav-list">
                {navGroups.map(group => (
                  <li key={group.id} className="nav-group-start">
                    <p className="nav-heading" id={`nav-heading-${group.id}`}>
                      <span className="nav-heading-text">{group.label}</span>
                    </p>
                    <ul className="nav-group" aria-labelledby={`nav-heading-${group.id}`}>
                      {group.items.map(item => (
                        <li key={item.to} className={`nav-entry${item.primary ? '' : ' nav-entry--more'}`}>
                          <NavLink
                            to={item.to}
                            aria-label={navItemLabel(item)}
                            className={({ isActive }) => `nav-item ${isActive || (item.to === '/' && location.pathname === '/dashboard') ? 'active' : ''}`}
                            onMouseEnter={(event) => showNavTip(event, item.label)}
                            onMouseLeave={hideNavTip}
                            onFocus={(event) => showNavTip(event, item.label)}
                            onBlur={hideNavTip}
                          >
                            <item.Icon size={20} aria-hidden="true" />
                            <span className="nav-label">{item.label}</span>
                            {item.short && <span className="nav-short" aria-hidden="true">{item.short}</span>}
                            {item.flag && <NavFlag flag={item.flag} />}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
                <li className="nav-more-entry">
                  <button
                    type="button"
                    className={`nav-item nav-more${isMoreActive ? ' active' : ''}`}
                    aria-haspopup="dialog"
                    aria-expanded={isMoreOpen}
                    onClick={() => setIsMoreOpen(true)}
                  >
                    <Ellipsis size={20} aria-hidden="true" />
                    <span className="nav-short">Lainnya</span>
                  </button>
                </li>
              </ul>
            </nav>

            {navTip && (
              <div className="nav-tip" aria-hidden="true" style={{ top: navTip.top, left: navTip.left }}>
                {navTip.label}
              </div>
            )}
          </aside>

          {/* Main Content Area */}
          <main
            className="main-content"
            tabIndex={-1}
            ref={mainContentRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {/* Pull to refresh indicator */}
            <div
              className="pull-indicator"
              style={{ height: `${pullDistance}px`, transition: pullStart === null ? 'height 0.3s ease' : 'none' }}
            >
              {isRefreshing ? (
                <div className="pull-indicator-row">
                  <RefreshCw size={18} className="spin-anim" />
                  <span>Memuat ulang...</span>
                </div>
              ) : pullDistance > 60 ? (
                <div className="pull-indicator-row">
                  <RefreshCw size={18} style={{ transform: 'rotate(180deg)', transition: 'transform 0.3s ease' }} />
                  <span>Lepas untuk refresh</span>
                </div>
              ) : pullDistance > 0 ? (
                <div className="pull-indicator-row">
                  <RefreshCw size={18} style={{ transform: `rotate(${pullDistance * 2}deg)` }} />
                  <span>Tarik ke bawah...</span>
                </div>
              ) : null}
            </div>

            <header className="top-header">
              <div className="topbar-left mobile-logo">
                <Link to="/" className="shell-logo" aria-label="UniMate, ke Dashboard">
                  <img src="./favicon.svg" alt="" className="shell-logo-img" />
                  <span className="shell-brand">UniMate</span>
                </Link>
              </div>

              <div className="top-header-actions">
                <div className="hide-on-mobile">
                  <LiveClockWidget />
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.querySelector('svg').classList.add('spin-anim');
                    setTimeout(() => window.location.reload(), 200); // slight delay to see the animation
                  }}
                  className="btn-icon shell-icon-btn hide-on-mobile"
                  title="Muat Ulang Halaman"
                  aria-label="Muat Ulang Halaman"
                >
                  <RefreshCw size={18} />
                </button>

                <button
                  type="button"
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className="btn-icon shell-icon-btn"
                  title={isDarkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
                  aria-label={isDarkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
                >
                  {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
                </button>

                <ProfileBadge />
              </div>
            </header>
            <Outlet />
            {!isChatOrScanner && hasDesktopAI && <AIChatWidget />}
          </main>

          {/* Lembar "Lainnya" (HP): menu di luar empat tab utama. */}
          <Modal isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} title="Menu lainnya" width="420px">
            <nav aria-label="Menu lainnya">
              <ul className="more-list">
                {moreItems.map(item => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      aria-label={navItemLabel(item)}
                      className={({ isActive }) => `more-link ${isActive ? 'active' : ''}`}
                      onClick={() => setIsMoreOpen(false)}
                    >
                      <item.Icon size={20} aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </Modal>
        </>
      )}
    </div>
  );
}

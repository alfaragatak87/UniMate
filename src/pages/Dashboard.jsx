import { Calendar, ChevronRight, ListChecks, Plus, ScanLine, User } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import ConfirmDialog from '../components/ConfirmDialog';
import StudyIllustration from '../components/StudyIllustration';
import { useAppContext } from '../context/AppContext';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useMinuteClock } from '../hooks/useMinuteClock';
import { Link, useNavigate } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  buildScheduleRail,
  computeAcademicStats,
  daysUntilDate,
  getTrendData,
  getTrendDomain,
  listActiveCourses,
  summarizeTasks,
} from '../utils/academicStats';
import { formatClock, getFocusState, pickNearestDeadline } from '../utils/dashboardFocus';
import { getProfileCompletion, isDefaultProfile } from '../utils/profileCompletion';
import './dashboard.css';

const STATUS_LABELS = {
  selesai: 'Selesai',
  berlangsung: 'Berlangsung',
  berikutnya: 'Berikutnya',
  'tanpa-jam': 'Jam belum diisi',
};

// Panel dashboard dibatasi supaya seluruh dashboard muat satu layar di laptop (opsi B, disetujui pemilik 17 Nov 2026).
const DASH_LIST_LIMIT = 4;
const DASH_COURSE_LIMIT = 3;

const DUE_BADGES = {
  overdue: { label: 'Terlambat', tone: 'danger' },
  today: { label: 'Hari ini', tone: 'warning' },
};

function formatShortDate(deadline) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(deadline);
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(deadline);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function getPhaseView(phase, semesterProfile, daysUntil) {
  const semesterNumber = Number.parseInt(semesterProfile, 10);
  const current = Number.isFinite(semesterNumber) ? `Semester ${semesterNumber}` : 'Semester ini';
  const next = Number.isFinite(semesterNumber) ? `Semester ${semesterNumber + 1}` : 'Semester berikutnya';
  switch (phase) {
    case 'libur':
      return daysUntil !== null
        ? { label: 'Libur semester', tone: 'success', text: daysUntil === 0 ? `${next} dimulai hari ini.` : `${next} dimulai ${daysUntil} hari lagi.` }
        : { label: 'Libur semester', tone: 'success', text: 'Tanggal semester berikutnya belum diatur.', action: { to: '/profile', label: 'Atur tanggal' } };
    case 'krs':
      return { label: 'Masa KRS', tone: 'info', text: `Unggah KRS dan jadwal mingguan ${current}.`, action: { to: '/semesters', label: 'Buka semester' } };
    case 'kuliah':
      return { label: 'Masa perkuliahan', tone: 'primary', text: `${current} berjalan.` };
    case 'uts':
      return { label: 'Ujian tengah semester', tone: 'warning', text: 'Pastikan jadwal KRU UTS sudah ada.', action: { to: '/semesters', label: 'Buka semester' } };
    case 'uas':
      return { label: 'Ujian akhir semester', tone: 'danger', text: 'Pastikan jadwal KRU UAS sudah ada.', action: { to: '/semesters', label: 'Buka semester' } };
    case 'khs':
      return { label: 'Akhir semester', tone: 'neutral', text: 'Unggah KHS dan atur tanggal libur di profil.', action: { to: '/semesters', label: 'Buka semester' } };
    default:
      return { label: 'Fase semester', tone: 'neutral', text: 'Fase belum diatur.', action: { to: '/profile', label: 'Atur di profil' } };
  }
}

function PanelLink({ to, children }) {
  return (
    <Link to={to} className="dash-link">
      {children} <ChevronRight size={16} className="dash-link-icon" aria-hidden="true" />
    </Link>
  );
}

function EmptyState({ text, action, Icon }) {
  return (
    <div className="dash-empty">
      <p className={Icon ? 'dash-empty-line' : undefined}>
        {Icon && <Icon size={20} className="dash-empty-icon" aria-hidden="true" />}
        {text}
      </p>
      {action && <PanelLink to={action.to}>{action.label}</PanelLink>}
    </div>
  );
}

// Kartu fokus: satu jawaban untuk "sekarang aku harus ke mana?" (lihat utils/dashboardFocus.js untuk semua keadaan).
/*
 * Kartu sambutan untuk pengguna baru (nama panggilan masih bawaan). Mengajak melengkapi profil supaya sapaan,
 * fase semester, dan kalender akademik sesuai. Input: completion dari getProfileCompletion, onDismiss untuk "Nanti saja".
 */
function WelcomeCard({ completion, onDismiss }) {
  const percent = Math.round((completion.filledFields / completion.totalFields) * 100);
  return (
    <section className="dash-welcome" aria-labelledby="dash-welcome-title">
      <span className="dash-welcome-icon" aria-hidden="true"><User size={20} /></span>
      <div className="dash-welcome-body">
        <h2 id="dash-welcome-title" className="dash-welcome-title">Selamat datang di UniMate!</h2>
        <p className="dash-meta">Lengkapi profilmu supaya sapaan, fase semester, dan kalender akademik sesuai denganmu.</p>
        <div className="dash-welcome-progress" role="progressbar" aria-label="Kelengkapan profil" aria-valuemin={0} aria-valuemax={completion.totalFields} aria-valuenow={completion.filledFields} aria-valuetext={`${completion.filledFields} dari ${completion.totalFields} terisi`}>
          <i style={{ width: `${percent}%` }} />
        </div>
        <p className="dash-meta dash-welcome-count">{completion.filledFields} dari {completion.totalFields} isian profil terisi</p>
      </div>
      <div className="dash-welcome-actions">
        <Link to="/profile" className="dash-action dash-action--primary">Lengkapi profil</Link>
        <button type="button" className="dash-action" onClick={onDismiss}>Nanti saja</button>
      </div>
    </section>
  );
}

// Keadaan kartu fokus yang belum menyebut tenggat; di sini tugas terdekat ditambahkan agar satu kartu menjawab "hari ini apa".
const FOCUS_WITH_TASK_LINE = new Set(['berlangsung', 'berikutnya']);

function FocusCard({ focus, urgentTask }) {
  const showTask = urgentTask && FOCUS_WITH_TASK_LINE.has(focus.kind);
  // Hitung mundur kelas berlangsung/berikutnya tampil sebagai label kecil di samping keterangan, bukan kolom terpisah.
  const countdown = focus.tone === 'primary' ? focus.hint : null;
  return (
    <section className={`dash-panel dash-focus dash-focus--${focus.tone}`} aria-labelledby="dash-focus-label">
      <div className="dash-focus-main">
        <div className="dash-focus-top">
          <h2 id="dash-focus-label" className="dash-focus-label">{focus.label}</h2>
          {countdown && <p className="dash-focus-chip">{countdown}</p>}
        </div>
        <p className="dash-focus-title">{focus.title}</p>
        {focus.detail && <p className="dash-focus-detail">{focus.detail}</p>}
        {focus.tone !== 'primary' && focus.hint && <p className="dash-meta">{focus.hint}</p>}
        {showTask && (
          <p className="dash-focus-task">
            <span className="dash-focus-task-label">Tugas terdekat</span>
            <Link to="/tasks" className="dash-focus-task-link">{urgentTask.title}</Link>
            <span className="dash-focus-task-when">{urgentTask.whenLabel}</span>
          </p>
        )}
      </div>
      {focus.actions.length > 0 && (
        <div className="dash-focus-actions">
          {focus.actions.map(action => (
            <Link key={action.to} to={action.to} className={`dash-action${action.primary ? ' dash-action--primary' : ''}`}>
              {action.label}
            </Link>
          ))}
        </div>
      )}
      <StudyIllustration className="dash-focus-art" />
    </section>
  );
}

function ScheduleRail({ rail, nowLabel, isHoliday, hasCurrentSemester }) {
  const timedCount = rail.items.filter(item => item.startMin !== null).length;
  if (rail.items.length === 0) {
    const text = isHoliday ? 'Libur semester. Tidak ada kelas.' : hasCurrentSemester ? 'Tidak ada kelas hari ini.' : 'Belum ada semester aktif.';
    const action = hasCurrentSemester || isHoliday ? { to: '/timetable', label: 'Lihat jadwal' } : { to: '/semesters', label: 'Atur semester' };
    return <EmptyState text={text} action={action} />;
  }

  const rows = [];
  rail.items.forEach((item, index) => {
    if (timedCount > 0 && index === rail.markerIndex) {
      rows.push(<li key="now" className="dash-rail-now">Sekarang · {nowLabel}</li>);
    }
    const { course } = item;
    rows.push(
      <li key={item.key} className={`dash-rail-item dash-rail-item--${item.status}`}>
        <span className="dash-rail-time">
          {item.startMin !== null ? <><time>{formatClock(item.startMin)}</time>{'–'}<time>{formatClock(item.endMin)}</time></> : <span className="dash-meta">Jam belum diisi</span>}
        </span>
        <span className="dash-rail-body">
          <span className="dash-row-title">{course.name}</span>
          <span className="dash-meta">{[course.room, item.startMin !== null ? STATUS_LABELS[item.status] : null].filter(Boolean).join(' · ')}</span>
        </span>
      </li>,
    );
  });
  if (timedCount > 0 && rail.items.length === timedCount && rail.markerIndex >= timedCount) {
    rows.push(<li key="now" className="dash-rail-now">Sekarang · {nowLabel}</li>);
  }

  return <ol className="dash-rail">{rows}</ol>;
}

function TaskList({ summary }) {
  if (summary.upcoming.length === 0) {
    return <EmptyState text="Tidak ada tugas aktif." Icon={ListChecks} action={{ to: '/tasks', label: 'Tambah tugas' }} />;
  }
  // Dashboard hanya pratinjau (terlambat lebih dulu); jumlah total ada di baris ringkas, daftar lengkap lewat "Semua tugas".
  return (
    <ul className="dash-list">
      {summary.upcoming.slice(0, DASH_LIST_LIMIT).map(task => {
        const badge = DUE_BADGES[task.dueState];
        return (
          <li key={task.id ?? task.title} className="dash-row">
            <span className="dash-row-main">
              <span className="dash-row-title">{task.title}</span>
              <span className="dash-meta">{task.course || 'Umum'}</span>
            </span>
            <span className="dash-row-aside">
              {badge && <span className={`dash-badge dash-tone-${badge.tone}`}>{badge.label}</span>}
              <span className="dash-date">{formatShortDate(task.deadline) || 'Tanpa tenggat'}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Figure({ label, estimate, value, valueClass, note, action }) {
  return (
    <div className="dash-figure">
      <p className="dash-label">{label} {estimate && <span className="dash-estimate">Perkiraan</span>}</p>
      {value !== null ? <p className={valueClass}>{value}</p> : <p className="dash-value-empty">Belum ada</p>}
      <p className="dash-meta">{note}</p>
      {action && <PanelLink to={action.to}>{action.label}</PanelLink>}
    </div>
  );
}

function SummaryPanel({ stats }) {
  const { ipk, ipkMode, countedCourses, incompleteCount, repeatedCount, sksLulus } = stats;
  let ipkNote = 'Isi nilai semester untuk melihat IPK.';
  if (ipkMode === 'estimate' && countedCourses === 0) ipkNote = 'Rata-rata IPS semester, bukan IPK berbobot.';
  else if (ipkMode === 'estimate') ipkNote = `${incompleteCount} mata kuliah bernilai belum punya SKS atau bobot.`;
  else if (ipkMode === 'exact') ipkNote = `${countedCourses} mata kuliah dihitung${repeatedCount > 0 ? `, ${repeatedCount} diulang (nilai terbaru)` : ''}.`;
  return (
    <section className="dash-panel dash-panel--summary" aria-labelledby="dash-summary-title">
      <div className="dash-panel-head">
        <h2 id="dash-summary-title" className="dash-panel-title">Ringkasan akademik</h2>
        <PanelLink to="/semesters">Nilai</PanelLink>
      </div>
      <div className="dash-figures">
        <Figure
          label="IPK kumulatif"
          estimate={ipkMode === 'estimate'}
          value={ipk !== null ? ipk.toFixed(2) : null}
          valueClass="dash-ipk-value"
          note={ipkNote}
          action={ipkMode === 'none' ? { to: '/semesters', label: 'Isi nilai' } : null}
        />
        <Figure
          label="SKS lulus"
          value={sksLulus !== null ? sksLulus : null}
          valueClass="dash-stat-value"
          note={sksLulus !== null ? 'Nilai terbaru per mata kuliah.' : 'Muncul setelah nilai diisi.'}
        />
      </div>
    </section>
  );
}

function trendSummary(points) {
  if (points.length < 2) return '';
  const last = points[points.length - 1];
  const previous = points[points.length - 2];
  const delta = last.ips - previous.ips;
  if (Math.abs(delta) < 0.005) return `IPS sama dengan ${previous.label}.`;
  return `IPS ${delta > 0 ? 'naik' : 'turun'} ${Math.abs(delta).toFixed(2)} dari ${previous.label}.`;
}

function TrendPanel({ trend }) {
  if (trend.points.length === 0) {
    return <EmptyState text="Belum ada nilai IPS." action={{ to: '/semesters', label: 'Isi nilai' }} />;
  }
  const summaryText = trend.points.map(point => `${point.label} ${point.ips.toFixed(2)}`).join(', ');
  // Nilai IPS sudah tertulis di setiap titik, jadi sumbu Y disembunyikan (di panel sempit angkanya bertumpuk dengan label).
  const { domain } = getTrendDomain(trend.points);
  const change = trendSummary(trend.points);
  if (!trend.useChart) {
    return (
      <>
        {change && <p className="dash-meta dash-trend-note">{change}</p>}
        <ul className="dash-list">
          {trend.points.map(point => (
            <li key={point.name} className="dash-row">
              <span className="dash-row-title">{point.name}</span>
              <span className="dash-number">{point.ips.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <>
      {change && <p className="dash-meta dash-trend-note">{change}</p>}
      <div className="dash-chart" role="img" aria-label={`Grafik IPS per semester: ${summaryText}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trend.points} margin={{ top: 24, right: 22, bottom: 0, left: 22 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} interval={0} tick={{ fill: 'var(--text-muted)', fontSize: 13 }} />
            <YAxis hide domain={domain} />
            <Tooltip
              cursor={{ stroke: 'var(--chart-grid)' }}
              formatter={value => [Number(value).toFixed(2), 'IPS']}
              contentStyle={{ background: 'var(--surface-solid)', border: '1px solid var(--border-color)', borderRadius: 8, fontSize: 14 }}
              labelStyle={{ color: 'var(--text-main)', fontWeight: 600 }}
              itemStyle={{ color: 'var(--primary-fg)' }}
            />
            <Line
              type="linear"
              dataKey="ips"
              stroke="var(--primary-fg)"
              strokeWidth={2}
              dot={{ r: 4, fill: 'var(--primary-fg)', stroke: 'var(--surface-solid)', strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            >
              <LabelList dataKey="ips" position="top" offset={10} formatter={value => Number(value).toFixed(2)} fill="var(--text-main)" fontSize={14} fontWeight={600} />
            </Line>
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="dash-sr-only">
        <caption>IPS per semester</caption>
        <thead><tr><th>Semester</th><th>IPS</th></tr></thead>
        <tbody>
          {trend.points.map(point => (
            <tr key={point.name}><td>{point.name}</td><td>{point.ips.toFixed(2)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ActiveCourses({ courses, hasCurrentSemester }) {
  if (courses.length === 0) {
    return (
      <EmptyState
        text={hasCurrentSemester ? 'Belum ada mata kuliah di semester aktif.' : 'Belum ada semester aktif.'}
        action={{ to: '/semesters', label: hasCurrentSemester ? 'Tambah mata kuliah' : 'Atur semester' }}
      />
    );
  }
  const totalSks = courses.reduce((sum, course) => sum + (course.sks ?? 0), 0);
  const missingSks = courses.filter(course => course.sks === null).length;
  const hiddenCount = Math.max(0, courses.length - DASH_COURSE_LIMIT);
  return (
    <>
      <ul className="dash-list">
        {courses.slice(0, DASH_COURSE_LIMIT).map(course => (
          <li key={course.key} className="dash-row">
            <span className="dash-row-title">{course.name}</span>
            <span className="dash-number">{course.sks !== null ? `${course.sks} SKS` : 'SKS belum diisi'}</span>
          </li>
        ))}
      </ul>
      <p className="dash-meta dash-total">
        Total {totalSks} SKS{missingSks > 0 ? `, ${missingSks} belum diisi` : ''}
        {hiddenCount > 0 && ` · ${hiddenCount} mata kuliah lainnya`}
      </p>
    </>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { semesters, tasks, academicPhase, hasPromptedDocs, setHasPromptedDocs, nextSemesterDate, semesterProfile, userName, fullName, nim, instansi, jurusan, academicCalendar } = useAppContext();
  const [isWelcomeDismissed, setIsWelcomeDismissed] = useLocalStorage('profile_prompt_dismissed', false);
  const [showDocPopup, setShowDocPopup] = useState(false);
  const [missingPhaseDocs, setMissingPhaseDocs] = useState([]);
  const now = useMinuteClock();

  const isHoliday = academicPhase === 'libur';

  useEffect(() => {
    const currentSem = semesters.find(s => s.status === 'current');
    if (!currentSem || hasPromptedDocs === academicPhase) return;

    let rawDocs = currentSem.documents || [];
    if (rawDocs.length === 0 && currentSem.originalFile) rawDocs = [{ type: currentSem.documentType || 'Dokumen Semester' }];
    const currentDocsStr = rawDocs.map(d => (d.type || '').toLowerCase());

    let missing = [];
    if (academicPhase === 'krs' && !currentDocsStr.some(d => d.includes('krs'))) missing.push('KRS');
    if (academicPhase === 'kuliah' && !currentDocsStr.some(d => d.includes('mingguan'))) missing.push('Jadwal Kuliah Mingguan');
    if (academicPhase === 'uts' && !currentDocsStr.some(d => d.includes('kru'))) missing.push('KRU UTS');
    if (academicPhase === 'uas' && !currentDocsStr.some(d => d.includes('kru'))) missing.push('KRU UAS');
    if (academicPhase === 'khs' && !currentDocsStr.some(d => d.includes('khs'))) missing.push('KHS');

    if (missing.length > 0) {
      setMissingPhaseDocs(missing);
      setShowDocPopup(true);
    }
  }, [academicPhase, semesters, hasPromptedDocs, setHasPromptedDocs]);

  const stats = useMemo(() => computeAcademicStats(semesters), [semesters]);
  const taskSummary = useMemo(() => summarizeTasks(tasks, now), [tasks, now]);
  const trend = useMemo(() => getTrendData(semesters), [semesters]);
  const activeCourses = useMemo(() => listActiveCourses(semesters), [semesters]);
  const rail = useMemo(() => buildScheduleRail(activeCourses.map(item => item.course), now), [activeCourses, now]);
  const hasCurrentSemester = Array.isArray(semesters) && semesters.some(s => s && s.status === 'current');

  const daysUntil = isHoliday ? daysUntilDate(nextSemesterDate, now) : null;

  const phaseView = getPhaseView(academicPhase, semesterProfile, daysUntil);
  const nowLabel = formatClock(rail.nowMinutes);
  // Tanggal ada di header pada layar lebar; di HP header tidak memuatnya, jadi sapaan menampilkannya (lihat dashboard.css).
  const todayLabel = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });

  // Dari semua tugas aktif (summarizeTasks hanya memuat lima item pertama dengan tugas terlambat lebih dulu).
  const nearestTask = useMemo(() => pickNearestDeadline(tasks, now), [tasks, now]);
  const focus = getFocusState({
    rail,
    isHoliday,
    hasCurrentSemester,
    courseCount: activeCourses.length,
    nextTask: nearestTask
      ? { title: nearestTask.title, whenLabel: nearestTask.isToday ? 'hari ini' : formatShortDate(nearestTask.deadline) }
      : null,
    holidayText: phaseView.text,
    holidayAction: phaseView.action ?? null,
  });

  const profileCompletion = getProfileCompletion({ userName, fullName, nim, instansi, jurusan, academicCalendar });
  const showWelcome = isDefaultProfile(userName) && !isWelcomeDismissed;

  const taskCountText = `${taskSummary.activeCount} aktif${taskSummary.overdueCount > 0 ? `, ${taskSummary.overdueCount} terlambat` : ''}.`;

  return (
    <>
    <div className="dash">
      <header className="dash-header">
        <div>
          <h1 className="dash-title">Halo, <span className="dash-name">{userName}</span></h1>
          <p className="dash-meta dash-today">{todayLabel}</p>
          {/* Saat libur, kartu fokus sudah menyatakan hal yang sama. */}
          {focus.kind !== 'libur' && (
            <p className="dash-meta">
              <span className={`dash-strong dash-tone-${phaseView.tone} dash-phase-label`}>{phaseView.label}</span>
              {' '}{phaseView.text}
              {phaseView.action && <> <Link to={phaseView.action.to} className="dash-inline-link">{phaseView.action.label}</Link></>}
            </p>
          )}
        </div>
        <div className="dash-actions" role="group" aria-label="Aksi cepat">
          {/* Aksi paling sering (catat tugas) jadi tombol utama dan langsung membuka dialog tugas baru. */}
          <Link to="/tasks" state={{ add: 'task' }} className="dash-action dash-action--primary"><Plus size={18} className="dash-plus-icon" aria-hidden="true" /> Tambah tugas</Link>
          <Link to="/ai-scanner" className="dash-action"><ScanLine size={18} className="dash-scan-icon" aria-hidden="true" /> Scan dokumen</Link>
        </div>
      </header>

      {showWelcome && <WelcomeCard completion={profileCompletion} onDismiss={() => setIsWelcomeDismissed(true)} />}

      <div className="dash-grid">
        <FocusCard
          focus={focus}
          urgentTask={nearestTask ? { title: nearestTask.title, whenLabel: nearestTask.isToday ? 'hari ini' : formatShortDate(nearestTask.deadline) } : null}
        />

        <section className="dash-panel dash-panel--tasks" aria-labelledby="dash-tasks-title">
          <div className="dash-panel-head">
            <h2 id="dash-tasks-title" className="dash-panel-title">Tugas terdekat</h2>
            <PanelLink to="/tasks">Semua tugas</PanelLink>
          </div>
          {taskSummary.activeCount > 0 && (
            <p className={`dash-meta dash-task-count${taskSummary.overdueCount > 0 ? ' dash-tone-danger' : ''}`}>{taskCountText}</p>
          )}
          <TaskList summary={taskSummary} />
        </section>

        {/* Nol atau satu kelas sudah diceritakan kartu fokus; panel jadwal hanya muncul bila ada lebih dari satu kelas. */}
        {rail.items.length > 1 && (
          <section className="dash-panel dash-panel--schedule" aria-labelledby="dash-schedule-title">
            <div className="dash-panel-head">
              <h2 id="dash-schedule-title" className="dash-panel-title">Jadwal hari ini</h2>
              <PanelLink to="/timetable">Lihat jadwal</PanelLink>
            </div>
            <ScheduleRail rail={rail} nowLabel={nowLabel} isHoliday={isHoliday} hasCurrentSemester={hasCurrentSemester} />
          </section>
        )}

        <SummaryPanel stats={stats} />

        <section className="dash-panel dash-panel--trend" aria-labelledby="dash-trend-title">
          <div className="dash-panel-head">
            <h2 id="dash-trend-title" className="dash-panel-title">Perkembangan IPS</h2>
            <PanelLink to="/semesters">Semester</PanelLink>
          </div>
          <TrendPanel trend={trend} />
        </section>

        <section className="dash-panel dash-panel--courses" aria-labelledby="dash-courses-title">
          <div className="dash-panel-head">
            <h2 id="dash-courses-title" className="dash-panel-title">Mata kuliah semester ini</h2>
            <PanelLink to="/semesters">Kelola</PanelLink>
          </div>
          <ActiveCourses courses={activeCourses} hasCurrentSemester={hasCurrentSemester} />
        </section>
      </div>
    </div>

    {/* Di luar .dash: container-type membuat .dash menjadi containing block bagi anak position: fixed, sehingga dialog salah tempat. */}
      <ConfirmDialog
        isOpen={showDocPopup}
        title="Dokumen Wajib Belum Lengkap"
        message={`Anda sudah memasuki masa ${
          academicPhase === 'krs' ? 'KRS' :
          academicPhase === 'uts' ? 'UTS' :
          academicPhase === 'uas' ? 'UAS' :
          academicPhase === 'khs' ? 'KHS' : 'Perkuliahan'
        }, namun sistem belum menemukan dokumen: ${missingPhaseDocs.join(', ')}. Mau unggah sekarang agar fitur otomatis bisa bekerja?`}
        icon={Calendar}
        confirmText="Unggah Sekarang"
        cancelText="Nanti Saja"
        onConfirm={() => {
          setHasPromptedDocs(academicPhase);
          setShowDocPopup(false);
          navigate('/semesters');
        }}
        onCancel={() => {
          setHasPromptedDocs(academicPhase);
          setShowDocPopup(false);
        }}
      />
    </>
  );
}

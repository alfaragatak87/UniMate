import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { parseLocalDate } from '../utils/taskBoard';

// Gaya .tasks-cal-* ada di pages/tasks.css (satu-satunya pemakai komponen ini adalah halaman Tasks).

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const WEEK_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MAX_DOTS = 3;

// 'YYYY-MM-DD' dibaca sebagai tanggal lokal; format lain tetap dicoba seperti sebelumnya.
function toEventDate(deadline) {
  const local = parseLocalDate(deadline);
  if (local) return local;
  const parsed = new Date(deadline);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export default function MonthlyCalendar({ events = [], onEventClick }) {
  const [currentDate, setCurrentDate] = useState(() => new Date());

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay(); // 0 = Minggu

  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const isToday = (day) => {
    const today = new Date();
    return day === today.getDate() && currentMonth === today.getMonth() && currentYear === today.getFullYear();
  };

  // Kelompokkan agenda per tanggal pada bulan yang sedang ditampilkan.
  const eventsByDate = useMemo(() => {
    const map = {};
    events.forEach(evt => {
      if (!evt.deadline) return;
      const date = toEventDate(evt.deadline);
      if (!date) return;
      if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
        const dateKey = date.getDate();
        if (!map[dateKey]) map[dateKey] = [];
        map[dateKey].push(evt);
      }
    });
    return map;
  }, [events, currentMonth, currentYear]);

  const leadingBlanks = Array.from({ length: firstDayOfMonth }, (_, index) => index);
  const days = Array.from({ length: daysInMonth }, (_, index) => index + 1);
  const monthLabel = `${MONTH_NAMES[currentMonth]} ${currentYear}`;

  return (
    <div className="tasks-cal">
      <div className="tasks-cal-head">
        <h3 className="tasks-cal-title" aria-live="polite">{monthLabel}</h3>
        <div className="tasks-cal-nav">
          <button type="button" className="tasks-icon-btn" onClick={handlePrevMonth} aria-label="Bulan sebelumnya">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="tasks-icon-btn" onClick={handleNextMonth} aria-label="Bulan berikutnya">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="tasks-cal-grid" aria-hidden="true">
        {WEEK_DAYS.map(day => (
          <div key={day} className="tasks-cal-weekday">{day}</div>
        ))}
      </div>

      <ul className="tasks-cal-grid tasks-cal-days" aria-label={`Kalender ${monthLabel}`}>
        {leadingBlanks.map(blank => (
          <li key={`empty-${blank}`} className="tasks-cal-blank" aria-hidden="true" />
        ))}
        {days.map(day => {
          const dayEvents = eventsByDate[day] || [];
          const classes = ['tasks-cal-day'];
          if (isToday(day)) classes.push('is-today');
          if (dayEvents.length > 0) classes.push('has-events');
          return (
            <li key={day} className={classes.join(' ')}>
              <span className="tasks-cal-num">
                {day}
                {isToday(day) && <span className="tasks-sr-only"> (hari ini)</span>}
                {dayEvents.length > 0 && <span className="tasks-sr-only">, {dayEvents.length} agenda</span>}
              </span>
              {dayEvents.length > 0 && (
                <span className="tasks-cal-dots" aria-hidden="true">
                  {dayEvents.slice(0, MAX_DOTS).map(evt => <span key={evt.id} className="tasks-cal-dot" />)}
                </span>
              )}
              {dayEvents.length > 0 && (
                <ul className="tasks-cal-events">
                  {dayEvents.map(evt => (
                    <li key={evt.id}>
                      {onEventClick ? (
                        <button type="button" className="tasks-cal-event" onClick={() => onEventClick(evt)} title={evt.title}>
                          {evt.title}
                        </button>
                      ) : (
                        <span className="tasks-cal-event" title={evt.title}>{evt.title}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

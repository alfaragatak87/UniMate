import { useNavigate } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { useMinuteClock } from '../hooks/useMinuteClock';

/*
 * Tanggal dan jam di header. Jam hanya berganti per menit (tanpa detik: gerak terus-menerus mengganggu dan tidak
 * dibutuhkan untuk membaca jadwal). Tanggal tetap tombol ke Agenda Kalender.
 */
export default function LiveClockWidget() {
  const navigate = useNavigate();
  const now = useMinuteClock();

  const timeString = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  const dateString = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
  // Jendela sempit memakai tanggal ringkas (layout.css) supaya header tidak membungkus atau memicu gulir samping.
  const shortDateString = now.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <div className="live-clock-widget">
      <button
        type="button"
        className="clock-date-btn"
        onClick={() => navigate('/tasks', { state: { tab: 'event' } })}
        title="Buka Agenda Kalender"
      >
        <CalendarDays size={18} aria-hidden="true" />
        <span className="clock-date-full">{dateString}</span>
        <span className="clock-date-short">{shortDateString}</span>
      </button>
      <time className="clock-time" dateTime={now.toISOString()}>{timeString}</time>
    </div>
  );
}

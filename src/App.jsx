import { useEffect, useState } from 'react';
import { HashRouter as Router, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AppProvider } from './context/AppContext';
import Layout from './components/Layout';
import PrivacyGate from './components/PrivacyGate';
import OfficeSessionWatcher from './components/OfficeSessionWatcher';
import { PRIVACY_CONSENT_EVENT, hasCurrentPrivacyConsent } from './services/privacyConsent';
import Dashboard from './pages/Dashboard';
import Semesters from './pages/Semesters';
import Tasks from './pages/Tasks';
import Projects from './pages/Projects';
import ThesisKanban from './pages/ThesisKanban';
import Timetable from './pages/Timetable';
import DataAnalytics from './pages/DataAnalytics';
import AIScanner from './pages/AIScanner';
import AIChat from './pages/AIChat';
import Settings from './pages/Settings';
import Profile from './pages/Profile';
import DeviceSync from './pages/DeviceSync';
import './index.css';

// Status persetujuan kebijakan privasi; berubah saat pengguna menyetujui atau mencabut (event dari privacyConsent).
function usePrivacyConsent() {
  const [consented, setConsented] = useState(() => hasCurrentPrivacyConsent());
  useEffect(() => {
    const sync = () => setConsented(hasCurrentPrivacyConsent());
    window.addEventListener(PRIVACY_CONSENT_EVENT, sync);
    return () => window.removeEventListener(PRIVACY_CONSENT_EVENT, sync);
  }, []);
  return consented;
}

function App() {
  const consented = usePrivacyConsent();

  // Tanpa persetujuan, aplikasi (termasuk pemuatan data) tidak dijalankan sama sekali.
  if (!consented) {
    return (
      <>
        <Toaster position="top-right" />
        <PrivacyGate />
      </>
    );
  }

  return (
    <Router>
      <Toaster position="top-right" />
      <AppProvider>
        <OfficeSessionWatcher />
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="semesters" element={<Semesters />} />
            <Route path="timetable" element={<Timetable />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="projects" element={<Projects />} />
            <Route path="thesis" element={<ThesisKanban />} />
            <Route path="analytics" element={<DataAnalytics />} />            <Route path="ai-scanner" element={<AIScanner />} />
            <Route path="ai-chat" element={<AIChat />} />
            <Route path="sync" element={<DeviceSync />} />
            <Route path="settings" element={<Settings />} />
            <Route path="profile" element={<Profile />} />
            <Route path="*" element={<Dashboard />} />
          </Route>
        </Routes>
      </AppProvider>
    </Router>
  );
}

export default App;

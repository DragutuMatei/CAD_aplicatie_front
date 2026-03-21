import React from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import Navbar from '../../components/Navbar/Navbar';
import PrinterGrid from '../../components/PrinterGrid/PrinterGrid';
import Toast from '../../components/Toast/Toast';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import './Dashboard.scss';

function Dashboard() {
  const navigate = useNavigate();
  const [userInfo, setUserInfo] = React.useState({ username: '', teamName: '', status: 'idle', rejectionReason: '' });
  const [toast, setToast] = React.useState(null);

  React.useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/login');
      return;
    }

    const fetchInfo = async () => {
      try {
        const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/me`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (res.ok) {
          setUserInfo(data);
        } else if (res.status === 401) {
          localStorage.clear();
          navigate('/login');
        }
      } catch (err) {
        console.error("Eroare la fetch user info:", err);
      }
    };

    fetchInfo();

    // --- LIVE UPDATES PENTRU STATUSUL ECHIPEI ---
    const socket = io(`${process.env.REACT_APP_LINK_BACK}`);
    socket.on('printersUpdated', () => {
      fetchInfo(); // Reîncărcăm info dacă s-a schimbat ceva (ex: respingere)
    });

    return () => {
      socket.disconnect();
    };
  }, [navigate]);

  // Funcția pentru butonul de logout din Navbar
  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  return (
    <div className="dashboard-page">
      {/* Background Blobs */}
      <div className="blob-container">
        <div className="blob blob-1"></div>
        <div className="blob blob-2"></div>
      </div>

      <Navbar
        userName={userInfo.username}
        teamName={userInfo.teamName}
        onLogout={handleLogout}
      />

      <main className="dashboard-main-content">
        <div className="dashboard-header" style={{ marginBottom: '30px', textAlign: 'center' }}>
          <h1 style={{
            fontFamily: "'Montserrat', sans-serif",
            fontWeight: 800,
            color: '#003566',
            fontSize: 'clamp(1.8rem, 5vw, 2.8rem)',
            margin: 0
          }}>
            Panou Printare
          </h1>
          <p style={{ color: '#666', marginTop: '5px' }}>Gestionează-ți rezervările și urmărește statusul imprimantelor</p>
        </div>

        <PrinterGrid />
      </main>

      {/* GESTIUNE RESPINGERE (MODERN GLASS) */}
      {userInfo.status === 'rejected' && (
        <div className="rejection-glass-overlay">
          <div className="rejection-card">
            <div className="rejection-icon">
              <AlertCircle size={48} color="#dc3545" />
            </div>
            <h2>Proiect Respins</h2>
            <div className="reason-box">
              <p>"{userInfo.rejectionReason}"</p>
            </div>
            <p className="rejection-hint">Te rugăm să verifici fișierele și să încerci din nou.</p>
            <button
              className="acknowledge-btn"
              onClick={async () => {
                const token = localStorage.getItem('token');
                try {
                  await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/reset-status`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` }
                  });
                  setUserInfo({ ...userInfo, status: 'idle' });
                  setToast({ message: "Acum poți face o nouă rezervare!", type: "success" });
                } catch (err) {
                  setToast({ message: "Eroare la resetare.", type: "error" });
                }
              }}
            >
              <CheckCircle2 size={20} /> Am Înțeles
            </button>
          </div>
        </div>
      )}

      {/* NOTIFICARE PENTRU TIMP MODIFICAT DE ADMIN */}
      {userInfo.timeExtensionReason && (
        <div className="rejection-glass-overlay">
          <div className="rejection-card">
            <div className="rejection-icon">
              <AlertCircle size={48} color="#ffc107" />
            </div>
            <h2 style={{ color: "black" }}>Timp Modificat</h2>
            <div className="reason-box" style={{ backgroundColor: "rgba(255, 193, 7, 0.15)", border: "1px solid rgba(255, 193, 7, 0.3)" }}>
              <p>"{userInfo.timeExtensionReason}"</p>
            </div>
            <p className="rejection-hint">Noul timp a fost calculat și este vizibil pe imprimantă.</p>
            <button
              className="acknowledge-btn"
              style={{ backgroundColor: '#ffc107', color: 'black', fontWeight: "bold" }}
              onClick={async () => {
                const token = localStorage.getItem('token');
                try {
                  await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/clear-time-reason`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` }
                  });
                  setUserInfo({ ...userInfo, timeExtensionReason: null });
                } catch (err) {
                  setToast({ message: "Eroare la ascundere.", type: "error" });
                }
              }}
            >
              <CheckCircle2 size={20} /> Am Înțeles
            </button>
          </div>
        </div>
      )
      }

      {/* NOTIFICARE PENTRU PRINT FINALIZAT DE ADMIN */}
      {
        userInfo.status === 'done' && (
          <div className="rejection-glass-overlay">
            <div className="rejection-card">
              <div className="rejection-icon">
                <CheckCircle2 size={48} color="#28a745" />
              </div>
              <h2 style={{ color: "black" }}>Print Finalizat!</h2>
              <div className="reason-box" style={{ backgroundColor: "rgba(40, 167, 69, 0.15)", border: "1px solid rgba(40, 167, 69, 0.3)" }}>
                <p>{userInfo.doneMessage || 'Piesa voastră a fost printată cu succes. Nu uitați să treceți pe la stand să o ridicați!'}</p>
              </div>
              <p className="rejection-hint">Statusul vostru este din nou Liber, puteți lansa și un alt print dacă e nevoie.</p>
              <button
                className="acknowledge-btn"
                style={{ backgroundColor: '#28a745', color: 'white', fontWeight: "bold" }}
                onClick={async () => {
                  const token = localStorage.getItem('token');
                  try {
                    await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/reset-status`, {
                      method: 'POST',
                      headers: { 'Authorization': `Bearer ${token}` }
                    });
                    setUserInfo({ ...userInfo, status: 'idle' });
                    setToast({ message: "Status resetat la liber!", type: "success" });
                  } catch (err) {
                    setToast({ message: "Eroare la ascundere.", type: "error" });
                  }
                }}
              >
                <CheckCircle2 size={20} /> Am Înțeles
              </button>
            </div>
          </div>
        )}

      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default Dashboard;
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  LogOut, Printer, Users, CheckCircle, Wrench, XCircle,
  Play, Download, CheckSquare, RotateCcw, Search,
  Monitor, Trash2, AlertTriangle, Info
} from 'lucide-react';
import Navbar from '../../components/Navbar/Navbar';
import Toast from '../../components/Toast/Toast';
import Modal from '../../components/Modal/Modal';
import './Admin.scss';
import logoImg from '../../assets/logo.svg';

const Admin = () => {
  const navigate = useNavigate();
  const [printers, setPrinters] = useState([]);
  const [teams, setTeams] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [toast, setToast] = useState(null);
  const [rejectionModal, setRejectionModal] = useState({ show: false, printerId: null, reason: '' });
  const [completeModal, setCompleteModal] = useState({ show: false, printerId: null, completionMessage: '' });
  const [durationModal, setDurationModal] = useState({ show: false, printerId: null, duration: '60' });
  const [updateTimeModal, setUpdateTimeModal] = useState({ show: false, printerId: null, duration: '60', reason: '' });

  const fetchTeams = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/teams`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setTeams(data);
      }
    } catch (err) {
      console.error('Eroare la aducerea echipelor:', err);
    }
  };

  const handleToggleOwnPrinters = async (teamId, currentValue) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/teams/${teamId}/own-printers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ ownPrinters: !currentValue })
      });
      if (res.ok) {
        setTeams(prev => prev.map(t => t.id === teamId ? { ...t, ownPrinters: !currentValue } : t));
      } else {
        setToast({ message: 'Eroare la actualizarea flagului.', type: 'error' });
      }
    } catch (err) {
      setToast({ message: 'Eroare de conexiune.', type: 'error' });
    }
  };

  const [users] = useState([
    { id: 101, name: 'Andrei Constantinescu', email: 'andrei@raptor.ro', role: 'admin' },
    { id: 102, name: 'Concurent Test', email: 'concurent@raptor.ro', role: 'user' },
  ]);

  const fetchPrinters = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/printers?t=${new Date().getTime()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Cache-Control': 'no-cache'
        },
        cache: 'no-store'
      });
      const data = await res.json();

      if (res.status === 401 || res.status === 403) {
        localStorage.clear();
        navigate('/login');
        return;
      }

      const formattedPrinters = data.map(p => {
        let secondsLeft = 0;
        let userName = '-';
        let fileName = '-';
        let lastActivity = 0;

        if (p.teamDetails) {
          userName = p.teamDetails.name || 'Echipă Necunoscută';
          const fileCount = p.teamDetails.fileUrls ? p.teamDetails.fileUrls.length : (p.teamDetails.fileUrl ? 1 : 0);
          fileName = fileCount > 0 ? `${fileCount} fișiere` : '-';

          if (p.teamDetails.updatedAt) {
            lastActivity = p.teamDetails.updatedAt._seconds
              ? p.teamDetails.updatedAt._seconds * 1000
              : new Date(p.teamDetails.updatedAt).getTime();
          }
        }

        if (p.estimatedEndTime) {
          const endTimeMs = p.estimatedEndTime._seconds
            ? p.estimatedEndTime._seconds * 1000
            : new Date(p.estimatedEndTime).getTime();
          const now = new Date().getTime();
          secondsLeft = Math.max(0, Math.floor((endTimeMs - now) / 1000));
        }

        if (lastActivity === 0 && p.startTime) {
          lastActivity = p.startTime._seconds ? p.startTime._seconds * 1000 : new Date(p.startTime).getTime();
        }

        return {
          id: p.id,
          name: p.name,
          status: p.status,
          lastActivity: lastActivity,
          secondsLeft: secondsLeft,
          fileName: fileName,
          user: userName,
          currentTeamId: p.currentTeam,
          fileUrl: p.teamDetails?.fileUrl,
          fileUrls: p.teamDetails?.fileUrls || (p.teamDetails?.fileUrl ? [p.teamDetails.fileUrl] : []),
          fileNames: p.teamDetails?.fileNames || [],
          printDetails: p.teamDetails?.printDetails || p.printDetails || "-"
        };
      });

      // Sortează după prioritatea statusului și apoi descrescător după timpul rezervării
      const statusWeight = {
        'pending_admin': 5,
        'occupied': 4,
        'reserving': 3,
        'free': 2,
        'maintenance': 1
      };

      formattedPrinters.sort((a, b) => {
        const isAZortrax = a.name.toLowerCase().includes('zortrax');
        const isBZortrax = b.name.toLowerCase().includes('zortrax');
        
        if (isAZortrax && !isBZortrax) return 1;
        if (!isAZortrax && isBZortrax) return -1;

        if (statusWeight[a.status] !== statusWeight[b.status]) {
          return statusWeight[b.status] - statusWeight[a.status];
        }
        return b.lastActivity - a.lastActivity;
      });

      setPrinters(formattedPrinters);
    } catch (error) {
      console.error("Eroare la aducerea imprimantelor pentru admin:", error);
      setToast({ message: "Eroare la aducerea imprimantelor.", type: "error" });
    }
  };

  useEffect(() => {
    fetchPrinters();
    fetchTeams();
    const socket = io(`${process.env.REACT_APP_LINK_BACK}`);
    socket.on('printersUpdated', () => {
      fetchPrinters();
    });
    const timer = setInterval(() => {
      setPrinters(current => current.map(p => {
        if (p.secondsLeft > 0 && p.status === 'occupied') {
          return { ...p, secondsLeft: p.secondsLeft - 1 };
        }
        return p;
      }));
    }, 1000);
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, []);

  const formatTime = (sec) => {
    if (!sec || sec === 0) return "-";
    const h = Math.floor(sec / 3600).toString().padStart(2, '0');
    const m = Math.floor((sec % 3600) / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${h}: ${m}: ${s}`;
  };

  const handleStartPrint = (printerId) => {
    setDurationModal({ show: true, printerId, duration: '60' });
  };

  const confirmStartPrint = async () => {
    const { printerId, duration } = durationModal;
    if (!duration || isNaN(duration)) {
      setToast({ message: "Vă rugăm să introduceți un număr valid de minute.", type: "warning" });
      return;
    }

    const token = localStorage.getItem('token');
    try {
      await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ printerId, durationInMinutes: parseInt(duration) })
      });
      setToast({ message: "Print pornit cu succes!", type: "success" });
      setDurationModal({ show: false, printerId: null, duration: '60' });
    } catch (err) {
      setToast({ message: "Eroare la pornirea printului.", type: "error" });
    }
  };

  const handleCompletePrint = (printerId) => {
    setCompleteModal({ show: true, printerId });
  };

  const handleUpdateTime = (printerId) => {
    setUpdateTimeModal({ show: true, printerId, duration: '60', reason: '' });
  };

  const confirmUpdateTime = async () => {
    const { printerId, duration, reason } = updateTimeModal;
    if (!duration || isNaN(duration)) {
      setToast({ message: "Vă rugăm să introduceți un număr valid de minute.", type: "warning" });
      return;
    }

    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/update-time/${printerId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ durationInMinutes: parseInt(duration), reason })
      });
      if (res.ok) {
        setToast({ message: "Timp actualizat cu succes!", type: "success" });
        setUpdateTimeModal({ show: false, printerId: null, duration: '60', reason: '' });
      } else {
        const data = await res.json();
        setToast({ message: data.message || "Eroare la actualizare", type: "error" });
      }
    } catch (err) {
      setToast({ message: "Eroare la server.", type: "error" });
    }
  };

  const confirmCompletePrint = async () => {
    const token = localStorage.getItem('token');
    try {
      await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/complete/${completeModal.printerId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ completionMessage: completeModal.completionMessage })
      });
      setToast({ message: "Imprimantă eliberată cu succes!", type: "success" });
      setCompleteModal({ show: false, printerId: null, completionMessage: '' });
    } catch (err) {
      setToast({ message: "Eroare la eliberare.", type: "error" });
    }
  };

  const toggleMaintenance = async (printerId, currentStatus) => {
    const newStatus = currentStatus === 'maintenance' ? 'free' : 'maintenance';
    const token = localStorage.getItem('token');
    try {
      await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/printers/${printerId}/log`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ message: `Status schimbat manual în ${newStatus}`, status: newStatus })
      });
      setToast({ message: `Status imprimantă schimbat în ${newStatus}.`, type: "info" });
    } catch (err) {
      setToast({ message: "Eroare la schimbarea statusului.", type: "error" });
    }
  };

  const handleRejectPrint = (printerId) => {
    setRejectionModal({ show: true, printerId, reason: '' });
  };

  const confirmRejection = async () => {
    if (!rejectionModal.reason.trim()) {
      setToast({ message: "Vă rugăm să introduceți un motiv pentru respingere.", type: "warning" });
      return;
    }

    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/admin/reject/${rejectionModal.printerId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ reason: rejectionModal.reason })
      });

      if (res.ok) {
        setToast({ message: "Print respins cu succes.", type: "success" });
        setRejectionModal({ show: false, printerId: null, reason: '' });
        fetchPrinters();
      } else {
        const data = await res.json();
        setToast({ message: data.message || "Eroare la respingere.", type: "error" });
      }
    } catch (err) {
      setToast({ message: "Eroare la server.", type: "error" });
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    navigate('/login');
  };

  return (
    <div className="admin-dashboard-page">
      <header className="admin-header">
        <div className="header-left">
          <img src={logoImg} alt="CAD&CRAFT" className="admin-logo" />
          <div className="admin-title">
            <h1>Panou Control</h1>
            <span className="badge">ADMIN</span>
          </div>
        </div>
        <button className="logout-btn" onClick={handleLogout}>
          <LogOut size={18} /> Deconectare
        </button>
      </header>

      <main className="admin-content">
        <section className="admin-section">
          <div className="section-header">
            <h2><Printer size={24} /> Management Imprimante</h2>
            <div className="stats">
              Total: {printers.length} | Active: {printers.filter(p => p.status === 'occupied').length} | În Așteptare: {printers.filter(p => p.status === 'pending_admin').length}
            </div>
          </div>

          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Nume Imprimantă</th>
                  <th>Status</th>
                  <th>Echipă</th>
                  <th>Observații</th>
                  <th>Fișier (STL)</th>
                  <th>Timp Rămas</th>
                  <th>Acțiuni Admin</th>
                </tr>
              </thead>
              <tbody>
                {printers.map(printer => (
                  <tr key={printer.id}>
                    <td className="name-col">{printer.name}</td>
                    <td>
                      <span className={`status-badge ${printer.status}`}>
                        {printer.status === 'free' && 'Liberă'}
                        {printer.status === 'reserving' && 'Echipa încarcă...'}
                        {printer.status === 'pending_admin' && 'Așteaptă Start'}
                        {printer.status === 'occupied' && 'În Printare'}
                        {printer.status === 'maintenance' && 'Mentenanță'}
                      </span>
                    </td>
                    <td className="user-col">{printer.user}</td>
                    <td className="details-col" style={{ fontSize: '0.85rem', color: '#666', maxWidth: '200px' }}>
                      {printer.printDetails}
                    </td>
                    <td className="file-col">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {printer.fileUrls && printer.fileUrls.map((url, idx) => (
                          <button
                            key={idx}
                            className="btn-repair"
                            style={{ padding: '2px 8px', fontSize: '11px' }}
                            onClick={() => window.open(url, '_blank')}
                            title={printer.fileNames && printer.fileNames[idx]}
                          >
                            <Download size={12} /> {printer.fileNames ? printer.fileNames[idx] : `File ${idx + 1}`}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="time-col">{formatTime(printer.secondsLeft)}</td>
                    <td className="actions-col">
                      {printer.status === 'pending_admin' && (
                        <>
                          <button className="btn-maintenance" style={{ backgroundColor: '#28a745', color: 'white' }} onClick={() => handleStartPrint(printer.id)}>
                            <Play size={18} /> Start
                          </button>
                          <button className="btn-repair" style={{ backgroundColor: '#dc3545', color: 'white', marginLeft: '5px' }} onClick={() => handleRejectPrint(printer.id)}>
                            <XCircle size={18} /> Respinge
                          </button>
                        </>
                      )}
                      {printer.status === 'occupied' && (
                        <>
                          <button className="btn-repair" style={{ backgroundColor: '#ffc107', color: 'black', marginRight: '5px' }} onClick={() => handleUpdateTime(printer.id)}>
                            <RotateCcw size={18} /> Modifică Timp
                          </button>
                          <button className="btn-repair" style={{ backgroundColor: '#dc3545', color: 'white', marginRight: '5px' }} onClick={() => handleCompletePrint(printer.id)}>
                            <CheckSquare size={18} /> Finalizează
                          </button>
                          <button className="btn-repair" style={{ backgroundColor: '#6f0000', color: 'white' }} title="Oprește printul și pune imprimanta pe mentenanță" onClick={() => toggleMaintenance(printer.id, printer.status)}>
                            <AlertTriangle size={18} /> Oprire Urgență
                          </button>
                        </>
                      )}
                      {(printer.status === 'free' || printer.status === 'maintenance') && (
                        <button className="btn-maintenance" onClick={() => toggleMaintenance(printer.id, printer.status)}>
                          {printer.status === 'maintenance' ? <CheckCircle size={18} /> : <Wrench size={18} />}
                          {printer.status === 'maintenance' ? ' Reparată' : ' Mentenanță'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECȚIUNEA ECHIPE - IMPRIMANTE PROPRII */}
        <section className="admin-section">
          <div className="section-header">
            <h2><Users size={24} /> Management Echipe</h2>
            <div className="stats">
              Total: {teams.length} | Cu imprimante proprii: {teams.filter(t => t.ownPrinters).length}
            </div>
          </div>
          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Echipă</th>
                  <th>Status curent</th>
                  <th style={{ textAlign: 'center' }}>AVEM IMPRIMANTE PROPRII</th>
                </tr>
              </thead>
              <tbody>
                {teams.map(team => (
                  <tr key={team.id}>
                    <td className="name-col">{team.name}</td>
                    <td>
                      <span className={`status-badge ${team.status}`}>
                        {team.status === 'idle' && 'Liber'}
                        {team.status === 'pending_admin' && 'Așteaptă Start'}
                        {team.status === 'printing' && 'În Printare'}
                        {team.status === 'done' && 'Finalizat'}
                        {team.status === 'rejected' && 'Respins'}
                        {!['idle','pending_admin','printing','done','rejected'].includes(team.status) && team.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                        <div
                          onClick={() => handleToggleOwnPrinters(team.id, team.ownPrinters)}
                          style={{
                            width: '48px', height: '26px', borderRadius: '13px', position: 'relative',
                            background: team.ownPrinters ? '#208A39' : '#ccc',
                            transition: 'background 0.3s', cursor: 'pointer', flexShrink: 0
                          }}
                        >
                          <div style={{
                            position: 'absolute', top: '3px',
                            left: team.ownPrinters ? '25px' : '3px',
                            width: '20px', height: '20px', borderRadius: '50%',
                            background: 'white', transition: 'left 0.3s',
                            boxShadow: '0 1px 4px rgba(0,0,0,0.3)'
                          }} />
                        </div>
                        <span style={{
                          fontSize: '0.8rem', fontWeight: 700,
                          color: team.ownPrinters ? '#208A39' : '#999'
                        }}>
                          {team.ownPrinters ? 'DA' : 'NU'}
                        </span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {rejectionModal.show && (
          <Modal title="Respinge Print" onClose={() => setRejectionModal({ ...rejectionModal, show: false })}
            footer={
              <>
                <button className="btn-repair" style={{ background: '#666' }} onClick={() => setRejectionModal({ ...rejectionModal, show: false })}>Anulează</button>
                <button className="btn-maintenance" style={{ background: '#dc3545' }} onClick={confirmRejection}>Confirmă</button>
              </>
            }>
            <p style={{ marginBottom: '10px', fontWeight: 600 }}>Motivul respingerii:</p>
            <textarea style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', minHeight: '100px' }}
              placeholder="Ex: Rezoluție prea mică..." value={rejectionModal.reason}
              onChange={(e) => setRejectionModal({ ...rejectionModal, reason: e.target.value })}
            />
          </Modal>
        )}

        {completeModal.show && (
          <Modal title="Eliberează Imprimanta" onClose={() => setCompleteModal({ show: false, printerId: null, completionMessage: '' })}
            footer={
              <>
                <button className="btn-repair" style={{ background: '#666' }} onClick={() => setCompleteModal({ show: false, printerId: null, completionMessage: '' })}>Anulează</button>
                <button className="btn-maintenance" style={{ background: '#208A39' }} onClick={confirmCompletePrint}>Da, finalizează</button>
              </>
            }>
            <p style={{ marginBottom: '10px' }}>Ești sigur că vrei să eliberezi această imprimantă?</p>
            <p style={{ marginBottom: '8px', fontWeight: 600, fontSize: '0.9rem' }}>Mesaj pentru echipă (opțional):</p>
            <textarea
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', minHeight: '80px', fontFamily: 'inherit', fontSize: '0.9rem', resize: 'none' }}
              placeholder="Ex: Piesa e gata, treci pe la stand între orele 14-16!"
              value={completeModal.completionMessage}
              onChange={(e) => setCompleteModal({ ...completeModal, completionMessage: e.target.value })}
            />
          </Modal>
        )}

        {durationModal.show && (
          <Modal title="Configurează Print" onClose={() => setDurationModal({ show: false, printerId: null, duration: '60' })}
            footer={
              <>
                <button className="btn-repair" style={{ background: '#666' }} onClick={() => setDurationModal({ show: false, printerId: null, duration: '60' })}>Anulează</button>
                <button className="btn-maintenance" style={{ background: '#208A39' }} onClick={confirmStartPrint}>Pornește Print</button>
              </>
            }>
            <p style={{ marginBottom: '10px', fontWeight: 600 }}>Durată estimată (minute):</p>
            <input
              type="number"
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '1.2rem', fontWeight: 700, textAlign: 'center' }}
              value={durationModal.duration}
              onChange={(e) => setDurationModal({ ...durationModal, duration: e.target.value })}
            />
          </Modal>
        )}

        {updateTimeModal.show && (
          <Modal title="Modifică Timpul Rămas" onClose={() => setUpdateTimeModal({ show: false, printerId: null, duration: '60', reason: '' })}
            footer={
              <>
                <button className="btn-repair" style={{ background: '#666' }} onClick={() => setUpdateTimeModal({ show: false, printerId: null, duration: '60', reason: '' })}>Anulează</button>
                <button className="btn-maintenance" style={{ background: '#ffc107', color: 'black' }} onClick={confirmUpdateTime}>Resetează & Pornește</button>
              </>
            }>
            <p style={{ marginBottom: '10px', fontWeight: 600 }}>Noul timp estimat (minute):</p>
            <p style={{ fontSize: '0.85rem', color: '#666', marginBottom: '10px' }}>*Această acțiune va reseta cronometrul curent și va porni unul nou de la zero pentru durata de mai jos.</p>
            <input
              type="number"
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '1.2rem', fontWeight: 700, textAlign: 'center', marginBottom: '15px' }}
              value={updateTimeModal.duration}
              onChange={(e) => setUpdateTimeModal({ ...updateTimeModal, duration: e.target.value })}
            />

            <p style={{ marginBottom: '10px', fontWeight: 600 }}>Motivul modificării (opțional):</p>
            <textarea style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', minHeight: '80px' }}
              placeholder="Ex: Printul a eșuat, am reluat de la zero..."
              value={updateTimeModal.reason || ''}
              onChange={(e) => setUpdateTimeModal({ ...updateTimeModal, reason: e.target.value })}
            />
          </Modal>
        )}

        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      </main>
    </div>
  );
};

export default Admin;
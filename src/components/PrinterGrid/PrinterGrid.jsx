import React, { useState, useEffect } from 'react';
import { Monitor, Printer, Clock, AlertTriangle, CheckCircle, X, Download, Wrench, User, UploadCloud } from 'lucide-react';
import { io } from 'socket.io-client';
import Toast from '../Toast/Toast';
import Modal from '../Modal/Modal';
import './PrinterGrid.scss';

const PrinterGrid = () => {
  const [printers, setPrinters] = useState([]);
  const [activeUploadId, setActiveUploadId] = useState(() => localStorage.getItem('activeUploadId') || null);
  const [reservationToken, setReservationToken] = useState(() => localStorage.getItem('reservationToken') || null); // Aici salvăm cheia primită de la server
  const [selectedFiles, setSelectedFiles] = useState([]); // Array de fișiere
  const [currentTeamId, setCurrentTeamId] = useState(null);
  const [toast, setToast] = useState(null);
  const [showCancelModal, setShowCancelModal] = useState(false);

  const [isUploading, setIsUploading] = useState(false); // Să arătăm un loading spinner
  const [isDragging, setIsDragging] = useState(false);
  const [printDetails, setPrintDetails] = useState(""); // Observații opționale

  useEffect(() => {
    setCurrentTeamId(localStorage.getItem('teamId'));
  }, []);

  // Verificăm dacă echipa curentă are DEJA ceva la print (pentru a bloca alte rezervări)
  const isTeamAlreadyPrinting = printers.some(p =>
    p.teamId === currentTeamId && (p.status === 'printing' || p.status === 'booking')
  );
  // 1. Funcția care aduce imprimantele din backend
  const fetchPrinters = async () => {
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/printers`);
      const data = await res.json();

      // Adaptăm datele din Firebase la formatul pe care îl așteaptă interfața ta
      const formattedPrinters = data.map(p => {
        let status = 'available';
        let title = 'Disponibilă';
        let secondsLeft = 0;

        if (p.status === 'reserving') {
          status = 'booking';
          title = 'Se configurează...';

          if (p.reservedUntil) {
            const end = p.reservedUntil._seconds
              ? p.reservedUntil._seconds * 1000
              : new Date(p.reservedUntil).getTime();
            secondsLeft = Math.max(0, Math.floor((end - new Date().getTime()) / 1000));
          }
        } else if (p.status === 'occupied' || p.status === 'printing' || p.status === 'pending_admin') {
          status = 'printing';
          title = p.status === 'pending_admin' ? 'Așteaptă Admin' : 'Printare Activă';

          if (p.estimatedEndTime) {
            // Calculăm câte secunde mai sunt până se termină (Firebase are _seconds)
            const end = p.estimatedEndTime._seconds
              ? p.estimatedEndTime._seconds * 1000
              : new Date(p.estimatedEndTime).getTime();

            const now = new Date().getTime();
            secondsLeft = Math.max(0, Math.floor((end - now) / 1000));
          }
        } else if (p.status === 'maintenance') {
          status = 'maintenance';
          title = 'Mentenanță';
        }

        return {
          id: p.id,
          name: p.name,
          status: status,
          title: title,
          secondsLeft: secondsLeft,
          // Reținem detaliile echipei dacă imprimanta e ocupată
          user: p.teamDetails ? p.teamDetails.teamName : (p.status === 'reserving' ? 'În curs...' : null),
          teamId: p.currentTeam || p.reservingTeam,
          fileName: ''
        };
      });
      const normalPrinters = formattedPrinters.filter(p => !p.name.toLowerCase().includes('zortrax'));
      const zortraxPrinters = formattedPrinters.filter(p => p.name.toLowerCase().includes('zortrax'));

      setPrinters([...normalPrinters, ...zortraxPrinters]);
    } catch (err) {
      console.error("Eroare la aducerea imprimantelor:", err);
      setToast({ message: "Eroare la aducerea imprimantelor.", type: "error" });
    }
  };

  // 2. Conectarea la WebSockets și pornirea cronometrului local
  useEffect(() => {
    // Aducem datele la încărcarea paginii
    fetchPrinters();

    // Ne conectăm la serverul de Sockets pe portul 3001 (backend)
    const socket = io(`${process.env.REACT_APP_LINK_BACK}`);

    // Când serverul strigă "printersUpdated", noi facem iar fetch!
    socket.on('printersUpdated', () => {
        fetchPrinters();
      });

      // Cronometrul care scade secundele local pentru efectul vizual
      const timer = setInterval(() => {
        setPrinters(currentPrinters =>
          currentPrinters.map(printer => {
            if (printer.secondsLeft > 0 && printer.status !== 'maintenance') {
              return { ...printer, secondsLeft: printer.secondsLeft - 1 };
            }
            return printer;
          })
        );
      }, 1000);

      return () => {
        clearInterval(timer);
        socket.disconnect(); // Curățăm conexiunea la ieșirea din pagină
      };
    }, []);

    // --- NOU: CURĂȚARE AUTOMATĂ LA REFRESH/BACK ---
    useEffect(() => {
      const handleBeforeUnload = (e) => {
        if (reservationToken) {
          // Nu putem folosi fetch normal aici cu încredere, dar folosim sendBeacon sau un fetch rapid
          const token = localStorage.getItem('token');
          fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/cancel`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ printerId: activeUploadId }),
            keepalive: true // Foarte important pentru refresh/close
          });
        }
      };

      window.addEventListener('beforeunload', handleBeforeUnload);
      return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [reservationToken, activeUploadId]);

    // NOU: Cursor auto-closing upload modal when reservation expires globally
    useEffect(() => {
      if (activeUploadId) {
        const activePrinter = printers.find(p => p.id === activeUploadId);
        if (activePrinter && activePrinter.status !== 'booking') {
          setActiveUploadId(null);
          setReservationToken(null);
          setSelectedFiles([]);
          setPrintDetails("");
          setToast({ message: "Timpul de 5 minute a expirat! Imprimanta a redevenit liberă.", type: "warning" });
        }
      }
    }, [reservationToken, activeUploadId, printers]);

    // Sync state to localStorage to persist across refreshes
    useEffect(() => {
      if (activeUploadId) localStorage.setItem('activeUploadId', activeUploadId);
      else localStorage.removeItem('activeUploadId');
    }, [activeUploadId]);

    useEffect(() => {
      if (reservationToken) localStorage.setItem('reservationToken', reservationToken);
      else localStorage.removeItem('reservationToken');
    }, [reservationToken]);

    const formatTime = (seconds) => {
      if (seconds === null || seconds === undefined) return "--:--";
      const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
      const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
      const s = (seconds % 60).toString().padStart(2, '0');
      return `${h}:${m}:${s}`;
    };

    // 3. Când dă click pe "Rezervă Acum"
    const handleReserveClick = async (printerId) => {
      setToast(null);
      const token = localStorage.getItem('token');

      try {
        const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/lock/${printerId}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        const data = await res.json();

        if (res.ok) {
          // Dacă a reușit să blocheze imprimanta, salvăm token-ul temporar și deschidem fereastra de Upload
          setPrinters(currentPrinters =>
            currentPrinters.map(printer =>
              printer.id === printerId ? { ...printer, status: 'booking' } : printer
            )
          );
          setReservationToken(data.reservationToken);
          setActiveUploadId(printerId);
          // Serverul a trimis deja prin Socket semnalul către ceilalți că imprimanta e 'reserving'
        } else {
          // Dacă echipa mai are alta rezervată sau la print, afișăm eroarea
          setToast({ message: data.message, type: "error" });
        }
      } catch (err) {
        console.error(err);
        setToast({ message: 'Eroare de conexiune la blocarea imprimantei.', type: "error" });
      }
    };

    // Această funcție o vom lega de încărcarea fișierului real (în pasul următor)
    const handlePrint = async (printerId) => {
      if (selectedFiles.length === 0) {
        setToast({ message: "Te rog să selectezi cel puțin un fișier mai întâi!", type: "warning" });
        return;
      }

      setIsUploading(true);
      const token = localStorage.getItem('token');

      // Pregătim "pachetul" pentru server
      const formData = new FormData();
      selectedFiles.forEach(file => {
        formData.append('files', file);
      });
      formData.append('printerId', printerId);
      formData.append('reservationToken', reservationToken);
      formData.append('printDetails', printDetails); // Trimitem observațiile
      formData.append('wantsToBePresent', 'true'); // Presupunem că vrea să fie prezent

      try {
        const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/submit`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${ token }`
          // ATENȚIE: La FormData NU punem 'Content-Type': 'application/json'
        },
        body: formData
      });

      const data = await res.json();

      if (res.ok) {
        setToast({ message: "Fișiere trimise cu succes! Așteptăm aprobarea Adminului.", type: "success" });
        setActiveUploadId(null);
        setSelectedFiles([]);
        setReservationToken(null);
        setPrintDetails(""); // Resetăm observațiile
        // Serverul va emite 'printersUpdated' și imprimanta se va face Roșie/Printare Activă
      } else {
        setToast({ message: "Eroare: " + data.message, type: "error" });
      }
    } catch (err) {
      console.error(err);
      setToast({ message: "Eroare la trimiterea fișierului.", type: "error" });
    } finally {
      setIsUploading(false);
    }
  };

  const handleCancelBooking = async () => {
    setShowCancelModal(false);

    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${process.env.REACT_APP_LINK_BACK}/api/queue/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${ token }`
        },
        body: JSON.stringify({ printerId: activeUploadId })
      });

      if (res.ok) {
        setActiveUploadId(null);
        setReservationToken(null);
        setSelectedFiles([]);
        setPrintDetails(""); // Resetăm observațiile
        setToast({ message: "Rezervarea a fost anulată.", type: "success" });
      } else {
        const errorData = await res.json();
        setToast({ message: errorData.message || "Eroare la anulare.", type: "error" });
      }
    } catch (err) {
      setToast({ message: "Eroare de conexiune la anulare.", type: "error" });
    }
  };

  const getIcon = (status) => {
    switch (status) {
      case 'available': return <CheckCircle size={36} strokeWidth={2.5} />;
      case 'printing': return <Printer size={36} strokeWidth={2.5} />;
      case 'booking': return <AlertTriangle size={36} strokeWidth={2.5} />;
      case 'maintenance': return <Wrench size={36} strokeWidth={2.5} />;
      default: return <Printer size={36} />;
    }
  };

  // --- FUNCȚII PENTRU DRAG & DROP ---
  const handleDragOver = (e) => {
    e.preventDefault(); // Oprește browserul din a deschide fișierul
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);

    // Prindem fișierele aruncate
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const stlFiles = Array.from(e.dataTransfer.files).filter(file => file.name.toLowerCase().endsWith('.stl'));
      if (stlFiles.length > 0) {
        setSelectedFiles(prev => {
          const combined = [...prev, ...stlFiles];
          if (combined.length > 5) {
            setToast({ message: "Poți încărca maxim 5 fișiere odată.", type: "warning" });
            return combined.slice(0, 5);
          }
          return combined;
        });
      } else {
        setToast({ message: "Doar fișiere .STL sunt acceptate.", type: "warning" });
      }
    }
  };

  return (
    <div className="printer-grid-container">
      {printers.length === 0 ? <p style={{ textAlign: 'center', width: '100%' }}>Se încarcă imprimantele...</p> : null}

      {printers.map((printer) => (
        <div key={printer.id} className={`printer-card ${printer.status}`}>

          {/* Am ascuns numărul dacă ID-ul e un string lung (cum e la Firebase) */}
          <span className="printer-number" style={{ fontSize: '12px' }}>{printer.name.split(' ')[0]}</span>

          {/* DISPLAY PRINCIPAL */}
          <div className="status-display">
            <div className="icon-wrapper">
              {getIcon(printer.status)}
            </div>

            <h3>{printer.name}</h3>

            <div className="info-block">
              <div className="status-pill">{printer.title}</div>

              {(printer.status === 'printing' || printer.status === 'booking') && printer.secondsLeft > 0 && (
                <div className="mini-timer">{formatTime(printer.secondsLeft)}</div>
              )}
            </div>
          </div>

          {/* SLIDE DOWN PANEL (Hover) */}
          <div className={`slide-panel ${activeUploadId === printer.id ? 'hidden' : ''}`}>
            <div className="panel-content">
              {printer.status === 'printing' && (
                <>
                  <Clock size={32} className="mb-2" />
                  <h2 style={{ fontSize: '2rem', margin: '5px 0' }}>{formatTime(printer.secondsLeft)}</h2>
                  <p style={{ opacity: 0.8 }}>Rămas</p>
                  <p style={{ fontWeight: 'bold', marginTop: '10px' }}>{printer.fileName || 'Fișier în lucru'}</p>
                  <div className="user-badge">
                    <User size={12} /> {printer.teamId === currentTeamId ? 'Echipa Ta' : (printer.user || 'Altă Echipă')}
                  </div>
                </>
              )}

              {printer.status === 'available' && (
                !isTeamAlreadyPrinting ? (
                  <button className="action-btn" onClick={() => handleReserveClick(printer.id)}>Rezervă Acum</button>
                ) : (
                  <p className="locked-user" style={{ color: 'white', fontWeight: 'bold', padding: '10px' }}>Ai deja un print activ pe altă imprimantă.</p>
                )
              )}

              {/* STATUS: BOOKING (GALBEN/PORTOCALIU) */}
              {printer.status === 'booking' && (
                <>
                  <AlertTriangle size={32} className="mb-2 icon-warn" />
                  <h4>Se configurează</h4>
                  {printer.secondsLeft > 0 && (
                    <h2 style={{ fontSize: '1.5rem', margin: '5px 0' }}>{formatTime(printer.secondsLeft)}</h2>
                  )}
                  <p className="locked-user">De către o echipă</p>
                </>
              )}

              {printer.status === 'maintenance' && (
                <>
                  <Wrench size={32} className="mb-2" />
                  <h4>Mentenanță</h4>
                  <p>Indisponibilă momentan.</p>
                </>
              )}
            </div>
          </div>

          {/* UPLOAD OVERLAY */}
          <div className={`upload-overlay ${activeUploadId === printer.id ? 'active' : ''}`}>
            <button className="close-btn" onClick={handleCancelBooking}><X /></button>
            <h3>Setup {printer.name}</h3>

            <div
              className="drag-drop-area"
              style={{
                cursor: "pointer",
                position: 'relative',
                border: isDragging ? '2px dashed #0056b3' : '', // Se face albastră când tragi un fișier
                backgroundColor: isDragging ? 'rgba(0, 86, 179, 0.05)' : '',
                padding: "10px"
              }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <UploadCloud size={40} className="cloud-icon" color={isDragging ? '#0056b3' : 'currentColor'} />

              {selectedFiles.length === 0 ? (
                <>
                  <p>Trage fișierele .STL aici sau dă click</p>
                  <input
                    type="file"
                    multiple
                    accept=".stl"
                    onChange={(e) => {
                      const stlFiles = Array.from(e.target.files).filter(file => file.name.toLowerCase().endsWith('.stl'));
                      setSelectedFiles(prev => {
                        const combined = [...prev, ...stlFiles];
                        if (combined.length > 5) {
                          setToast({ message: "Poți încărca maxim 5 fișiere odată.", type: "warning" });
                          return combined.slice(0, 5);
                        }
                        return combined;
                      });
                    }}
                    hidden
                    id={`file-input-${printer.id}`}
                  />
                  <button
                    className="action-btn"
                    style={{
                      background: '#003566',
                      color: 'white',
                      padding: '8px 16px',
                      fontSize: '0.8rem',
                      borderRadius: '8px',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 2px 8px rgba(0, 53, 102, 0.15)',
                      marginTop: '10px'
                    }}
                    onClick={() => document.getElementById(`file-input-${printer.id}`).click()}
                  >
                    Selectează .STL
                  </button>
                </>
              ) : (
                <div style={{ textAlign: 'center' }}>
                  <CheckCircle size={48} color="#208A39" />
                  <p>{selectedFiles.length} fișiere .STL selectate</p>
                  <ul style={{ listStyle: 'none', padding: 0, fontSize: '0.82rem', color: '#666', maxHeight: '90px', overflowY: 'auto', marginBottom: '10px' }}>
                    {selectedFiles.map((f, idx) => <li key={idx} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '2px 0' }}>{f.name}</li>)}
                  </ul>
                  <button style={{ background: 'none', border: 'none', color: '#dc3545', cursor: 'pointer', fontSize: '0.8rem', paddingBottom: '10px' }} onClick={() => setSelectedFiles([])}>Șterge tot</button>
                </div>
              )}
            </div>

            {/* INPUT OPTIONAL PENTRU DETALII */}
            <div className="details-input-container" style={{ width: '100%', marginBottom: '15px' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', color: '#555', fontWeight: 600 }}>
                Detalii / Observații print (opțional):
              </label>
              <textarea
                placeholder="Ex: Rezoluție, umplere (infill), suport..."
                value={printDetails}
                onChange={(e) => setPrintDetails(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: '60px',
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid #ddd',
                  fontFamily: 'inherit',
                  fontSize: '0.9rem',
                  resize: 'none',
                  background: 'rgba(255, 255, 255, 0.8)'
                }}
              />
            </div>

            <button className="confirm-print-btn" disabled={isUploading} onClick={() => handlePrint(printer.id)}>{isUploading ? 'Se trimite...' : 'Trimite Proiectul'}</button>

            <button
              className="close-btn-text"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#666',
                marginTop: '10px',
                cursor: 'pointer',
                textDecoration: 'underline'
              }}
              onClick={() => setShowCancelModal(true)}
            >
              Anulează Rezervarea
            </button>
          </div>

        </div>
      ))}
      {/* GESTIUNE ANULARE (MODAL CUSTOM) */}
      {showCancelModal && (
        <Modal
          title="Siguir vrei să anulezi?"
          onClose={() => setShowCancelModal(false)}
          footer={
            <>
              <button className="confirm-print-btn" style={{ background: '#666' }} onClick={() => setShowCancelModal(false)}>Înapoi</button>
              <button className="confirm-print-btn" style={{ background: '#dc3545' }} onClick={handleCancelBooking}>Da, anulează</button>
            </>
          }
        >
          <p>Dacă anulezi acum, alți colegi vor putea rezerva această imprimantă.</p>
        </Modal>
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
};

export default PrinterGrid;
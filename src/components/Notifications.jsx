import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Button, Badge, Spinner } from 'react-bootstrap';
import { 
  FiBell, FiCheckCircle, FiTrash2, FiClock, FiInfo, FiAlertTriangle, FiCheck 
} from "react-icons/fi";
import { collection, query, where, onSnapshot, doc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { ToastNotification } from './CustomAlerts';
import { format } from 'date-fns';

const Notifications = ({ setActiveTab }) => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' or 'unread'
  const [toast, setToast] = useState({ show: false, msg: '', type: '' });

  const currentUser = auth.currentUser;

  // --- 1. Fetch Notifications (Fixed Sorting) ---
  useEffect(() => {
    if (!currentUser) return;

    // 🔥 FIX: Removed 'orderBy' from query to prevent Index Error
    const q = query(
      collection(db, "notifications"),
      where("targetUserId", "==", currentUser.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      
      // 🔥 FIX: Sorting done here manually (Newest First)
      data.sort((a, b) => {
          const timeA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(0);
          const timeB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(0);
          return timeB - timeA; 
      });

      setNotifications(data);
      setLoading(false);
    }, (error) => {
      console.error("Notif Fetch Error:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // --- 2. Handlers ---
  const markAsRead = async (id) => {
    try {
      const notifRef = doc(db, "notifications", id);
      // 🔥 Updated: Sets both 'read' and 'seen' to true for compatibility
      await updateDoc(notifRef, { read: true, seen: true }); 
    } catch (error) { console.error("Error updating:", error); }
  };

  const deleteNotification = async (id) => {
    try {
      await deleteDoc(doc(db, "notifications", id));
      showToast("Notification removed", "success");
    } catch (error) { showToast("Error deleting", "error"); }
  };

  const markAllRead = async () => {
    // Check both 'read' and 'seen' properties
    const unread = notifications.filter(n => !n.read && !n.seen);
    if (unread.length === 0) return;

    try {
      const batch = writeBatch(db);
      unread.forEach(n => {
        const ref = doc(db, "notifications", n.id);
        batch.update(ref, { read: true, seen: true });
      });
      await batch.commit();
      showToast("All marked as read!", "success");
    } catch (error) { showToast("Batch update failed", "error"); }
  };

  const clearAll = async () => {
    if (!window.confirm("Delete ALL notifications?")) return;
    try {
      const batch = writeBatch(db);
      notifications.forEach(n => {
        const ref = doc(db, "notifications", n.id);
        batch.delete(ref);
      });
      await batch.commit();
      showToast("All notifications cleared", "success");
    } catch (error) { showToast("Clear failed", "error"); }
  };

  const showToast = (msg, type) => { setToast({ show: true, msg, type }); setTimeout(() => setToast({ show: false, msg: '', type: '' }), 3000); };

  // --- 3. Filter Logic (Checks both read & seen) ---
  const displayList = filter === 'unread' 
    ? notifications.filter(n => !n.read && !n.seen) 
    : notifications;

  // --- 4. Styles ---
  const s = {
    page: { paddingBottom: '80px', animation: 'fadeIn 0.4s ease' },
    headerCard: {
        background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
        color: 'white', borderRadius: '16px', padding: '30px', marginBottom: '25px',
        boxShadow: '0 10px 20px -5px rgba(79, 70, 229, 0.3)'
    },
    notifCard: (isRead) => ({
        borderLeft: isRead ? '4px solid #cbd5e1' : '4px solid #3b82f6',
        backgroundColor: isRead ? '#ffffff' : '#eff6ff',
        borderRadius: '12px', padding: '16px', marginBottom: '12px',
        boxShadow: '0 2px 5px rgba(0,0,0,0.03)', transition: 'all 0.2s',
        display: 'flex', alignItems: 'start', justifyContent: 'space-between'
    }),
    iconBox: (type) => ({
        width: '40px', height: '40px', borderRadius: '50%', 
        display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: '15px', flexShrink: 0,
        backgroundColor: type === 'alert' ? '#fee2e2' : type === 'success' ? '#dcfce7' : '#e0f2fe',
        color: type === 'alert' ? '#ef4444' : type === 'success' ? '#16a34a' : '#0284c7'
    })
  };

  const getIcon = (type) => {
      if (type === 'alert' || type === 'critical') return <FiAlertTriangle size={18}/>;
      if (type === 'success') return <FiCheckCircle size={18}/>;
      return <FiInfo size={18}/>;
  };

  const formatTime = (timestamp) => {
      if (!timestamp?.toDate) return '';
      return format(timestamp.toDate(), 'dd MMM, hh:mm a');
  };

  if (loading) return <div className="text-center py-5"><Spinner animation="border" variant="primary"/></div>;

  return (
    <div style={s.page}>
      <ToastNotification show={toast.show} message={toast.msg} type={toast.type} onClose={() => setToast({ ...toast, show: false })} />

      {/* HEADER */}
      <div style={s.headerCard} className="d-flex justify-content-between align-items-center">
         <div>
            <h2 className="fw-bold mb-1 d-flex align-items-center"><FiBell className="me-3"/> Notifications</h2>
            <div className="opacity-75">Stay updated with stock alerts & system messages.</div>
         </div>
         <div className="d-none d-md-block text-end">
            <div className="display-6 fw-bold">{notifications.filter(n => !n.read && !n.seen).length}</div>
            <small className="text-uppercase fw-bold" style={{letterSpacing:'1px'}}>Unread</small>
         </div>
      </div>

      <Container fluid className="p-0">
        <Row className="g-4">
            <Col lg={8} className="mx-auto">
                {/* CONTROLS */}
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <div className="bg-white p-1 rounded-pill border shadow-sm d-flex">
                        <Button 
                            variant={filter === 'all' ? 'dark' : 'light'} 
                            className="rounded-pill px-4 py-1 fw-bold border-0" 
                            size="sm" onClick={() => setFilter('all')}
                        >
                            All
                        </Button>
                        <Button 
                            variant={filter === 'unread' ? 'dark' : 'light'} 
                            className="rounded-pill px-4 py-1 fw-bold border-0" 
                            size="sm" onClick={() => setFilter('unread')}
                        >
                            Unread
                        </Button>
                    </div>
                    
                    <div className="d-flex gap-2">
                        {notifications.some(n => !n.read && !n.seen) && (
                            <Button variant="outline-primary" size="sm" className="rounded-pill px-3 fw-bold" onClick={markAllRead}>
                                <FiCheck className="me-1"/> Mark All Read
                            </Button>
                        )}
                        {notifications.length > 0 && (
                            <Button variant="outline-danger" size="sm" className="rounded-pill px-3 fw-bold" onClick={clearAll}>
                                <FiTrash2 className="me-1"/> Clear All
                            </Button>
                        )}
                    </div>
                </div>

                {/* LIST */}
                {displayList.length === 0 ? (
                    <div className="text-center py-5 text-muted bg-white rounded-4 border">
                        <div className="mb-3 p-4 bg-light rounded-circle d-inline-block">
                            <FiBell size={40} className="opacity-25"/>
                        </div>
                        <h5>All caught up!</h5>
                        <p className="mb-0">No new notifications to show.</p>
                    </div>
                ) : (
                    displayList.map(n => {
                        const isRead = n.read || n.seen;
                        return (
                            <div key={n.id} style={s.notifCard(isRead)} className="hover-scale-sm">
                                <div className="d-flex w-100" onClick={() => !isRead && markAsRead(n.id)} style={{cursor: 'pointer'}}>
                                    <div style={s.iconBox(n.type || 'info')}>
                                        {getIcon(n.type)}
                                    </div>
                                    <div className="flex-grow-1">
                                        <div className="d-flex justify-content-between align-items-start">
                                            <h6 className={`mb-1 ${isRead ? 'text-dark' : 'text-primary fw-bold'}`}>
                                                {n.title || "System Alert"}
                                            </h6>
                                            <small className="text-muted d-flex align-items-center ms-2" style={{fontSize: '0.75rem'}}>
                                                <FiClock size={10} className="me-1"/> {formatTime(n.createdAt)}
                                            </small>
                                        </div>
                                        <p className="mb-0 text-secondary small" style={{lineHeight: '1.4'}}>
                                            {n.body || n.message}
                                        </p>
                                    </div>
                                </div>
                                
                                <div className="d-flex flex-column justify-content-center ps-3 border-start ms-3">
                                    <Button variant="link" className="text-muted p-0 opacity-50 hover-opacity-100" onClick={(e) => { e.stopPropagation(); deleteNotification(n.id); }}>
                                        <FiTrash2 size={16}/>
                                    </Button>
                                </div>
                            </div>
                        );
                    })
                )}
            </Col>
        </Row>
      </Container>
    </div>
  );
};

export default Notifications;
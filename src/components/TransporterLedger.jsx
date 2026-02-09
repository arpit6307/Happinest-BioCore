import React, { useState, useEffect, useRef } from 'react';
import { Row, Col, Form, Button, InputGroup, Badge, Modal, Spinner, Card, OverlayTrigger, Tooltip } from 'react-bootstrap';
import { 
  FiSearch, FiDownload, FiDollarSign, FiCalendar, 
  FiTrash2, FiPlus, FiTruck, FiMapPin, FiUser, FiChevronDown, FiSave, FiFileText, FiActivity, FiClock, FiFilter
} from "react-icons/fi";
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, serverTimestamp, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Loader from './Loader';
import { ToastNotification, ConfirmationModal } from './CustomAlerts';

const TransporterLedger = ({ userRole, selectedBranch }) => {
  const [transactions, setTransactions] = useState([]);
  const [transporters, setTransporters] = useState([]); // List of transporters
  const [loading, setLoading] = useState(true);
  
  // Stats
  const [stats, setStats] = useState({ totalFreight: 0, totalAdvance: 0, totalBalance: 0 });

  // Form State
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    transporterName: '',
    vehicleNo: '',
    routeFrom: selectedBranch === 'All' ? 'Delhi' : selectedBranch,
    routeTo: '',
    totalFreight: '',
    advancePaid: '',
    remarks: ''
  });
  
  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterTransporter, setFilterTransporter] = useState('All'); 

  const [submitLoading, setSubmitLoading] = useState(false);

  // Modal States
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportConfig, setExportConfig] = useState({ range: 'last30', transporter: 'All', customStart: '', customEnd: '' });
  
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [toast, setToast] = useState({ show: false, msg: '', type: 'success' });

  // Dropdown UI
  const [isTransporterOpen, setIsTransporterOpen] = useState(false);
  const transporterRef = useRef(null);

  // --- 1. Fetch Data ---
  useEffect(() => {
    // Listen to Transporter Ledger
    const q = query(collection(db, "transporter_ledger"), orderBy("date", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setTransactions(data);
      calculateStats(data);
      
      // Extract unique transporters for filter
      const uniqueTransporters = [...new Set(data.map(item => item.transporterName))];
      setTransporters(uniqueTransporters.sort());
      
      setLoading(false);
    }, (error) => {
      console.error("Fetch Error:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // --- 2. Calculate Stats ---
  const calculateStats = (data) => {
    let freight = 0, advance = 0, balance = 0;
    data.forEach(t => {
        freight += Number(t.totalFreight) || 0;
        advance += Number(t.advancePaid) || 0;
        balance += (Number(t.totalFreight) - Number(t.advancePaid));
    });
    setStats({ totalFreight: freight, totalAdvance: advance, totalBalance: balance });
  };

  // --- 3. Handlers ---
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.transporterName || !formData.totalFreight || !formData.routeTo) {
      showToast("⚠️ Please fill details (Transporter, Route, Amount)", "warning");
      return;
    }
    
    setSubmitLoading(true);
    try {
      const freight = Number(formData.totalFreight) || 0;
      const advance = Number(formData.advancePaid) || 0;
      const balance = freight - advance;

      await addDoc(collection(db, "transporter_ledger"), {
        ...formData,
        totalFreight: freight,
        advancePaid: advance,
        balanceAmount: balance,
        createdAt: serverTimestamp(),
        entryBy: userRole
      });
      
      setFormData({ 
        date: new Date().toISOString().split('T')[0], 
        transporterName: '', vehicleNo: '', 
        routeFrom: selectedBranch === 'All' ? 'Delhi' : selectedBranch, 
        routeTo: '', totalFreight: '', advancePaid: '', remarks: '' 
      });
      showToast("✅ Trip Added Successfully!", "success");
    } catch (error) {
      showToast("❌ Error saving data", "error");
    }
    setSubmitLoading(false);
  };

  const handleDeleteClick = (id) => {
    setItemToDelete(id);
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      await deleteDoc(doc(db, "transporter_ledger", itemToDelete));
      showToast("🗑️ Entry deleted", "success");
    } catch (error) { showToast("Delete failed", "error"); }
    setShowDeleteModal(false);
  };

  const showToast = (msg, type) => { setToast({ show: true, msg, type }); };

  // --- 4. Export PDF ---
  const exportPDF = () => {
    const doc = new jsPDF();
    const { range, transporter, customStart, customEnd } = exportConfig;
    let filtered = transactions;
    const today = new Date();
    
    // Filter Date
    if (range === 'last30') {
        const dateLimit = new Date(); dateLimit.setDate(today.getDate() - 30);
        filtered = filtered.filter(t => new Date(t.date) >= dateLimit);
    } else if (range === 'thisMonth') {
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        filtered = filtered.filter(t => new Date(t.date) >= startOfMonth);
    } else if (range === 'custom' && customStart && customEnd) {
        filtered = filtered.filter(t => t.date >= customStart && t.date <= customEnd);
    }

    if (transporter !== 'All') filtered = filtered.filter(t => t.transporterName === transporter);

    // PDF Header
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.text("Transporter Account Statement", 14, 25);
    
    doc.setFontSize(10);
    doc.setTextColor(200, 200, 200);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 150, 25, { align: 'right' });
    doc.text(`Transporter: ${transporter}`, 14, 35);

    // Totals for PDF
    let pdfFreight = 0, pdfAdvance = 0, pdfBalance = 0;
    filtered.forEach(t => {
        pdfFreight += t.totalFreight;
        pdfAdvance += t.advancePaid;
        pdfBalance += t.balanceAmount;
    });

    doc.setTextColor(40, 40, 40);
    doc.setFontSize(11);
    doc.text(`Total Freight: ${pdfFreight}`, 14, 50);
    doc.text(`Total Paid: ${pdfAdvance}`, 80, 50);
    doc.setTextColor(220, 38, 38);
    doc.text(`Pending Balance: ${pdfBalance}`, 150, 50);

    const tableColumn = ["Date", "Transporter", "Route", "Vehicle", "Freight", "Adv", "Bal"];
    const tableRows = filtered.map((t) => [
      t.date, t.transporterName, `${t.routeFrom}->${t.routeTo}`, t.vehicleNo, 
      t.totalFreight, t.advancePaid, t.balanceAmount
    ]);

    autoTable(doc, {
      head: [tableColumn], body: tableRows, startY: 55, theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [15, 23, 42] }
    });

    doc.save(`Transporter_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`);
    setShowExportModal(false);
    showToast("📄 PDF Downloaded!", "success");
  };

  // Close Dropdowns
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (transporterRef.current && !transporterRef.current.contains(event.target)) setIsTransporterOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Display Filter
  const displayList = transactions.filter(t => {
    const searchMatch = t.transporterName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                        t.routeTo.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        t.vehicleNo.toLowerCase().includes(searchTerm.toLowerCase());
    const transporterMatch = filterTransporter === 'All' ? true : t.transporterName === filterTransporter;
    const dateMatch = filterDate ? t.date === filterDate : true;
    return searchMatch && transporterMatch && dateMatch;
  });

  // --- STYLES ---
  const s = {
    pageContainer: { paddingBottom: '80px', animation: 'fadeIn 0.5s ease-in-out', background: '#f8fafc', minHeight: '100vh', padding: '20px' },
    statCard: (color) => ({
        background: 'white', borderRadius: '16px', padding: '20px', 
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)', borderLeft: `5px solid ${color}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '100%'
    }),
    formCard: { background: 'white', borderRadius: '20px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05)', overflow: 'hidden' },
    inputLabel: { fontSize: '0.8rem', fontWeight: '700', color: '#64748b', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' },
    modernInput: { background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '12px 15px', width: '100%', fontSize: '0.95rem', fontWeight: '600', color: '#334155', outline: 'none', transition: 'all 0.2s' },
    trxCard: {
        background: 'white', borderRadius: '16px', padding: '16px', marginBottom: '12px',
        boxShadow: '0 2px 4px rgba(0,0,0,0.02)', border: '1px solid #f1f5f9',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', transition: 'transform 0.2s', cursor: 'pointer'
    },
    iconBox: { width: '45px', height: '45px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', background: '#eff6ff', color: '#3b82f6', marginRight: '15px' },
    amountBox: { fontSize: '1rem', fontWeight: '700', textAlign: 'right' }
  };

  if (loading) return <Loader text="Loading Ledger..." />;

  return (
    <div style={s.pageContainer}>
      <ToastNotification show={toast.show} message={toast.msg} type={toast.type} onClose={() => setToast({...toast, show: false})} />
      <ConfirmationModal show={showDeleteModal} onClose={() => setShowDeleteModal(false)} onConfirm={confirmDelete} title="Delete Record?" message="Action cannot be undone." type="danger" confirmText="Delete" />

      {/* EXPORT MODAL */}
      <Modal show={showExportModal} onHide={() => setShowExportModal(false)} centered size="md">
        <Modal.Header closeButton className="border-0"><Modal.Title className="fw-bold">📄 Export Report</Modal.Title></Modal.Header>
        <Modal.Body className="px-4 pb-4">
            <Form.Group className="mb-3">
                <label style={s.inputLabel}>Filter by Transporter</label>
                <Form.Select value={exportConfig.transporter} onChange={(e) => setExportConfig({...exportConfig, transporter: e.target.value})} style={s.modernInput}>
                    <option value="All">All Transporters</option>
                    {transporters.map(t => <option key={t} value={t}>{t}</option>)}
                </Form.Select>
            </Form.Group>
            
            <label style={s.inputLabel}>Time Period</label>
            <div className="d-grid gap-2 mb-3">
                {['last30', 'thisMonth', 'all'].map(r => (
                    <Button key={r} variant={exportConfig.range === r ? 'dark' : 'light'} size="sm" className="flex-grow-1 fw-bold rounded-3" onClick={() => setExportConfig({ ...exportConfig, range: r })}>
                        {r === 'last30' ? 'Last 30 Days' : r === 'thisMonth' ? 'This Month' : 'All Time'}
                    </Button>
                ))}
            </div>
        </Modal.Body>
        <Modal.Footer className="border-0 px-4 pb-4 pt-0">
            <Button variant="primary" className="w-100 py-2 rounded-3 fw-bold shadow-sm" onClick={exportPDF}>Download PDF</Button>
        </Modal.Footer>
      </Modal>

      {/* HEADER STATS */}
      <div className="mb-4">
        <div className="d-flex justify-content-between align-items-center mb-4">
            <div>
                <h3 className="fw-bold text-dark mb-0 d-flex align-items-center"><FiTruck className="me-2 text-primary"/> Transporter Ledger</h3>
                <p className="text-muted small mb-0">Track Freight, Advance & Balance</p>
            </div>
            <div className="d-none d-md-block">
                <Button variant="dark" onClick={() => setShowExportModal(true)} className="rounded-pill px-4 fw-bold shadow-sm"><FiDownload className="me-2"/> Report</Button>
            </div>
        </div>

        <Row className="g-3 mb-4">
            <Col md={4}>
                <div style={s.statCard('#3b82f6')}>
                    <div><div className="text-muted small fw-bold text-uppercase">Total Freight (Bhada)</div><div className="fs-4 fw-bold text-dark mt-1">₹{stats.totalFreight.toLocaleString()}</div></div>
                    <div className="bg-primary bg-opacity-10 p-3 rounded-circle text-primary"><FiTruck size={24}/></div>
                </div>
            </Col>
            <Col md={4}>
                <div style={s.statCard('#10b981')}>
                    <div><div className="text-muted small fw-bold text-uppercase">Total Paid (Advance)</div><div className="fs-4 fw-bold text-dark mt-1">₹{stats.totalAdvance.toLocaleString()}</div></div>
                    <div className="bg-success bg-opacity-10 p-3 rounded-circle text-success"><FiDollarSign size={24}/></div>
                </div>
            </Col>
            <Col md={4}>
                <div style={s.statCard('#ef4444')}>
                    <div><div className="text-muted small fw-bold text-uppercase">Pending Balance</div><div className="fs-4 fw-bold text-danger mt-1">₹{stats.totalBalance.toLocaleString()}</div></div>
                    <div className="bg-danger bg-opacity-10 p-3 rounded-circle text-danger"><FiActivity size={24}/></div>
                </div>
            </Col>
        </Row>
      </div>

      <Row className="g-4">
        {/* LEFT: ADD FORM */}
        <Col lg={4}>
            <Card style={s.formCard}>
                <div className="p-4 bg-white">
                    <h6 className="fw-bold text-dark mb-4 d-flex align-items-center"><FiPlus className="me-2 text-primary"/> New Trip Entry</h6>
                    <Form onSubmit={handleSubmit}>
                        <Form.Group className="mb-3">
                            <label style={s.inputLabel}>Date</label>
                            <input type="date" name="date" value={formData.date} onChange={handleInputChange} style={s.modernInput} />
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <label style={s.inputLabel}>Transporter Name</label>
                            <input type="text" name="transporterName" placeholder="e.g. Ramesh Transport" value={formData.transporterName} onChange={handleInputChange} style={s.modernInput} required/>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <label style={s.inputLabel}>Vehicle No.</label>
                            <input type="text" name="vehicleNo" placeholder="e.g. UP-32-XX-0000" value={formData.vehicleNo} onChange={handleInputChange} style={s.modernInput} />
                        </Form.Group>

                        <Row className="g-2 mb-3">
                            <Col><label style={s.inputLabel}>From</label><input type="text" name="routeFrom" value={formData.routeFrom} onChange={handleInputChange} style={s.modernInput} /></Col>
                            <Col><label style={s.inputLabel}>To</label><input type="text" name="routeTo" placeholder="e.g. Gorakhpur" value={formData.routeTo} onChange={handleInputChange} style={s.modernInput} required/></Col>
                        </Row>

                        <div className="p-3 bg-light rounded-3 mb-3 border">
                            <Form.Group className="mb-2">
                                <label style={s.inputLabel}>Total Freight (Kiraya)</label>
                                <input type="number" name="totalFreight" placeholder="0" value={formData.totalFreight} onChange={handleInputChange} style={{...s.modernInput, fontWeight:'bold'}} required/>
                            </Form.Group>
                            <Form.Group className="mb-0">
                                <label style={s.inputLabel}>Advance Paid</label>
                                <input type="number" name="advancePaid" placeholder="0" value={formData.advancePaid} onChange={handleInputChange} style={s.modernInput} />
                            </Form.Group>
                        </div>

                        <Button type="submit" variant="primary" className="w-100 py-3 fw-bold rounded-4 shadow-sm" disabled={submitLoading}>
                            {submitLoading ? <Spinner size="sm"/> : <><FiSave className="me-2"/> Save Trip Details</>}
                        </Button>
                    </Form>
                </div>
            </Card>
        </Col>

        {/* RIGHT: LIST */}
        <Col lg={8}>
            <div className="d-flex justify-content-between align-items-center mb-3">
                <h6 className="fw-bold text-dark m-0">Trips & Payments</h6>
                <div className="d-flex gap-2">
                    <Form.Select size="sm" style={{width: '140px', borderRadius: '8px'}} value={filterTransporter} onChange={(e) => setFilterTransporter(e.target.value)}>
                        <option value="All">All Transporters</option>
                        {transporters.map(t => <option key={t} value={t}>{t}</option>)}
                    </Form.Select>
                    <input type="date" style={{...s.modernInput, width: 'auto', padding: '6px', fontSize: '0.85rem'}} value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
                </div>
            </div>

            <div style={{maxHeight: '600px', overflowY: 'auto', paddingBottom: '20px'}}>
                {loading ? <div className="text-center py-5"><Spinner animation="border" variant="primary" /></div> : displayList.length === 0 ? <div className="text-center py-5 text-muted">No records found.</div> : (
                    displayList.map((item) => (
                        <div key={item.id} style={s.trxCard} className="hover-scale-sm">
                            <div className="d-flex align-items-center flex-grow-1">
                                <div style={s.iconBox}><FiTruck/></div>
                                <div>
                                    <div className="d-flex align-items-center gap-2 mb-1">
                                        <span className="fw-bold text-dark">{item.transporterName}</span>
                                        <Badge bg="light" text="dark" className="border fw-normal text-secondary" style={{fontSize:'0.7rem'}}>{item.vehicleNo}</Badge>
                                    </div>
                                    <div className="d-flex align-items-center gap-3 text-muted small">
                                        <span className="d-flex align-items-center gap-1"><FiCalendar size={12}/> {item.date}</span>
                                        <span className="d-flex align-items-center gap-1"><FiMapPin size={12}/> {item.routeFrom} ➝ {item.routeTo}</span>
                                    </div>
                                </div>
                            </div>
                            
                            <div className="text-end ps-3">
                                <div style={{fontSize: '0.85rem', color:'#64748b'}}>Total: ₹{Number(item.totalFreight).toLocaleString()}</div>
                                <div style={{fontSize: '0.85rem', color:'#10b981'}}>Adv: - ₹{Number(item.advancePaid).toLocaleString()}</div>
                                <div style={{...s.amountBox, color: item.balanceAmount > 0 ? '#ef4444' : '#10b981'}}>
                                    Bal: ₹{Number(item.balanceAmount).toLocaleString()}
                                </div>
                                <OverlayTrigger placement="top" overlay={<Tooltip id={`del-${item.id}`}>Delete</Tooltip>}>
                                    <Button variant="link" className="text-muted p-0 mt-1 opacity-50 hover-opacity-100" onClick={() => handleDeleteClick(item.id)}><FiTrash2 size={16}/></Button>
                                </OverlayTrigger>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </Col>
      </Row>
    </div>
  );
};

export default TransporterLedger;
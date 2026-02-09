import React, { useState, useEffect, useRef } from 'react';
import { Row, Col, Form, Button, InputGroup, Badge, Modal, Spinner, Card, OverlayTrigger, Tooltip } from 'react-bootstrap';
import { 
  FiSearch, FiDownload, FiDollarSign, FiCalendar, 
  FiTrash2, FiPlus, FiUserCheck, FiTruck, FiDroplet, 
  FiMapPin, FiList, FiChevronDown, FiCheck, FiSave, FiX, FiFileText, FiActivity, FiClock, FiSettings, FiFilter
} from "react-icons/fi";
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, serverTimestamp, getDocs, where } from 'firebase/firestore';
import { db } from '../firebase';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Loader from './Loader';
import { ToastNotification, ConfirmationModal } from './CustomAlerts';

const AbhayLedger = ({ userRole, userBranch, selectedBranch, setActiveTab }) => {
  const [transactions, setTransactions] = useState([]);
  const [abhayCats, setAbhayCats] = useState([]); 
  const [branchOptions, setBranchOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Stats
  const [stats, setStats] = useState({ total: 0, month: 0, today: 0 });

  // Form State
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    description: '',
    amount: '',
    category: '',
    branch: userBranch || 'Delhi'
  });
  
  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterBranch, setFilterBranch] = useState('All'); 

  const [submitLoading, setSubmitLoading] = useState(false);

  // Modal States
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportConfig, setExportConfig] = useState({ range: 'last30', branch: 'All', customStart: '', customEnd: '' });
  
  // Delete States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [toast, setToast] = useState({ show: false, msg: '', type: 'success' });

  // Custom Dropdown States
  const [isCatOpen, setIsCatOpen] = useState(false);
  const [isBranchOpen, setIsBranchOpen] = useState(false);
  const [isFilterBranchOpen, setIsFilterBranchOpen] = useState(false); 

  const catRef = useRef(null);
  const branchRef = useRef(null);
  const filterBranchRef = useRef(null);

  // --- 1. Fetch Data & Config ---
  useEffect(() => {
    const fetchConfig = async () => {
        try {
            // Categories
            const catSnap = await getDocs(collection(db, "settings_abhay_categories"));
            const cats = catSnap.docs.map(d => d.data().name);
            setAbhayCats(cats);
            
            // Branches
            const branchSnap = await getDocs(collection(db, "settings_branches"));
            const branches = branchSnap.docs.map(d => d.data().name);
            setBranchOptions(branches);
        } catch (error) { console.error("Config Error:", error); }
    };
    fetchConfig();

    const q = query(collection(db, "abhay_book"), orderBy("date", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setTransactions(data);
      calculateStats(data);
      setLoading(false);
    }, (error) => {
      console.error("Fetch Error:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Sync Global Filter
  useEffect(() => {
    if (selectedBranch && selectedBranch !== 'All') setFilterBranch(selectedBranch);
  }, [selectedBranch]);

  // Calculate Stats
  const calculateStats = (data) => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const todayStr = now.toISOString().split('T')[0];

    let total = 0, month = 0, today = 0;

    data.forEach(t => {
        const amt = Number(t.amount) || 0;
        const tDate = new Date(t.date || now);
        total += amt;
        if (tDate.getMonth() === currentMonth && tDate.getFullYear() === currentYear) month += amt;
        if (t.date === todayStr) today += amt;
    });
    setStats({ total, month, today });
  };

  // Handlers
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.amount || !formData.description || !formData.category) {
      showToast("⚠️ Please fill all fields", "warning");
      return;
    }
    setSubmitLoading(true);
    try {
      await addDoc(collection(db, "abhay_book"), {
        ...formData,
        amount: Number(formData.amount),
        createdAt: serverTimestamp(),
        entryBy: 'Manager'
      });
      setFormData({ date: new Date().toISOString().split('T')[0], description: '', amount: '', category: '', branch: formData.branch });
      showToast("✅ Payment Added Successfully!", "success");
    } catch (error) { showToast("❌ Error saving data", "error"); }
    setSubmitLoading(false);
  };

  // 🔥 FIX: Defined handleDeleteClick correctly
  const handleDeleteClick = (id) => {
    setItemToDelete(id);
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      await deleteDoc(doc(db, "abhay_book", itemToDelete));
      showToast("🗑️ Entry deleted", "success");
    } catch (error) { showToast("Delete failed", "error"); }
    setShowDeleteModal(false);
  };

  const showToast = (msg, type) => { setToast({ show: true, msg, type }); };

  // Redirect to Settings
  const handleRedirectToSettings = (section) => {
      if(setActiveTab) {
          setActiveTab(section);
      } else {
          showToast("Navigation Error: Reload Page", "error");
      }
  };

  // Export PDF
  const exportPDF = () => {
    const doc = new jsPDF();
    const { range, branch, customStart, customEnd } = exportConfig;
    let filtered = transactions;
    const today = new Date();
    
    if (range === 'last30') {
        const dateLimit = new Date(); dateLimit.setDate(today.getDate() - 30);
        filtered = filtered.filter(t => new Date(t.date) >= dateLimit);
    } else if (range === 'thisMonth') {
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        filtered = filtered.filter(t => new Date(t.date) >= startOfMonth);
    } else if (range === 'custom' && customStart && customEnd) {
        filtered = filtered.filter(t => t.date >= customStart && t.date <= customEnd);
    }

    if (branch !== 'All') filtered = filtered.filter(t => t.branch === branch);

    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text("Abhay Ledger Report", 14, 25);
    doc.setFontSize(10);
    doc.setTextColor(200, 200, 200);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 150, 25, { align: 'right' });
    doc.text(`Filter: ${range} | Branch: ${branch}`, 14, 35);

    const totalAmount = filtered.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
    doc.setTextColor(220, 38, 38);
    doc.setFontSize(12);
    doc.text(`Total Paid: Rs. ${totalAmount.toLocaleString()}`, 14, 50);

    const tableColumn = ["S.No", "Date", "Branch", "Category", "Description", "Amount (Rs)"];
    const tableRows = filtered.map((t, index) => [ index + 1, t.date, t.branch, t.category, t.description, t.amount.toLocaleString() ]);

    autoTable(doc, {
      head: [tableColumn], body: tableRows, startY: 55, theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [15, 23, 42] }, alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    doc.save(`Abhay_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`);
    setShowExportModal(false);
    showToast("📄 PDF Downloaded!", "success");
  };

  // Close Dropdowns
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (catRef.current && !catRef.current.contains(event.target)) setIsCatOpen(false);
      if (branchRef.current && !branchRef.current.contains(event.target)) setIsBranchOpen(false);
      if (filterBranchRef.current && !filterBranchRef.current.contains(event.target)) setIsFilterBranchOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const displayList = transactions.filter(t => {
    const searchMatch = t.description.toLowerCase().includes(searchTerm.toLowerCase()) || 
                        t.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        t.amount.toString().includes(searchTerm);
    const branchMatch = filterBranch === 'All' ? true : t.branch === filterBranch;
    const dateMatch = filterDate ? t.date === filterDate : true;
    return searchMatch && branchMatch && dateMatch;
  });

  const s = {
    pageContainer: { paddingBottom: '80px', animation: 'fadeIn 0.5s ease-in-out', background: '#f8fafc', minHeight: '100vh', padding: '20px' },
    statCard: (color) => ({ background: 'white', borderRadius: '16px', padding: '20px', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)', borderLeft: `5px solid ${color}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '100%' }),
    formCard: { background: 'white', borderRadius: '20px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05)', overflow: 'hidden' },
    inputLabel: { fontSize: '0.8rem', fontWeight: '700', color: '#64748b', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' },
    modernInput: { background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '12px 15px', width: '100%', fontSize: '0.95rem', fontWeight: '600', color: '#334155', outline: 'none', transition: 'all 0.2s' },
    dropdownBtn: { background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '12px 15px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: '0.95rem', fontWeight: '600', color: '#334155' },
    dropdownMenu: { position: 'absolute', top: '115%', left: 0, width: '100%', background: 'white', border: '1px solid #f1f5f9', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)', zIndex: 50, maxHeight: '300px', overflowY: 'auto', padding: '8px' },
    dropdownItem: { padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '10px', color: '#475569', fontSize: '0.9rem', transition: 'all 0.2s', marginBottom: '2px' },
    manageLink: { padding: '12px', borderRadius: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#2563eb', backgroundColor: '#eff6ff', fontSize: '0.85rem', fontWeight: '700', marginTop: '8px', border: '1px dashed #bfdbfe' },
    trxCard: { background: 'white', borderRadius: '16px', padding: '16px', marginBottom: '12px', boxShadow: '0 2px 4px rgba(0,0,0,0.02)', border: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', transition: 'transform 0.2s', cursor: 'pointer' },
    iconBox: { width: '45px', height: '45px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', background: '#eff6ff', color: '#3b82f6', marginRight: '15px' },
    amountBox: { fontSize: '1rem', fontWeight: '700', color: '#ef4444' }
  };

  const getCategoryIcon = (cat) => {
      if(!cat) return <FiList />;
      const c = cat.toLowerCase();
      if(c.includes('fuel') || c.includes('diesel') || c.includes('petrol')) return <FiDroplet />;
      if(c.includes('transport') || c.includes('driver')) return <FiTruck />;
      if(c.includes('salary')) return <FiUserCheck />;
      return <FiList />;
  };

  if (loading) return <Loader text="Loading Ledger..." />;

  return (
    <div style={s.pageContainer}>
      <ToastNotification show={toast.show} message={toast.msg} type={toast.type} onClose={() => setToast({...toast, show: false})} />
      <ConfirmationModal show={showDeleteModal} onClose={() => setShowDeleteModal(false)} onConfirm={confirmDelete} title="Delete Record?" message="This action cannot be undone." type="danger" confirmText="Delete Forever" />

      {/* EXPORT MODAL */}
      <Modal show={showExportModal} onHide={() => setShowExportModal(false)} centered size="md">
        <Modal.Header closeButton className="border-0"><Modal.Title className="fw-bold">📄 Export Report</Modal.Title></Modal.Header>
        <Modal.Body className="px-4 pb-4">
            <h6 className="fw-bold mb-3 text-secondary">Filter Options</h6>
            <Form.Group className="mb-3">
                <label style={s.inputLabel}>Branch</label>
                <Form.Select value={exportConfig.branch} onChange={(e) => setExportConfig({...exportConfig, branch: e.target.value})} style={s.modernInput}>
                    <option value="All">All Branches</option>
                    {branchOptions.map(b => <option key={b} value={b}>{b}</option>)}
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
            
            <label style={s.inputLabel}>Custom Range (Optional)</label>
            <Row className="g-2">
                <Col><Form.Control type="date" style={s.modernInput} onChange={(e) => setExportConfig({ ...exportConfig, range: 'custom', customStart: e.target.value })} /></Col>
                <Col><Form.Control type="date" style={s.modernInput} onChange={(e) => setExportConfig({ ...exportConfig, range: 'custom', customEnd: e.target.value })} /></Col>
            </Row>
        </Modal.Body>
        <Modal.Footer className="border-0 px-4 pb-4 pt-0">
            <Button variant="primary" className="w-100 py-2 rounded-3 fw-bold shadow-sm" onClick={exportPDF}>Download PDF</Button>
        </Modal.Footer>
      </Modal>

      {/* HEADER STATS */}
      <div className="mb-4">
        <div className="d-flex justify-content-between align-items-center mb-4">
            <div>
                <h3 className="fw-bold text-dark mb-0 d-flex align-items-center"><FiUserCheck className="me-2 text-primary"/> Abhay Ledger</h3>
                <p className="text-muted small mb-0">Track online payments & transport expenses</p>
            </div>
            <div className="d-none d-md-block">
                <Button variant="dark" onClick={() => setShowExportModal(true)} className="rounded-pill px-4 fw-bold shadow-sm"><FiDownload className="me-2"/> Export Report</Button>
            </div>
        </div>

        <Row className="g-3 mb-4">
            <Col md={4}>
                <div style={s.statCard('#3b82f6')}>
                    <div>
                        <div className="text-muted small fw-bold text-uppercase">Total Paid (All Time)</div>
                        <div className="fs-4 fw-bold text-dark mt-1">₹{stats.total.toLocaleString()}</div>
                    </div>
                    <div className="bg-primary bg-opacity-10 p-3 rounded-circle text-primary"><FiDollarSign size={24}/></div>
                </div>
            </Col>
            <Col md={4}>
                <div style={s.statCard('#10b981')}>
                    <div>
                        <div className="text-muted small fw-bold text-uppercase">This Month</div>
                        <div className="fs-4 fw-bold text-dark mt-1">₹{stats.month.toLocaleString()}</div>
                    </div>
                    <div className="bg-success bg-opacity-10 p-3 rounded-circle text-success"><FiActivity size={24}/></div>
                </div>
            </Col>
            <Col md={4}>
                <div style={s.statCard('#f59e0b')}>
                    <div>
                        <div className="text-muted small fw-bold text-uppercase">Today's Spending</div>
                        <div className="fs-4 fw-bold text-dark mt-1">₹{stats.today.toLocaleString()}</div>
                    </div>
                    <div className="bg-warning bg-opacity-10 p-3 rounded-circle text-warning"><FiClock size={24}/></div>
                </div>
            </Col>
        </Row>
      </div>

      <Row className="g-4">
        {/* LEFT: ADD FORM */}
        <Col lg={4}>
            <Card style={s.formCard}>
                <div className="p-4 bg-white">
                    <h6 className="fw-bold text-dark mb-4 d-flex align-items-center"><FiPlus className="me-2 text-primary"/> New Transaction</h6>
                    <Form onSubmit={handleSubmit}>
                        
                        {/* Custom Branch Dropdown */}
                        <Form.Group className="mb-3" ref={branchRef}>
                            <label style={s.inputLabel}>Branch</label>
                            <div style={{position:'relative'}}>
                                <div style={s.dropdownBtn} onClick={() => setIsBranchOpen(!isBranchOpen)}>
                                    <span className="d-flex align-items-center gap-2"><FiMapPin className="text-primary"/> {formData.branch}</span>
                                    <FiChevronDown className="text-muted"/>
                                </div>
                                {isBranchOpen && (
                                    <div style={s.dropdownMenu}>
                                        {branchOptions.length > 0 ? branchOptions.map(b => (
                                            <div key={b} style={s.dropdownItem} onClick={() => { setFormData({...formData, branch: b}); setIsBranchOpen(false); }}
                                                 onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f1f5f9'}
                                                 onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'white'}>
                                                {b} {formData.branch === b && <FiCheck className="ms-auto text-primary"/>}
                                            </div>
                                        )) : <div className="p-2 text-muted small text-center">No branches found</div>}
                                        {/* 🔥 NAVIGATE TO INVENTORY SETTINGS */}
                                        <div style={s.manageLink} onClick={() => handleRedirectToSettings('settings_inventory')}>
                                            <FiSettings /> Manage Branches
                                        </div>
                                    </div>
                                )}
                            </div>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <label style={s.inputLabel}>Date</label>
                            <div style={{position: 'relative'}}>
                                <input type="date" name="date" value={formData.date} onChange={handleInputChange} style={s.modernInput} />
                                <FiCalendar className="position-absolute text-muted" style={{right: '15px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none'}}/>
                            </div>
                        </Form.Group>

                        {/* Custom Category Dropdown */}
                        <Form.Group className="mb-3" ref={catRef}>
                            <label style={s.inputLabel}>Category</label>
                            <div style={{position:'relative'}}>
                                <div style={s.dropdownBtn} onClick={() => setIsCatOpen(!isCatOpen)}>
                                    <span className="d-flex align-items-center gap-2">
                                        {formData.category ? <FiCheck className="text-success"/> : <FiList className="text-muted"/>} 
                                        {formData.category || "Select Category"}
                                    </span>
                                    <FiChevronDown className="text-muted"/>
                                </div>
                                {isCatOpen && (
                                    <div style={s.dropdownMenu}>
                                        {abhayCats.length > 0 ? abhayCats.map(c => (
                                            <div key={c} style={s.dropdownItem} onClick={() => { setFormData({...formData, category: c}); setIsCatOpen(false); }}
                                                 onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f1f5f9'}
                                                 onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'white'}>
                                                {getCategoryIcon(c)} {c}
                                            </div>
                                        )) : <div className="p-2 text-muted small text-center">No categories found</div>}
                                        {/* 🔥 NAVIGATE TO FINANCE SETTINGS */}
                                        <div style={s.manageLink} onClick={() => handleRedirectToSettings('settings_finance')}>
                                            <FiPlus /> Add Category
                                        </div>
                                    </div>
                                )}
                            </div>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <label style={s.inputLabel}>Amount (₹)</label>
                            <input type="number" name="amount" placeholder="0.00" value={formData.amount} onChange={handleInputChange} style={{...s.modernInput, fontSize: '1.1rem', fontWeight: '700'}} />
                        </Form.Group>

                        <Form.Group className="mb-4">
                            <label style={s.inputLabel}>Description</label>
                            <textarea rows={2} name="description" placeholder="e.g. DL-10-CB-1234 Diesel" value={formData.description} onChange={handleInputChange} style={s.modernInput} />
                        </Form.Group>

                        <Button type="submit" variant="primary" className="w-100 py-3 fw-bold rounded-4 shadow-sm d-flex align-items-center justify-content-center gap-2" disabled={submitLoading}>
                            {submitLoading ? <Spinner size="sm"/> : <><FiSave/> Save Transaction</>}
                        </Button>
                    </Form>
                </div>
            </Card>
        </Col>

        {/* RIGHT: INTERACTIVE LIST */}
        <Col lg={8}>
            <div className="d-flex justify-content-between align-items-center mb-3">
                <h6 className="fw-bold text-dark m-0">Recent Transactions</h6>
                <div className="d-flex gap-2 align-items-center">
                    
                    {/* 🔥 CUSTOM FILTER DROPDOWN */}
                    <div style={{position: 'relative'}} ref={filterBranchRef}>
                        <div 
                            style={{...s.dropdownBtn, width: '160px', padding: '8px 12px', fontSize: '0.85rem', background: 'white'}} 
                            onClick={() => setIsFilterBranchOpen(!isFilterBranchOpen)}
                        >
                            <span className="d-flex align-items-center gap-2"><FiCheck size={14}/> {filterBranch === 'All' ? 'All Branches' : filterBranch}</span>
                            <FiChevronDown size={14} className="text-muted"/>
                        </div>
                        {isFilterBranchOpen && (
                            <div style={{...s.dropdownMenu, width: '180px'}}>
                                <div style={s.dropdownItem} onClick={() => { setFilterBranch('All'); setIsFilterBranchOpen(false); }}>All Branches</div>
                                {branchOptions.map(b => (
                                    <div key={b} style={s.dropdownItem} onClick={() => { setFilterBranch(b); setIsFilterBranchOpen(false); }}>{b}</div>
                                ))}
                            </div>
                        )}
                    </div>

                    <input type="date" style={{...s.modernInput, width: 'auto', padding: '6px', fontSize: '0.85rem'}} value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
                    { (filterDate || filterBranch !== 'All') && <Button variant="light" size="sm" onClick={() => {setFilterDate(''); setFilterBranch('All')}}><FiX/></Button> }
                </div>
            </div>

            <div style={{position:'relative', marginBottom: '15px'}}>
                <FiSearch style={{position:'absolute', left:'15px', top:'50%', transform:'translateY(-50%)', color:'#94a3b8'}} />
                <input placeholder="Search records..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} style={{...s.modernInput, paddingLeft:'45px', background:'white'}} />
            </div>

            <div style={{maxHeight: '600px', overflowY: 'auto', paddingBottom: '20px'}}>
                {loading ? (
                    <div className="text-center py-5"><Spinner animation="border" variant="primary" /></div>
                ) : displayList.length === 0 ? (
                    <div className="text-center py-5 text-muted bg-white rounded-4 border">
                        <FiFileText size={40} className="mb-3 opacity-50"/>
                        <p className="mb-0">No transactions found.</p>
                    </div>
                ) : (
                    displayList.map((item, index) => (
                        <div key={item.id} style={s.trxCard} className="hover-scale-sm">
                            <div className="d-flex align-items-center flex-grow-1">
                                <div style={s.iconBox}>
                                    {getCategoryIcon(item.category)}
                                </div>
                                <div>
                                    <div className="d-flex align-items-center gap-2 mb-1">
                                        <span className="fw-bold text-dark">{item.description}</span>
                                        <Badge bg="light" text="dark" className="border fw-normal text-secondary" style={{fontSize:'0.7rem'}}>S.No {displayList.length - index}</Badge>
                                    </div>
                                    <div className="d-flex align-items-center gap-3 text-muted small">
                                        <span className="d-flex align-items-center gap-1"><FiCalendar size={12}/> {item.date}</span>
                                        <span className="d-flex align-items-center gap-1"><FiMapPin size={12}/> {item.branch}</span>
                                        <span className="d-flex align-items-center gap-1"><FiList size={12}/> {item.category}</span>
                                    </div>
                                </div>
                            </div>
                            
                            <div className="text-end ps-3">
                                <div style={s.amountBox}>- ₹{Number(item.amount).toLocaleString()}</div>
                                <OverlayTrigger placement="top" overlay={<Tooltip id={`del-${item.id}`}>Delete</Tooltip>}>
                                    <Button variant="link" className="text-muted p-0 mt-1 opacity-50 hover-opacity-100" onClick={() => handleDeleteClick(item.id)}>
                                        <FiTrash2 size={16} />
                                    </Button>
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

export default AbhayLedger;
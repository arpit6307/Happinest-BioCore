import React, { useState, useEffect } from 'react';
import { Row, Col, Card, Badge } from 'react-bootstrap';
import { 
  FiHome, FiShoppingBag, FiTruck, FiAlertCircle,
  FiBox, FiActivity, FiPieChart, FiTrendingUp, FiClock, FiLayers, FiChevronRight, FiTarget, FiSlash
} from "react-icons/fi";
import { collection, query, getDocs, orderBy, limit, onSnapshot } from 'firebase/firestore'; 
import { db } from '../firebase';
import Loader from './Loader';

const Dashboard = ({ selectedBranch, setActiveTab }) => {
  const [loading, setLoading] = useState(true);
  const [lastNotification, setLastNotification] = useState(null);
  
  // --- REAL TIME STATS STATE ---
  const [stats, setStats] = useState({
    godownEggs: 0, godownTrays: 0,
    totalProduced: 0, todayMortality: 0, totalSold: 0,       
    totalDamaged: 0, lastSale: 'No Sales',
    totalMaterialEntries: 0, materialAssets: 0, materialConsumables: 0
  });

  const [recentActivity, setRecentActivity] = useState([]);

  // --- Real-time Notification Listener ---
  useEffect(() => {
    const q = query(collection(db, "notifications"), orderBy("timestamp", "desc"), limit(1));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setLastNotification({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() });
      }
    });
    return () => unsubscribe();
  }, []);

  // --- FETCH DATA ---
  useEffect(() => {
    const calculateDashboard = async () => {
      setLoading(true);
      try {
        const today = new Date().toISOString().split('T')[0];

        const prodSnap = await getDocs(collection(db, "egg_inventory"));
        let totalProducedCalc = 0;
        let todayMort = 0;
        let allLogs = [];

        prodSnap.docs.forEach((doc) => {
            const data = doc.data();
            const itemBranch = data.branch || 'Delhi'; 
            if (selectedBranch === 'All' || itemBranch === selectedBranch) {
                totalProducedCalc += Number(data.totalEggs || 0);
                if(data.date === today) todayMort += (Number(data.mortality || 0) + Number(data.culls || 0));
                allLogs.push({ id: doc.id, ...data });
            }
        });
        
        const recentLogs = allLogs
          .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
          .slice(0, 5);

        const saleSnap = await getDocs(collection(db, "sale_book"));
        let totalSoldCalc = 0;
        let lastParty = 'No Sales Yet';
        let saleFound = false;

        saleSnap.docs.forEach((doc) => {
            const data = doc.data();
            if (selectedBranch === 'All' || (data.branch || 'Delhi') === selectedBranch) {
                totalSoldCalc += Number(data.grandTotalOrder || 0);
                if (!saleFound && data.deliveries?.length > 0) {
                    lastParty = data.deliveries[0].destinationLocation;
                    saleFound = true;
                }
            }
        });

        const dmgSnap = await getDocs(collection(db, "egg_damage"));
        let totalDamagedCalc = 0;
        dmgSnap.docs.forEach(doc => {
            if (selectedBranch === 'All' || (doc.data().branch || 'Delhi') === selectedBranch) {
                totalDamagedCalc += Number(doc.data().totalEggs || 0);
            }
        });

        const matSnap = await getDocs(collection(db, "material_inventory"));
        let matAssets = 0, matConsumables = 0, totalMatEntries = 0;
        matSnap.docs.forEach(doc => {
            const d = doc.data();
            if (selectedBranch === 'All' || (d.branch || 'Delhi') === selectedBranch) {
                totalMatEntries++;
                if(d.category === 'Asset') matAssets++;
                else matConsumables++;
            }
        });

        const currentStock = totalProducedCalc - (totalSoldCalc + totalDamagedCalc);

        setStats({
            godownEggs: currentStock > 0 ? currentStock : 0,
            godownTrays: (currentStock / 30).toFixed(1),
            totalProduced: totalProducedCalc, 
            todayMortality: todayMort,
            totalMaterialEntries: totalMatEntries, 
            materialAssets: matAssets, 
            materialConsumables: matConsumables,
            totalSold: totalSoldCalc, 
            totalDamaged: totalDamagedCalc, 
            lastSale: lastParty
        });
        setRecentActivity(recentLogs);
        setLoading(false);
      } catch (err) { 
        console.error("Dashboard calculation error:", err); 
        setLoading(false); 
      }
    };
    calculateDashboard();
  }, [selectedBranch]);

  if (loading) return <Loader text={`Analyzing ${selectedBranch}...`} />;

  // --- UNIQUE EGG DISTRIBUTION LOGIC ---
  const totalEggsEver = stats.godownEggs + stats.totalSold + stats.totalDamaged;
  const getPercentage = (val) => totalEggsEver > 0 ? ((val / totalEggsEver) * 100).toFixed(1) : 0;
  
  const pStock = getPercentage(stats.godownEggs);
  const pSold = getPercentage(stats.totalSold);
  const pDamaged = getPercentage(stats.totalDamaged);

  // Modern Multi-layered Ring Gradient
  const uniqueRingGradient = `conic-gradient(
    #f59e0b 0% ${pStock}%, 
    #10b981 ${pStock}% ${parseFloat(pStock) + parseFloat(pSold)}%, 
    #ef4444 ${parseFloat(pStock) + parseFloat(pSold)}% 100%
  )`;

  const s = {
    page: { maxWidth: '100%', margin: '0 auto', paddingBottom: '50px' },
    heroCard: {
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: '24px', padding: '30px', color: 'white',
        boxShadow: '0 15px 40px -10px rgba(15, 23, 42, 0.4)',
        position: 'relative', overflow: 'hidden', border: 'none', marginBottom: '30px', cursor: 'pointer'
    },
    featureCard: (color) => ({
        borderRadius: '20px', padding: '25px', color: 'white', position: 'relative', overflow: 'hidden', border: 'none', cursor: 'pointer',
        background: color === 'green' ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' :
                    color === 'blue' ? 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)' :
                    color === 'orange' ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' :
                    'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
        boxShadow: '0 10px 25px -5px rgba(0,0,0,0.15)', height: '100%', transition: 'all 0.3s ease'
    }),
    notificationCard: {
        backgroundColor: '#fff', borderRadius: '24px', padding: '30px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.03)', border: '1px solid #e2e8f0', 
        height: '100%', display: 'flex', flexDirection: 'column'
    },
    // Unique Chart Styles
    chartContainer: {
        position: 'relative', width: '180px', height: '180px', margin: '0 auto',
        display: 'flex', alignItems: 'center', justifyContent: 'center'
    },
    mainRing: {
        width: '100%', height: '100%', borderRadius: '50%',
        background: uniqueRingGradient,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 10px 30px rgba(0,0,0,0.1)',
        transition: 'all 0.5s ease'
    },
    innerHole: {
        width: '120px', height: '120px', borderRadius: '50%', backgroundColor: 'white',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        boxShadow: 'inset 0 0 15px rgba(0,0,0,0.05)', border: '8px solid rgba(255,255,255,0.8)'
    },
    legendItem: (color) => ({
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 15px', borderRadius: '12px', backgroundColor: '#f8fafc',
        marginBottom: '8px', borderLeft: `4px solid ${color}`, transition: 'all 0.2s ease'
    }),
    label: { fontSize: '0.85rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '1px', opacity: 0.9 },
    bgIcon: { position: 'absolute', right: '-10px', bottom: '-10px', fontSize: '6rem', opacity: 0.1, transform: 'rotate(-10deg)' }
  };

  return (
    <div className="fade-in" style={s.page}>
      
      {/* 1. HERO CARD (Inventory) */}
      <Card style={s.heroCard} onClick={() => setActiveTab('eggs')}>
          <div className="d-flex flex-column flex-md-row justify-content-between align-items-center position-relative" style={{zIndex:1}}>
              <div>
                  <p style={s.label} className="text-warning mb-2"><FiHome className="me-2"/> Godown Stock ({selectedBranch})</p>
                  <h1 style={{fontSize:'3rem', fontWeight:'800'}}>{stats.godownEggs.toLocaleString()} <small className="fs-6 opacity-50">Eggs</small></h1>
                  <div className="mt-2 text-warning fw-bold fs-5">{stats.godownTrays} <span className="text-white-50 fs-6 fw-normal">Trays (Approx)</span></div>
              </div>
              <div className="text-end">
                  <Badge bg="warning" text="dark" className="px-3 py-2" style={{cursor:'pointer'}}>Full Inventory <FiChevronRight/></Badge>
              </div>
          </div>
          <FiBox style={{...s.bgIcon, fontSize:'10rem', opacity:0.05}} />
      </Card>

      {/* 2. KPI CARDS */}
      <Row className="g-4 mb-4">
          <Col xs={12} sm={6} lg={4} onClick={() => setActiveTab('salebook')}>
              <Card style={s.featureCard('orange')}>
                  <p style={s.label}>Lifetime Sales</p>
                  <h3 className="fw-bold">{stats.totalSold.toLocaleString()}</h3>
                  <small className="opacity-75">Last Party: {stats.lastSale}</small>
                  <FiTruck style={s.bgIcon}/>
              </Card>
          </Col>
          <Col xs={12} sm={6} lg={4} onClick={() => setActiveTab('material')}>
              <Card style={s.featureCard('blue')}>
                  <p style={s.label}>Material Inventory</p>
                  <h3 className="fw-bold">{stats.totalMaterialEntries} Items</h3>
                  <small className="opacity-75">{stats.materialAssets} Assets in Stock</small>
                  <FiShoppingBag style={s.bgIcon}/>
              </Card>
          </Col>
          <Col xs={12} sm={6} lg={4} onClick={() => setActiveTab('eggs')}>
              <Card style={s.featureCard('green')}>
                  <p style={s.label}>Total Produced</p>
                  <h3 className="fw-bold">{stats.totalProduced.toLocaleString()}</h3>
                  <small className="opacity-75">Today's Mortality: {stats.todayMortality}</small>
                  <FiActivity style={s.bgIcon}/>
              </Card>
          </Col>
      </Row>

      {/* 3. LOWER ANALYTICS SECTION */}
      <Row className="g-4">
          {/* REAL TIME NOTIFICATION ALERT CARD */}
          <Col xs={12} lg={4}>
              <div style={s.notificationCard}>
                  <h5 className="fw-bold text-dark mb-4 d-flex align-items-center justify-content-between">
                    <span><FiAlertCircle className="me-2 text-danger"/> Last Alert</span>
                    <Badge bg="danger" pill style={{fontSize:'0.6rem'}}>LIVE FEED</Badge>
                  </h5>
                  <div className="flex-grow-1 d-flex flex-column justify-content-center">
                    {lastNotification ? (
                        <div className="p-3 rounded-4 border-start border-4 border-danger bg-light">
                            <div className="fw-bold text-dark mb-1">{lastNotification.title}</div>
                            <p className="small text-muted mb-2 line-clamp-2">{lastNotification.message}</p>
                            <div className="d-flex justify-content-between align-items-center">
                                <small className="text-danger fw-bold">{lastNotification.type || 'System'}</small>
                                <small className="text-muted"><FiClock className="me-1"/> {lastNotification.time || 'New'}</small>
                            </div>
                        </div>
                    ) : (
                        <div className="text-center text-muted py-4">No recent system alerts.</div>
                    )}
                  </div>
                  <div className="mt-4 pt-3 border-top text-center text-primary fw-bold small" style={{cursor:'pointer'}} onClick={() => setActiveTab('notifications')}>
                      Notification Center <FiChevronRight/>
                  </div>
              </div>
          </Col>

          {/* UNIQUE EGG DISTRIBUTION SECTION */}
          <Col xs={12} lg={4}>
              <div style={s.notificationCard}>
                  <h5 className="fw-bold text-dark mb-4"><FiPieChart className="me-2 text-primary"/> Distribution Analysis</h5>
                  
                  {/* Unique Segmented Ring */}
                  <div style={s.chartContainer}>
                      <div style={s.mainRing}>
                          <div style={s.innerHole}>
                              <span style={{fontSize:'0.7rem', fontWeight:'bold', color:'#94a3b8', textTransform:'uppercase'}}>Total Cycle</span>
                              <span style={{fontSize:'1.4rem', fontWeight:'900', color:'#0f172a'}}>{totalEggsEver.toLocaleString()}</span>
                          </div>
                      </div>
                  </div>

                  {/* Enhanced Legend */}
                  <div className="mt-4">
                      <div style={s.legendItem('#f59e0b')}>
                          <div className="d-flex align-items-center gap-2">
                              <FiBox className="text-warning"/>
                              <span className="small fw-bold">Godown Stock</span>
                          </div>
                          <span className="small fw-bold">{pStock}%</span>
                      </div>
                      <div style={s.legendItem('#10b981')}>
                          <div className="d-flex align-items-center gap-2">
                              <FiTarget className="text-success"/>
                              <span className="small fw-bold">Dispatched</span>
                          </div>
                          <span className="small fw-bold">{pSold}%</span>
                      </div>
                      <div style={s.legendItem('#ef4444')}>
                          <div className="d-flex align-items-center gap-2">
                              <FiSlash className="text-danger"/>
                              <span className="small fw-bold">Damaged</span>
                          </div>
                          <span className="small fw-bold">{pDamaged}%</span>
                      </div>
                  </div>
              </div>
          </Col>

          {/* RECENT PRODUCTION ACTIVITY */}
          <Col xs={12} lg={4}>
              <div style={s.notificationCard}>
                 <h5 className="fw-bold text-dark mb-4"><FiClock className="me-2 text-warning"/> Recent Production</h5>
                 <div className="d-flex flex-column gap-3">
                    {recentActivity.length > 0 ? recentActivity.map((log) => (
                        <div key={log.id} className="d-flex align-items-center justify-content-between p-2 border-bottom">
                            <div><div className="fw-bold small">{log.date}</div><small className="text-muted">{log.location}</small></div>
                            <div className="text-end text-success fw-bold">+{Number(log.totalEggs).toLocaleString()}</div>
                        </div>
                    )) : (
                        <div className="text-center py-4 text-muted small">No logs found.</div>
                    )}
                 </div>
                 <div className="mt-auto pt-3 text-center text-primary fw-bold small" style={{cursor:'pointer'}} onClick={() => setActiveTab('eggs')}>
                      View All Logs <FiChevronRight/>
                 </div>
              </div>
          </Col>
      </Row>
    </div>
  );
};

export default Dashboard;
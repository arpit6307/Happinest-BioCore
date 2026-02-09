import React, { useState } from 'react';
import { Button, Card, Form, Spinner, Alert } from 'react-bootstrap';
import { collection, query, where, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';

const MigrationTool = () => {
  const [oldName, setOldName] = useState('Delhi'); // Default purana naam
  const [newName, setNewName] = useState('Sonipat'); // Default naya naam
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);

  const handleMigrate = async () => {
    if (!oldName || !newName) return alert("Dono naam likhna zaroori hai!");
    
    setLoading(true);
    setStatus(null);
    let totalUpdated = 0;

    try {
      // Yeh list hai jahan jahan 'branch' ka data hota hai
      const collections = [
        'egg_inventory', 
        'sale_book', 
        'egg_damage', 
        'material_inventory', 
        'expenses', 
        'users'
      ];

      for (const colName of collections) {
        // Purane naam wala data dhoondo
        const q = query(collection(db, colName), where("branch", "==", oldName));
        const snapshot = await getDocs(q);

        if (!snapshot.empty) {
          const batch = writeBatch(db);
          snapshot.docs.forEach((doc) => {
            batch.update(doc.ref, { branch: newName });
          });
          await batch.commit();
          totalUpdated += snapshot.size;
          console.log(`Updated ${snapshot.size} in ${colName}`);
        }
      }

      setStatus(`Success! Total ${totalUpdated} records moved from ${oldName} to ${newName}.`);
    } catch (error) {
      console.error(error);
      setStatus("Error: " + error.message);
    }
    setLoading(false);
  };

  return (
    <div className="d-flex justify-content-center align-items-center vh-100 bg-light">
      <Card className="p-4 shadow-sm" style={{ maxWidth: '400px', width: '100%' }}>
        <h4 className="fw-bold text-center mb-4 text-primary">Data Recovery Tool</h4>
        
        <Form.Group className="mb-3">
          <Form.Label>Purana Branch Name (Jahan data hai)</Form.Label>
          <Form.Control value={oldName} onChange={(e) => setOldName(e.target.value)} />
        </Form.Group>

        <Form.Group className="mb-4">
          <Form.Label>Naya Branch Name (Jahan data chahiye)</Form.Label>
          <Form.Control value={newName} onChange={(e) => setNewName(e.target.value)} />
        </Form.Group>

        <Button variant="danger" className="w-100 fw-bold" onClick={handleMigrate} disabled={loading}>
          {loading ? <Spinner size="sm" /> : "Fix My Data Now"}
        </Button>

        {status && <Alert variant={status.includes("Error") ? "danger" : "success"} className="mt-3 small">{status}</Alert>}
      </Card>
    </div>
  );
};

export default MigrationTool;
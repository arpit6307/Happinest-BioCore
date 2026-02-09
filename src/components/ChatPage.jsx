import React, { useState, useEffect, useRef } from 'react';
import { Form, Button, Badge, Spinner, Modal, Offcanvas, Image, InputGroup, Dropdown, Nav } from 'react-bootstrap';
import { 
  FiSend, FiMessageSquare, FiImage, FiCheck, 
  FiCheckCircle, FiX, FiFileText, FiDownload, FiTrash2, 
  FiChevronLeft, FiSearch, FiMoreVertical, FiMail, FiMapPin, 
  FiVideo, FiUsers, FiPlus, FiUserPlus, FiLogOut, FiActivity, FiInfo, FiShield, FiEdit2, FiAlertTriangle, FiLayers, FiTerminal
} from "react-icons/fi";
import { 
  collection, query, where, onSnapshot, addDoc, serverTimestamp, 
  doc, setDoc, orderBy, writeBatch, getDocs, updateDoc, arrayUnion, arrayRemove, deleteDoc 
} from 'firebase/firestore';
import { db } from '../firebase';
import { format } from 'date-fns';

const ChatPage = ({ currentUser, userRole, userData }) => {
  if (!currentUser) return (
    <div className="d-flex justify-content-center align-items-center vh-100 bg-light flex-column">
      <Spinner animation="border" variant="primary" />
      <p className="mt-3 text-muted fw-bold">Connecting to Secure Chat...</p>
    </div>
  );

  // --- STATES ---
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [messageText, setMessageText] = useState("");
  const [messages, setMessages] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [unreadCounts, setUnreadCounts] = useState({}); 
  const [searchTerm, setSearchTerm] = useState("");
  const [showProfileInfo, setShowProfileInfo] = useState(false);
  
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Message Actions State
  const [editingMessage, setEditingMessage] = useState(null);
  const [editText, setEditText] = useState("");

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [fileType, setFileType] = useState(null);
  const [sendingFile, setSendingFile] = useState(false);

  const [activeTab, setActiveTab] = useState('direct'); 
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [showEditGroupModal, setShowEditGroupModal] = useState(false); 
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupImage, setNewGroupImage] = useState(null);
  const [groupMembers, setGroupMembers] = useState([]); 
  const [isProcessingGroup, setIsProcessingGroup] = useState(false); 

  const scrollRef = useRef(); 
  const fileInputRef = useRef();
  
  const CLOUD_NAME = "dm2yxz4g8"; 
  const UPLOAD_PRESET = "happinest_preset"; 

  // --- 1. FETCH USERS ---
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, "users"), (snapshot) => {
      let usersList = [];
      snapshot.forEach((docSnap) => {
        if (docSnap.id !== currentUser.uid) {
          usersList.push({ id: docSnap.id, ...docSnap.data() });
          setupUnreadListener(docSnap.id);
        }
      });
      setUsers(usersList);
      setLoadingUsers(false);
    });
    return () => unsubscribe();
  }, [currentUser.uid]);

  const setupUnreadListener = (otherUserId) => {
    const combinedId = currentUser.uid > otherUserId ? `${currentUser.uid}_${otherUserId}` : `${otherUserId}_${currentUser.uid}`;
    const q = query(collection(db, "chats", combinedId, "messages"), where("senderId", "==", otherUserId), where("read", "==", false));
    onSnapshot(q, (snap) => setUnreadCounts(prev => ({ ...prev, [otherUserId]: snap.size })));
  };

  // --- 2. FETCH GROUPS ---
  useEffect(() => {
    const q = query(collection(db, "chats"), where("type", "==", "group"), where("participants", "array-contains", currentUser.uid));
    const unsub = onSnapshot(q, (snapshot) => {
      setGroups(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => unsub();
  }, [currentUser.uid]);

  useEffect(() => {
    if (activeTab === 'groups' && selectedGroup) {
      const updatedGroup = groups.find(g => g.id === selectedGroup.id);
      if (updatedGroup) setSelectedGroup(updatedGroup);
    }
  }, [groups]);

  // --- 3. SETUP CHAT ID ---
  useEffect(() => {
    if (activeTab === 'direct' && selectedUser) {
      const id = currentUser.uid > selectedUser.id ? `${currentUser.uid}_${selectedUser.id}` : `${selectedUser.id}_${currentUser.uid}`;
      setChatId(id);
      setSelectedGroup(null);
    } else if (activeTab === 'groups' && selectedGroup) {
      setChatId(selectedGroup.id);
      setSelectedUser(null);
    } else {
      setChatId(null);
    }
  }, [selectedUser, selectedGroup, activeTab, currentUser.uid]);

  // --- 4. LIVE MESSAGES ---
  useEffect(() => {
    if (!chatId) return;
    const msgsRef = collection(db, "chats", chatId, "messages");
    const q = query(msgsRef, orderBy("timestamp", "asc"));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let msgs = [];
      let unreadBatch = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        msgs.push({ id: docSnap.id, ...data });
        if (data.senderId !== currentUser.uid && !data.read) unreadBatch.push(docSnap.id);
      });
      setMessages(msgs);

      if (unreadBatch.length > 0) {
        const batch = writeBatch(db);
        unreadBatch.forEach(mId => batch.update(doc(db, "chats", chatId, "messages", mId), { read: true }));
        batch.commit();
      }
      setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    });
    return () => unsubscribe();
  }, [chatId, currentUser.uid]);

  // --- HANDLERS ---
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSelectedFile(file);
      const isImg = file.type.startsWith('image/');
      setFileType(isImg ? 'image' : 'document');
      setPreviewUrl(isImg ? URL.createObjectURL(file) : null);
    }
  };

  const uploadImageToCloudinary = async (file) => {
    const data = new FormData();
    data.append("file", file);
    data.append("upload_preset", UPLOAD_PRESET);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/auto/upload`, { 
        method: "POST", body: data 
    });
    const cloudData = await res.json();
    if(cloudData.error) throw new Error(cloudData.error.message);
    return cloudData.secure_url;
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if ((!messageText.trim() && !selectedFile) || !chatId) return;
    
    // If editing, handle update logic
    if (editingMessage) {
        handleUpdateMessage();
        return;
    }

    const textToSend = messageText;
    const fileToSend = selectedFile;
    const typeToSend = fileType;
    setMessageText(""); setSelectedFile(null); setPreviewUrl(null);

    try {
      let finalFileUrl = null;
      if (fileToSend) {
        setSendingFile(true);
        finalFileUrl = await uploadImageToCloudinary(fileToSend);
        setSendingFile(false);
      }

      const messageContent = finalFileUrl ? (typeToSend === 'image' ? "📷 Image Sent" : "📄 Document Sent") : textToSend;

      await setDoc(doc(db, "chats", chatId), {
        lastMessage: { text: messageContent, senderId: currentUser.uid, timestamp: serverTimestamp(), read: false },
        lastMessageTimestamp: serverTimestamp(),
        ...(activeTab === 'direct' && { participants: [currentUser.uid, selectedUser.id] })
      }, { merge: true });

      await addDoc(collection(db, "chats", chatId, "messages"), {
        text: textToSend,
        senderId: currentUser.uid,
        senderName: userData?.name || 'User',
        timestamp: serverTimestamp(),
        read: false,
        type: 'text',
        ...(finalFileUrl && { fileUrl: finalFileUrl, fileCategory: typeToSend, fileName: fileToSend.name })
      });
    } catch (err) { console.error(err); setSendingFile(false); }
  };

  // ✅ MESSAGE EDIT HANDLER
  const handleUpdateMessage = async () => {
    if (!editingMessage || !messageText.trim()) return;
    try {
      await updateDoc(doc(db, "chats", chatId, "messages", editingMessage.id), {
        text: messageText,
        edited: true
      });
      setEditingMessage(null);
      setMessageText("");
    } catch (e) { console.error(e); }
  };

  // ✅ MESSAGE DELETE HANDLER
  const handleDeleteMessage = async (msgId) => {
    if (!window.confirm("Delete this message?")) return;
    try {
      await deleteDoc(doc(db, "chats", chatId, "messages", msgId));
    } catch (e) { console.error(e); }
  };

  const handleClearChat = async () => {
    if (!chatId) return;
    if (!window.confirm("Are you sure you want to clear all messages?")) return;
    setIsDeleting(true);
    try {
      const msgsRef = collection(db, "chats", chatId, "messages");
      const snapshot = await getDocs(msgsRef);
      const batch = writeBatch(db);
      snapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
      await batch.commit();
      await addDoc(collection(db, "chats", chatId, "messages"), { 
          text: `Chat cleared by ${userData.name}`, 
          senderId: 'system', type: 'system', timestamp: serverTimestamp() 
      });
      setShowDeleteModal(false);
      setShowProfileInfo(false); 
    } catch (err) { console.error(err); }
    setIsDeleting(false);
  };

  const createGroup = async () => {
    if (!newGroupName || groupMembers.length === 0) return;
    setIsProcessingGroup(true); 
    try {
      let imageUrl = "https://cdn-icons-png.flaticon.com/512/166/166258.png";
      if (newGroupImage) imageUrl = await uploadImageToCloudinary(newGroupImage);

      const newChatRef = await addDoc(collection(db, "chats"), {
        type: 'group', groupName: newGroupName, groupImage: imageUrl,
        admins: [currentUser.uid], participants: [...groupMembers, currentUser.uid],
        createdBy: currentUser.uid, createdAt: serverTimestamp(), lastMessageTimestamp: serverTimestamp(),
        lastMessage: { text: "Group created", senderId: "system", timestamp: new Date() }
      });

      await addDoc(collection(db, "chats", newChatRef.id, "messages"), {
        text: `${userData.name} created the group "${newGroupName}"`,
        senderId: 'system', type: 'system', timestamp: serverTimestamp()
      });
      setShowCreateGroupModal(false); setNewGroupName(""); setGroupMembers([]);
    } catch (err) { console.error(err); } finally { setIsProcessingGroup(false); }
  };

  const handleUpdateGroup = async () => {
    if (!chatId || !newGroupName) return;
    setIsProcessingGroup(true);
    try {
        let updateData = { groupName: newGroupName };
        if (newGroupImage) updateData.groupImage = await uploadImageToCloudinary(newGroupImage);
        await updateDoc(doc(db, "chats", chatId), updateData);
        await addDoc(collection(db, "chats", chatId, "messages"), { 
            text: `${userData.name} updated the group info`, 
            senderId: 'system', type: 'system', timestamp: serverTimestamp() 
        });
        setShowEditGroupModal(false);
        setNewGroupImage(null);
    } catch (e) { console.error(e); } finally { setIsProcessingGroup(false); }
  };

  const handleDeleteGroupPermanent = async () => {
    if (!chatId || userRole !== 'Admin') return;
    if(!window.confirm("Delete group permanently for everyone?")) return;
    try {
        await deleteDoc(doc(db, "chats", chatId));
        setSelectedGroup(null);
        setChatId(null);
        setShowProfileInfo(false);
    } catch (e) { console.error(e); }
  };

  const handleGroupAction = async (action, targetUid, targetName) => {
    if (!chatId) return;
    const chatRef = doc(db, "chats", chatId);
    try {
        if (action === 'add') {
            await updateDoc(chatRef, { participants: arrayUnion(targetUid) });
            await addDoc(collection(db, "chats", chatId, "messages"), { text: `${userData.name} added ${targetName} to the group`, senderId: 'system', type: 'system', timestamp: serverTimestamp() });
            setShowAddMemberModal(false);
        } else if (action === 'remove') {
            if(!window.confirm(`Remove ${targetName}?`)) return;
            await updateDoc(chatRef, { participants: arrayRemove(targetUid), admins: arrayRemove(targetUid) });
            await addDoc(collection(db, "chats", chatId, "messages"), { text: `${userData.name} removed ${targetName} from the group`, senderId: 'system', type: 'system', timestamp: serverTimestamp() });
        } else if (action === 'promote') {
            await updateDoc(chatRef, { admins: arrayUnion(targetUid) });
            await addDoc(collection(db, "chats", chatId, "messages"), { text: `${targetName} is now a Group Admin`, senderId: 'system', type: 'system', timestamp: serverTimestamp() });
        }
    } catch (e) { console.error(e); }
  };

  const filteredItems = activeTab === 'direct' 
    ? users.filter(u => u.name?.toLowerCase().includes(searchTerm.toLowerCase()))
    : groups.filter(g => g.groupName?.toLowerCase().includes(searchTerm.toLowerCase()));

  const isAdmin = selectedGroup?.admins?.includes(currentUser.uid);

  const handleSimulateCall = (type) => {
     addDoc(collection(db, "chats", chatId, "messages"), {
        text: `${type === 'video' ? 'Video' : 'Voice'} call started by ${userData.name}`,
        senderId: 'system', type: 'system', timestamp: serverTimestamp()
     });
  };

  return (
    <div className="chat-container-unique">
      <div className="glass-chat-shell">
        
        {/* ================= LEFT SIDEBAR ================= */}
        <div className={`sidebar-unique ${chatId ? 'mobile-hide' : 'mobile-show'}`}>
          <div className="sidebar-header-unique">
            <div className="d-flex align-items-center justify-content-between mb-3">
                <h4 className="fw-800 m-0 gradient-text">Messages</h4>
                {activeTab === 'groups' && (
                    <Button variant="primary" size="sm" className="rounded-pill px-3 shadow-sm" onClick={() => setShowCreateGroupModal(true)}>
                        <FiPlus className="me-1"/> New
                    </Button>
                )}
            </div>
            
            <Nav className="tab-switcher-unique mb-3">
                <Nav.Link active={activeTab === 'direct'} onClick={() => {setActiveTab('direct'); setSelectedGroup(null);}}>Direct</Nav.Link>
                <Nav.Link active={activeTab === 'groups'} onClick={() => {setActiveTab('groups'); setSelectedUser(null);}}>Groups</Nav.Link>
            </Nav>

            <div className="search-bar-unique">
                <FiSearch className="search-icon"/>
                <input placeholder="Search conversations..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>
          </div>

          <div className="chat-list-unique custom-scrollbar">
            {loadingUsers ? <div className="text-center mt-5"><Spinner animation="border" variant="primary" size="sm"/></div> : 
             filteredItems.length === 0 ? <div className="text-center mt-5 text-muted small">No conversations</div> :
             filteredItems.map(item => {
                const isActive = (activeTab === 'direct' && selectedUser?.id === item.id) || (activeTab === 'groups' && selectedGroup?.id === item.id);
                return (
                  <div key={item.id} onClick={() => activeTab === 'direct' ? setSelectedUser(item) : setSelectedGroup(item)}
                    className={`chat-item-unique ${isActive ? 'active' : ''}`}>
                    <div className="avatar-wrapper">
                      <img src={activeTab === 'direct' ? (item.photoURL || 'https://cdn-icons-png.flaticon.com/512/149/149071.png') : item.groupImage} className="avatar-img shadow-sm" />
                      {activeTab === 'direct' && <div className="online-dot"></div>}
                    </div>
                    <div className="chat-info">
                      <div className="d-flex justify-content-between">
                          <span className="chat-name">{activeTab === 'direct' ? item.name : item.groupName}</span>
                          {unreadCounts[item.id] > 0 && <span className="unread-badge">{unreadCounts[item.id]}</span>}
                      </div>
                      <span className="chat-preview">{activeTab === 'direct' ? (item.role || 'Member') : `${item.participants?.length || 0} Members`}</span>
                    </div>
                  </div>
                );
             })
            }
          </div>
        </div>

        {/* ================= RIGHT CHAT AREA ================= */}
        <div className={`main-chat-unique ${!chatId ? 'mobile-hide' : 'mobile-show-flex'}`}>
          {chatId ? (
            <>
              <div className="chat-header-unique">
                <div className="d-flex align-items-center gap-2">
                  <Button variant="link" className="mobile-only text-dark p-0 me-2" onClick={() => {setSelectedUser(null); setSelectedGroup(null);}}>
                    <FiChevronLeft size={24} />
                  </Button>
                  <div className="d-flex align-items-center gap-3 cursor-pointer" onClick={() => setShowProfileInfo(true)}>
                    <img src={activeTab === 'direct' ? (selectedUser?.photoURL || 'https://cdn-icons-png.flaticon.com/512/149/149071.png') : selectedGroup?.groupImage} className="avatar-header shadow-sm"/>
                    <div>
                      <h6 className="fw-bold m-0 lh-1">{activeTab === 'direct' ? selectedUser?.name : selectedGroup?.groupName}</h6>
                      <small className="text-success fw-600" style={{fontSize:'0.7rem'}}>Active Now</small>
                    </div>
                  </div>
                </div>
                <div className="d-flex align-items-center gap-1">
                  <Button variant="link" className="header-action text-dark" onClick={() => handleSimulateCall('video')} title="Video Call"><FiVideo size={20} /></Button>
                  <Button variant="link" className="header-action text-dark" onClick={() => setShowProfileInfo(true)}><FiMoreVertical size={20} /></Button>
                </div>
              </div>

              <div className="messages-container-unique custom-scrollbar">
                {messages.map((m) => {
                  const isMe = m.senderId === currentUser.uid;
                  
                  if (m.type === 'system') return (
                    <div key={m.id} className="system-msg-unique">
                      <FiTerminal className="me-2"/>
                      <span>{m.text}</span>
                    </div>
                  );

                  return (
                    <div key={m.id} className={`msg-row-unique ${isMe ? 'me' : 'other'}`}>
                       {!isMe && activeTab === 'groups' && <small className="sender-name-label">{m.senderName}</small>}
                       
                       <Dropdown align={isMe ? "end" : "start"} className="msg-dropdown-container">
                         <Dropdown.Toggle as="div" className="msg-bubble-toggle">
                            <div className="msg-bubble-unique shadow-sm">
                                {m.fileUrl && (
                                    <div className="msg-file-card" onClick={() => window.open(m.fileUrl)}>
                                      <div className="file-icon-box">
                                        {m.fileCategory === 'image' ? <FiImage size={24}/> : <FiFileText size={24}/>}
                                      </div>
                                      <div className="text-truncate flex-grow-1" style={{maxWidth:'180px', fontSize: '0.85rem'}}>
                                        <div className="fw-bold">{m.fileName}</div>
                                        <div className="opacity-75">Click to Open</div>
                                      </div>
                                      <FiDownload className="ms-auto opacity-75"/>
                                    </div>
                                )}
                                <div className="msg-content-text">
                                  {m.text}
                                  {m.edited && <small className="ms-1 opacity-50" style={{fontSize: '0.6rem'}}>(edited)</small>}
                                </div>
                                <div className="msg-meta">
                                   {m.timestamp ? format(m.timestamp.toDate(), 'HH:mm') : ''}
                                   {isMe && <FiCheckCircle className="ms-1" style={{fontSize: '0.6rem'}}/>}
                                </div>
                            </div>
                         </Dropdown.Toggle>

                         {/* ✅ MESSAGE ACTIONS DROPDOWN */}
                         <Dropdown.Menu className="shadow border-0 rounded-3 py-1" style={{fontSize:'0.8rem'}}>
                           {(isMe && !m.fileUrl) && (
                             <Dropdown.Item onClick={() => { setEditingMessage(m); setMessageText(m.text); }}>
                               <FiEdit2 className="me-2 text-primary"/> Edit
                             </Dropdown.Item>
                           )}
                           {(isMe || userRole === 'Admin') && (
                             <Dropdown.Item className="text-danger" onClick={() => handleDeleteMessage(m.id)}>
                               <FiTrash2 className="me-2"/> Delete
                             </Dropdown.Item>
                           )}
                         </Dropdown.Menu>
                       </Dropdown>
                    </div>
                  );
                })}
                <div ref={scrollRef} />
              </div>

              <div className="chat-footer-unique">
                {/* Editing indicator */}
                {editingMessage && (
                  <div className="edit-indicator-strip d-flex align-items-center justify-content-between p-2 mb-2 bg-primary bg-opacity-10 text-primary rounded-3">
                    <span><FiEdit2 className="me-2"/> Editing Message</span>
                    <FiX className="cursor-pointer" onClick={() => {setEditingMessage(null); setMessageText("");}}/>
                  </div>
                )}
                {selectedFile && (
                  <div className="file-preview-strip animate-fade-in">
                    <small className="fw-bold text-primary"><FiFileText className="me-1"/>{selectedFile.name}</small>
                    <FiX className="text-danger cursor-pointer" onClick={() => setSelectedFile(null)}/>
                  </div>
                )}
                <div className="input-wrapper-unique">
                  <input type="file" ref={fileInputRef} hidden onChange={handleFileChange} />
                  <button className="icon-btn" onClick={() => fileInputRef.current.click()}><FiImage/></button>
                  <textarea 
                    placeholder={editingMessage ? "Update message..." : "Write a message..."} 
                    value={messageText} 
                    onChange={(e) => setMessageText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(e); } }}
                  />
                  <button className="send-btn-unique" onClick={handleSendMessage} disabled={!messageText.trim() && !selectedFile}>
                    {editingMessage ? <FiCheck/> : (sendingFile ? <Spinner size="sm"/> : <FiSend/>)}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="empty-chat-container-unique">
               <div className="workspace-card-unique animate-fade-up">
                  <div className="workspace-icon-shell">
                     <div className="glow-ring"></div>
                     <FiLayers size={60} className="floating-icon text-primary"/>
                  </div>
                  <h3 className="fw-900 mt-4 mb-2 text-dark">Team Workspace</h3>
                  <div className="workspace-divider mx-auto mb-3"></div>
                  <p className="text-muted small px-4">
                     Welcome to the hub of <span className="fw-bold text-dark">Happinest BioCore.</span> Choose a colleague or group to sync.
                  </p>
               </div>
            </div>
          )}
        </div>
      </div>

      {/* --- MODALS & SIDEBARS --- */}
      <Offcanvas show={showProfileInfo} onHide={() => setShowProfileInfo(false)} placement="end" className="info-drawer-unique">
        <Offcanvas.Header closeButton><Offcanvas.Title className="fw-bold">Information</Offcanvas.Title></Offcanvas.Header>
        <Offcanvas.Body className="custom-scrollbar">
          {activeTab === 'direct' && selectedUser && (
            <div className="text-center p-3">
                <img src={selectedUser.photoURL || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'} className="info-avatar mb-3"/>
                <h4 className="fw-bold">{selectedUser.name}</h4>
                <Badge bg="primary" className="mb-4">{selectedUser.role || 'Staff'}</Badge>
                <div className="info-details-list">
                    <div className="info-detail-item"><FiMail/> <span>{selectedUser.email}</span></div>
                    <div className="info-detail-item"><FiMapPin/> <span>{selectedUser.branch}</span></div>
                </div>
                <div className="mt-5 d-flex flex-column gap-2">
                  <Button variant="outline-primary" className="w-100 rounded-4 border-0 bg-primary bg-opacity-10 text-primary" onClick={handleClearChat}>
                    <FiActivity className="me-2"/> Clear Chat History
                  </Button>
                  {userRole === 'Admin' && (
                    <Button variant="outline-danger" className="w-100 border-0 bg-danger bg-opacity-10 text-danger rounded-4" onClick={() => setShowDeleteModal(true)}>
                      <FiTrash2 className="me-2"/> Delete User Conversation
                    </Button>
                  )}
                </div>
            </div>
          )}
          {activeTab === 'groups' && selectedGroup && (
             <div className="p-2">
                <div className="text-center mb-4 position-relative">
                    <img src={selectedGroup.groupImage} className="info-avatar mb-2"/>
                    <h5 className="fw-bold">{selectedGroup.groupName}</h5>
                    {isAdmin && (
                        <Button 
                          size="sm" variant="light" 
                          className="position-absolute top-0 end-0 rounded-circle shadow-sm" 
                          onClick={() => {
                            setNewGroupName(selectedGroup.groupName);
                            setShowEditGroupModal(true);
                          }}
                        >
                          <FiEdit2 />
                        </Button>
                    )}
                </div>
                {isAdmin && (
                    <Button variant="primary" className="w-100 mb-4 rounded-4" onClick={() => setShowAddMemberModal(true)}>
                        <FiUserPlus className="me-2"/> Add Member
                    </Button>
                )}
                
                <div className="mt-2 mb-4 d-flex flex-column gap-2">
                  <Button variant="outline-primary" className="w-100 rounded-4 border-0 bg-primary bg-opacity-10 text-primary" onClick={handleClearChat}>
                    <FiActivity className="me-2"/> Clear Group Chat
                  </Button>
                </div>

                <h6 className="fw-bold mb-3 small opacity-50">PARTICIPANTS ({selectedGroup.participants.length})</h6>
                {selectedGroup.participants.map(uid => {
                   const u = users.find(user => user.id === uid) || (uid === currentUser.uid ? {id: currentUser.uid, name: (userData?.name || 'You'), photoURL: userData?.photoURL} : {id: uid, name: 'Member'});
                   return (
                     <div key={uid} className="d-flex align-items-center justify-content-between mb-3 bg-light p-2 rounded-3">
                        <div className="d-flex align-items-center gap-2">
                           <img src={u.photoURL || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'} className="rounded-circle" style={{width:'32px', height:'32px'}}/>
                           <span className="small fw-bold">{u.name}</span>
                           {selectedGroup.admins.includes(uid) && <Badge bg="success" style={{fontSize:'0.6rem'}} className="ms-1">Admin</Badge>}
                        </div>
                        {isAdmin && uid !== currentUser.uid && (
                           <Dropdown align="end">
                              <Dropdown.Toggle as="div" className="cursor-pointer"><FiMoreVertical/></Dropdown.Toggle>
                              <Dropdown.Menu>
                                 <Dropdown.Item onClick={() => handleGroupAction('promote', uid, u.name)}>Make Admin</Dropdown.Item>
                                 <Dropdown.Item className="text-danger" onClick={() => handleGroupAction('remove', uid, u.name)}>Remove</Dropdown.Item>
                              </Dropdown.Menu>
                           </Dropdown>
                        )}
                     </div>
                   );
                })}
                {userRole === 'Admin' && (
                  <Button variant="link" className="text-danger w-100 mt-4 small" onClick={handleDeleteGroupPermanent}>
                    <FiAlertTriangle className="me-2"/> Permanently Delete Group
                  </Button>
                )}
             </div>
          )}
        </Offcanvas.Body>
      </Offcanvas>

      {/* --- MODALS --- */}
      <Modal show={showCreateGroupModal} onHide={() => setShowCreateGroupModal(false)} centered contentClassName="rounded-5 border-0 shadow-lg">
         <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">Create Group</Modal.Title></Modal.Header>
         <Modal.Body className="px-4 pb-4">
            <div className="text-center mb-4 position-relative">
               <label className="group-img-upload">
                  {newGroupImage ? <img src={URL.createObjectURL(newGroupImage)}/> : <FiImage size={30} className="text-muted"/>}
                  <input type="file" hidden onChange={(e) => setNewGroupImage(e.target.files[0])}/>
                  <div className="edit-overlay"><FiPlus/></div>
               </label>
            </div>
            <Form.Control placeholder="Group Name" value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} className="modern-input mb-4"/>
            <h6 className="fw-bold small opacity-50 mb-2">SELECT MEMBERS</h6>
            <div className="members-select-list">
               {users.map(u => (
                  <div key={u.id} className={`member-select-item ${groupMembers.includes(u.id) ? 'selected' : ''}`} onClick={() => setGroupMembers(prev => prev.includes(u.id) ? prev.filter(id => id !== u.id) : [...prev, u.id])}>
                     <img src={u.photoURL || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'} className="avatar-xs"/>
                     <span className="flex-grow-1">{u.name}</span>
                     {groupMembers.includes(u.id) && <FiCheckCircle className="text-primary"/>}
                  </div>
               ))}
            </div>
            <Button variant="primary" className="w-100 mt-4 rounded-pill py-2 fw-bold" onClick={createGroup} disabled={!newGroupName || groupMembers.length === 0 || isProcessingGroup}>{isProcessingGroup ? <Spinner size="sm"/> : 'Start Group'}</Button>
         </Modal.Body>
      </Modal>

      <Modal show={showEditGroupModal} onHide={() => setShowEditGroupModal(false)} centered contentClassName="rounded-5 border-0 shadow-lg">
         <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">Edit Group Info</Modal.Title></Modal.Header>
         <Modal.Body className="px-4 pb-4">
            <div className="text-center mb-4 position-relative">
               <label className="group-img-upload">
                  {newGroupImage ? <img src={URL.createObjectURL(newGroupImage)}/> : <img src={selectedGroup?.groupImage}/>}
                  <input type="file" hidden onChange={(e) => setNewGroupImage(e.target.files[0])}/>
                  <div className="edit-overlay"><FiPlus/></div>
               </label>
            </div>
            <Form.Group className="mb-3">
              <Form.Label className="small fw-bold text-muted">GROUP NAME</Form.Label>
              <Form.Control value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} className="modern-input"/>
            </Form.Group>
            <Button variant="primary" className="w-100 mt-2 rounded-pill py-2 fw-bold" onClick={handleUpdateGroup} disabled={!newGroupName || isProcessingGroup}>
                {isProcessingGroup ? <Spinner size="sm"/> : 'Save Changes'}
            </Button>
         </Modal.Body>
      </Modal>

      <Modal show={showAddMemberModal} onHide={() => setShowAddMemberModal(false)} centered contentClassName="rounded-5 border-0 shadow-lg">
         <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold h5">Add Participants</Modal.Title></Modal.Header>
         <Modal.Body className="p-3">
            <div className="members-select-list" style={{maxHeight:'350px'}}>
               {users.filter(u => !selectedGroup?.participants.includes(u.id)).length === 0 ? (
                 <p className="text-center text-muted py-4">No more users to add.</p>
               ) : (
                 users.filter(u => !selectedGroup?.participants.includes(u.id)).map(user => (
                    <div key={user.id} className="d-flex justify-content-between align-items-center p-2 mb-2 bg-light rounded-3">
                       <div className="d-flex align-items-center gap-2">
                          <img src={user.photoURL || 'https://cdn-icons-png.flaticon.com/512/149/149071.png'} className="rounded-circle" style={{width:'32px', height:'32px'}}/>
                          <span className="fw-bold small">{user.name}</span>
                       </div>
                       <Button size="sm" variant="primary" className="rounded-pill px-3" onClick={() => handleGroupAction('add', user.id, user.name)}>Add</Button>
                    </div>
                 ))
               )}
            </div>
         </Modal.Body>
      </Modal>

      <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)} centered size="sm">
        <Modal.Body className="text-center p-4">
          <div className="bg-danger bg-opacity-10 text-danger rounded-circle p-3 d-inline-block mb-3"><FiTrash2 size={24} /></div>
          <h6 className="fw-bold">Clear Chat?</h6>
          <p className="text-muted small">Messages will be deleted permanently.</p>
          <div className="d-flex gap-2 mt-4">
            <Button variant="light" className="w-50 rounded-pill" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
            <Button variant="danger" className="w-50 rounded-pill" onClick={handleClearChat} disabled={isDeleting}>Clear</Button>
          </div>
        </Modal.Body>
      </Modal>

      <style>{`
        .chat-container-unique { height: calc(100vh - 110px); display: flex; align-items: center; justify-content: center; padding: 20px; background: #f0f2f5; }
        .glass-chat-shell { width: 100%; max-width: 1400px; height: 100%; display: flex; background: #fff; border-radius: 30px; overflow: hidden; box-shadow: 0 15px 35px rgba(0,0,0,0.05); border: 1px solid #eef0f2; }
        
        .sidebar-unique { width: 380px; display: flex; flex-direction: column; border-right: 1px solid #f0f2f5; background: #fff; z-index: 10; }
        .sidebar-header-unique { padding: 25px; border-bottom: 1px solid #f8fafc; }
        .gradient-text { background: linear-gradient(135deg, #0d6efd 0%, #6610f2 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; font-weight: 800; }
        
        .tab-switcher-unique { background: #f1f4f9; border-radius: 15px; padding: 5px; }
        .tab-switcher-unique .nav-link { flex: 1; text-align: center; border-radius: 12px; color: #64748b; font-weight: 600; padding: 8px; font-size: 0.9rem; }
        .tab-switcher-unique .nav-link.active { background: #fff; color: #0d6efd; box-shadow: 0 5px 15px rgba(0,0,0,0.05); }

        .search-bar-unique { background: #f1f4f9; border-radius: 15px; padding: 10px 15px; display: flex; align-items: center; gap: 10px; }
        .search-bar-unique input { border: none; background: transparent; width: 100%; outline: none; font-size: 0.9rem; }

        .chat-list-unique { flex-grow: 1; overflow-y: auto; padding: 10px; }
        .chat-item-unique { display: flex; align-items: center; gap: 15px; padding: 12px 15px; border-radius: 20px; cursor: pointer; transition: all 0.3s ease; margin-bottom: 5px; }
        .chat-item-unique:hover { background: #f8fafc; }
        .chat-item-unique.active { background: #0d6efd; color: #fff; }

        .avatar-img { width: 50px; height: 50px; border-radius: 18px; object-fit: cover; }
        .online-dot { position: absolute; bottom: 0; right: 0; width: 14px; height: 14px; background: #10b981; border: 3px solid #fff; border-radius: 50%; }

        .chat-name { font-weight: 700; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.95rem; }
        .chat-preview { font-size: 0.75rem; color: #94a3b8; display: block; }

        .main-chat-unique { flex-grow: 1; display: flex; flex-direction: column; background: #f9fbff; position: relative; }
        .chat-header-unique { padding: 15px 25px; background: rgba(255,255,255,0.8); backdrop-filter: blur(10px); border-bottom: 1px solid #f0f2f5; display: flex; align-items: center; justify-content: space-between; z-index: 5; }
        .avatar-header { width: 42px; height: 42px; border-radius: 14px; object-fit: cover; }

        .messages-container-unique { flex-grow: 1; overflow-y: auto; padding: 25px; display: flex; flex-direction: column; gap: 15px; }
        .msg-row-unique { display: flex; flex-direction: column; max-width: 75%; position: relative; }
        .msg-row-unique.me { align-self: flex-end; align-items: flex-end; }
        .msg-row-unique.other { align-self: flex-start; align-items: flex-start; }

        .msg-bubble-unique { padding: 12px 18px; border-radius: 22px; font-size: 0.95rem; position: relative; cursor: pointer; transition: background 0.2s; }
        .me .msg-bubble-unique { background: #0d6efd; color: #fff; border-bottom-right-radius: 4px; box-shadow: 0 10px 20px rgba(13, 110, 253, 0.2); }
        .other .msg-bubble-unique { background: #fff; color: #1e293b; border-bottom-left-radius: 4px; border: 1px solid #f0f2f5; }

        /* ✅ MESSAGE ACTIONS STYLE */
        .msg-dropdown-container { display: flex; align-items: center; gap: 8px; width: fit-content; }
        .msg-bubble-toggle::after { display: none; }

        .msg-meta { font-size: 0.65rem; opacity: 0.6; margin-top: 5px; display: flex; align-items: center; justify-content: flex-end; }
        .system-msg-unique { align-self: center; background: rgba(0,0,0,0.05); color: #64748b; font-size: 0.75rem; padding: 6px 16px; border-radius: 50px; font-weight: 600; display: flex; align-items: center; letter-spacing: 0.5px; border: 1px solid rgba(0,0,0,0.05); }

        .msg-file-card { background: rgba(0,0,0,0.05); padding: 12px; border-radius: 15px; display: flex; align-items: center; gap: 12px; margin-bottom: 8px; cursor: pointer; transition: 0.2s; }
        .me .msg-file-card { background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.2); }

        .chat-footer-unique { padding: 15px 25px; background: #fff; border-top: 1px solid #f0f2f5; }
        .input-wrapper-unique { background: #f1f4f9; border-radius: 20px; padding: 8px 15px; display: flex; align-items: center; gap: 10px; }
        .input-wrapper-unique textarea { border: none; background: transparent; flex-grow: 1; outline: none; font-size: 0.9rem; resize: none; max-height: 100px; padding: 5px; }
        
        .send-btn-unique { background: #0d6efd; color: #fff; border: none; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
        
        .empty-chat-container-unique { flex-grow: 1; display: flex; align-items: center; justify-content: center; background: #fff; height: 100%; position: relative; overflow: hidden; }
        .workspace-card-unique { text-align: center; max-width: 400px; padding: 40px 20px; z-index: 5; }
        
        @keyframes float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-15px); } }
        @keyframes ring-pulse { 0% { transform: scale(0.8); opacity: 0.5; } 100% { transform: scale(1.4); opacity: 0; } }

        .info-avatar { width: 120px; height: 120px; border-radius: 40px; object-fit: cover; }
        .group-img-upload { width: 80px; height: 80px; border-radius: 50%; overflow: hidden; background: #f1f4f9; display: flex; align-items: center; justify-content: center; cursor: pointer; border: 2px dashed #cbd5e1; }
        .group-img-upload img { width: 100%; height: 100%; object-fit: cover; }
        
        .modern-input { border-radius: 12px; padding: 10px 15px; border: 1px solid #e2e8f0; font-weight: 600; }
        .member-select-item.selected { background: rgba(13, 110, 253, 0.1); }

        @media (max-width: 768px) {
          .chat-container-unique { padding: 0; height: calc(100vh - 120px); }
          .sidebar-unique { width: 100%; }
          .main-chat-unique { width: 100%; position: absolute; top: 0; left: 0; height: 100%; z-index: 20; }
          .mobile-hide { display: none !important; }
        }
      `}</style>
    </div>
  );
};

export default ChatPage;
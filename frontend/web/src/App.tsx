import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-src';

interface ArbitrageData {
  id: string;
  name: string;
  pathHash: string;
  profitEstimate: number;
  riskScore: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle: string;
}

interface TransactionHistory {
  id: string;
  action: string;
  timestamp: number;
  details: string;
  status: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [arbitrages, setArbitrages] = useState<ArbitrageData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingArbitrage, setCreatingArbitrage] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newArbitrageData, setNewArbitrageData] = useState({ name: "", pathHash: "", profit: "", risk: "" });
  const [selectedArbitrage, setSelectedArbitrage] = useState<ArbitrageData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notificationCenter, setNotificationCenter] = useState(false);
  const [notifications, setNotifications] = useState<string[]>([
    "System: FHE module initialized successfully.",
    "Alert: New arbitrage opportunity detected in pool ETH-USDC.",
    "Update: Gas prices currently optimal for execution."
  ]);
  const [transactionHistory, setTransactionHistory] = useState<TransactionHistory[]>([
    { id: "tx1", action: "Data Encryption", timestamp: Date.now() - 3600000, details: "Path hash encrypted with FHE", status: "completed" },
    { id: "tx2", action: "Contract Call", timestamp: Date.now() - 1800000, details: "isAvailable() executed", status: "completed" }
  ]);
  const [stats, setStats] = useState({
    totalOpportunities: 0,
    verifiedPaths: 0,
    totalProfit: 0,
    successRate: 0
  });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
        addNotification("FHE module initialized successfully.");
      } catch (error) {
        console.error('FHEVM init failed:', error);
        setTransactionStatus({ visible: true, status: "error", message: "FHEVM initialization failed." });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Load failed:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setArbitrages([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const arbitrageList: ArbitrageData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          arbitrageList.push({
            id: businessId,
            name: businessData.name,
            pathHash: businessId,
            profitEstimate: Number(businessData.publicValue1) || 0,
            riskScore: Number(businessData.publicValue2) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            encryptedValueHandle: ""
          });
        } catch (e) {
          console.error('Error loading data:', e);
        }
      }
      setArbitrages(arbitrageList);
      updateStats(arbitrageList);
    } catch (e) {
      console.error('Blockchain load failed:', e);
      setTransactionStatus({ visible: true, status: "error", message: "Blockchain load failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setArbitrages([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (data: ArbitrageData[]) => {
    const totalOpportunities = data.length;
    const verifiedPaths = data.filter(d => d.isVerified).length;
    const totalProfit = data.reduce((sum, d) => sum + d.publicValue1, 0);
    const successRate = totalOpportunities > 0 ? (verifiedPaths / totalOpportunities) * 100 : 0;
    setStats({ totalOpportunities, verifiedPaths, totalProfit, successRate });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet to create" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM initializing..." });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createArbitrage = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized." });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingArbitrage(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating arbitrage with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const profitValue = parseInt(newArbitrageData.profit) || 0;
      const businessId = `arb-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, profitValue);
      const tx = await contract.createBusinessData(
        businessId,
        newArbitrageData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newArbitrageData.profit) || 0,
        parseInt(newArbitrageData.risk) || 0,
        "Arbitrage Path"
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      addNotification(`New arbitrage created: ${newArbitrageData.name}`);
      addTransactionHistory("Data Encryption", `Created ${newArbitrageData.name} with FHE`);
      setTransactionStatus({ visible: true, status: "success", message: "Arbitrage created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewArbitrageData({ name: "", pathHash: "", profit: "", risk: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingArbitrage(false); 
    }
  };

  const handleDecryptClick = async (arbitrage: ArbitrageData) => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet to decrypt" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized." });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(arbitrage.id);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ visible: true, status: "success", message: "Data already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      addNotification(`Decryption verified for ${businessId}`);
      addTransactionHistory("Path Verification", `Decrypted and verified ${businessId}`);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ visible: true, status: "success", message: "Data already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const callIsAvailable = async () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    try {
      const contract = await getContractWithSigner();
      if (!contract) return;
      setTransactionStatus({ visible: true, status: "pending", message: "Calling isAvailable..." });
      const tx = await contract.isAvailable();
      await tx.wait();
      addTransactionHistory("Contract Call", "isAvailable() executed successfully");
      setTransactionStatus({ visible: true, status: "success", message: "isAvailable called successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({ visible: true, status: "error", message: "Call failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const addNotification = (message: string) => {
    setNotifications(prev => [`[${new Date().toLocaleTimeString()}] ${message}`, ...prev.slice(0, 9)]);
  };

  const addTransactionHistory = (action: string, details: string) => {
    const newHistory: TransactionHistory = {
      id: `tx${Date.now()}`,
      action,
      timestamp: Date.now(),
      details,
      status: "completed"
    };
    setTransactionHistory(prev => [newHistory, ...prev.slice(0, 9)]);
  };

  const filteredArbitrages = arbitrages.filter(arb => 
    arb.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    arb.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    arb.creator.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="terminal-spinner"></div>
      <p>Initializing ArbShieldFhe...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>ArbShield<span className="fhe">FHE</span></h1>
          <div className="terminal-line">Confidential DeFi Arbitrage Shield v1.0</div>
        </div>
        <div className="header-actions">
          <button onClick={() => setNotificationCenter(!notificationCenter)} className="notif-btn">
            {notifications.length > 0 && <span className="notif-badge">{notifications.length}</span>}
            Notifications
          </button>
          <button onClick={callIsAvailable} className="action-btn">Test Connection</button>
          <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
            + New Path
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="left-panel">
          <div className="panel">
            <h2 className="panel-title">FHE Statistics</h2>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-value">{stats.totalOpportunities}</div>
                <div className="stat-label">Total Paths</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{stats.verifiedPaths}</div>
                <div className="stat-label">Verified</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">${stats.totalProfit}</div>
                <div className="stat-label">Est. Profit</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{stats.successRate.toFixed(1)}%</div>
                <div className="stat-label">Success Rate</div>
              </div>
            </div>
          </div>

          <div className="panel">
            <h2 className="panel-title">Transaction History</h2>
            <div className="history-list">
              {transactionHistory.map(tx => (
                <div className="history-item" key={tx.id}>
                  <div className="history-time">{new Date(tx.timestamp).toLocaleTimeString()}</div>
                  <div className="history-action">{tx.action}</div>
                  <div className="history-details">{tx.details}</div>
                  <div className={`history-status ${tx.status}`}>{tx.status}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <h2 className="panel-title">FHE Process Flow</h2>
            <div className="flow-diagram">
              <div className="flow-step">
                <div className="step-number">1</div>
                <div className="step-content">Encrypt Path</div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-number">2</div>
                <div className="step-content">Store Encrypted</div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-number">3</div>
                <div className="step-content">Verify Proof</div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-number">4</div>
                <div className="step-content">Execute Trade</div>
              </div>
            </div>
          </div>
        </div>

        <div className="center-panel">
          <div className="panel main-panel">
            <div className="panel-header">
              <h2 className="panel-title">Arbitrage Paths</h2>
              <div className="header-controls">
                <input
                  type="text"
                  placeholder="Search paths..."
                  className="search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="paths-list">
              {filteredArbitrages.length === 0 ? (
                <div className="no-paths">
                  <p>No arbitrage paths found</p>
                  <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
                    Create First Path
                  </button>
                </div>
              ) : filteredArbitrages.map((arb, index) => (
                <div className={`path-item ${selectedArbitrage?.id === arb.id ? "selected" : ""}`} key={index} onClick={() => setSelectedArbitrage(arb)}>
                  <div className="path-header">
                    <div className="path-name">{arb.name}</div>
                    <div className={`path-status ${arb.isVerified ? "verified" : "unverified"}`}>
                      {arb.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                    </div>
                  </div>
                  <div className="path-details">
                    <div className="detail-item">
                      <span className="detail-label">Profit:</span>
                      <span className="detail-value">${arb.publicValue1}</span>
                    </div>
                    <div className="detail-item">
                      <span className="detail-label">Risk:</span>
                      <span className="detail-value">{arb.publicValue2}/10</span>
                    </div>
                    <div className="detail-item">
                      <span className="detail-label">Time:</span>
                      <span className="detail-value">{new Date(arb.timestamp * 1000).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="path-footer">
                    <div className="path-creator">By: {arb.creator.substring(0, 6)}...{arb.creator.substring(38)}</div>
                    {arb.isVerified && (
                      <div className="path-decrypted">Decrypted Value: {arb.decryptedValue}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="right-panel">
          {selectedArbitrage ? (
            <div className="panel detail-panel">
              <h2 className="panel-title">Path Details</h2>
              <div className="detail-content">
                <div className="detail-row">
                  <span>Path ID:</span>
                  <strong>{selectedArbitrage.id}</strong>
                </div>
                <div className="detail-row">
                  <span>Name:</span>
                  <strong>{selectedArbitrage.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <strong>{selectedArbitrage.creator.substring(0, 6)}...{selectedArbitrage.creator.substring(38)}</strong>
                </div>
                <div className="detail-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedArbitrage.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="detail-row">
                  <span>Profit Estimate:</span>
                  <strong>${selectedArbitrage.publicValue1}</strong>
                </div>
                <div className="detail-row">
                  <span>Risk Score:</span>
                  <strong>{selectedArbitrage.publicValue2}/10</strong>
                </div>
                <div className="detail-row">
                  <span>Encrypted Data:</span>
                  <strong>{selectedArbitrage.isVerified ? "Decrypted" : "FHE Encrypted"}</strong>
                </div>
                
                {selectedArbitrage.isVerified ? (
                  <div className="decrypted-section">
                    <div className="decrypted-value">
                      <span>Decrypted Amount:</span>
                      <strong>{selectedArbitrage.decryptedValue}</strong>
                    </div>
                    <div className="status-badge verified">✅ On-chain Verified</div>
                  </div>
                ) : (
                  <div className="encrypted-section">
                    <div className="encrypted-value">
                      <span>Profit Data:</span>
                      <strong>🔒 FHE Encrypted Integer</strong>
                    </div>
                    <button 
                      onClick={() => handleDecryptClick(selectedArbitrage)}
                      disabled={isDecrypting || !isConnected}
                      className="decrypt-btn"
                    >
                      {isDecrypting ? "Decrypting..." : "🔓 Decrypt & Verify"}
                    </button>
                    {!isConnected && (
                      <div className="warning-text">Connect wallet to decrypt</div>
                    )}
                  </div>
                )}

                <div className="profit-chart">
                  <div className="chart-title">Profit Distribution</div>
                  <div className="chart-bar">
                    <div 
                      className="bar-fill" 
                      style={{ width: `${Math.min(100, selectedArbitrage.publicValue1 / 10)}%` }}
                    >
                      <span className="bar-value">${selectedArbitrage.publicValue1}</span>
                    </div>
                  </div>
                  <div className="chart-labels">
                    <span>Low</span>
                    <span>Medium</span>
                    <span>High</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="panel">
              <h2 className="panel-title">System Info</h2>
              <div className="system-info">
                <div className="info-item">
                  <span>Status:</span>
                  <span className="status-active">Active</span>
                </div>
                <div className="info-item">
                  <span>FHE Module:</span>
                  <span className={isInitialized ? "status-active" : "status-inactive"}>
                    {isInitialized ? "Initialized" : "Not Ready"}
                  </span>
                </div>
                <div className="info-item">
                  <span>Wallet:</span>
                  <span className={isConnected ? "status-active" : "status-inactive"}>
                    {isConnected ? "Connected" : "Disconnected"}
                  </span>
                </div>
                <div className="info-item">
                  <span>Total Paths:</span>
                  <span>{arbitrages.length}</span>
                </div>
                <div className="info-item">
                  <span>Last Update:</span>
                  <span>{new Date().toLocaleTimeString()}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>Create Arbitrage Path</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption Active</strong>
                <p>Profit estimate will be encrypted with Zama FHE (Integer only)</p>
              </div>
              <div className="form-group">
                <label>Path Name *</label>
                <input 
                  type="text" 
                  value={newArbitrageData.name} 
                  onChange={(e) => setNewArbitrageData({...newArbitrageData, name: e.target.value})} 
                  placeholder="Enter path name..." 
                />
              </div>
              <div className="form-group">
                <label>Profit Estimate (Integer) *</label>
                <input 
                  type="number" 
                  value={newArbitrageData.profit} 
                  onChange={(e) => setNewArbitrageData({...newArbitrageData, profit: e.target.value})} 
                  placeholder="Enter profit..." 
                />
                <div className="data-type">FHE Encrypted Integer</div>
              </div>
              <div className="form-group">
                <label>Risk Score (1-10) *</label>
                <input 
                  type="number" 
                  min="1" 
                  max="10" 
                  value={newArbitrageData.risk} 
                  onChange={(e) => setNewArbitrageData({...newArbitrageData, risk: e.target.value})} 
                  placeholder="Enter risk score..." 
                />
                <div className="data-type">Public Data</div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createArbitrage} 
                disabled={creatingArbitrage || isEncrypting || !newArbitrageData.name || !newArbitrageData.profit || !newArbitrageData.risk} 
                className="submit-btn"
              >
                {creatingArbitrage || isEncrypting ? "Encrypting..." : "Create Path"}
              </button>
            </div>
          </div>
        </div>
      )}

      {notificationCenter && (
        <div className="modal-overlay">
          <div className="modal notification-modal">
            <div className="modal-header">
              <h2>Notifications</h2>
              <button onClick={() => setNotificationCenter(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="notification-list">
                {notifications.map((notif, index) => (
                  <div className="notification-item" key={index}>
                    <div className="notif-time">{notif.substring(1, 9)}</div>
                    <div className="notif-message">{notif.substring(11)}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setNotifications([])} className="clear-btn">Clear All</button>
              <button onClick={() => setNotificationCenter(false)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}

      <div className="terminal-footer">
        <div className="terminal-line">$ ArbShieldFhe v1.0 | FHE Status: {isInitialized ? "ACTIVE" : "INACTIVE"} | Paths: {arbitrages.length} | Last sync: {new Date().toLocaleTimeString()}</div>
      </div>
    </div>
  );
};

export default App;
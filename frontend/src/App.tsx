import React, { useState, useEffect } from 'react';
import { useWallet } from './WalletProvider';
import { TransactionBuilder } from '@stellar/stellar-sdk';
import {
  createGroupTx,
  joinGroupTx,
  addExpenseTx,
  settlePaymentTx,
  getBalances,
  getMembers,
  waitForTransaction,
  server,
} from './contractClient';
import { NETWORK_PASSPHRASE, XLM_TOKEN_ID } from './contractConfig';
import {
  Wallet,
  Users,
  PlusCircle,
  DollarSign,
  Activity,
  CheckCircle2,
  XCircle,
  Clock,
  LogOut,
  ChevronRight,
  Zap,
  ArrowRightLeft,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────
type TxStatus = 'idle' | 'pending' | 'success' | 'failed';

interface ActivityItem {
  id: number;
  type: 'expense' | 'settle' | 'group' | 'join';
  message: string;
  time: string;
  txHash?: string;
}

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const shortAddr = (addr: string) =>
  addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : '';
const stroopsFromXlm = (n: number) => BigInt(Math.round(n * 1e7));

// ─── App ──────────────────────────────────────────────────────────────────────
const App: React.FC = () => {
  const { address, connect, disconnect, signTransaction } = useWallet();

  const [groupId, setGroupId] = useState<number | null>(null);
  const [joinGroupIdInput, setJoinGroupIdInput] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [balances, setBalances] = useState<Record<string, bigint>>({});

  const [expAmount, setExpAmount] = useState('');
  const [expParticipants, setExpParticipants] = useState('');

  const [settleToAddr, setSettleToAddr] = useState('');
  const [settleAmount, setSettleAmount] = useState('');

  const [txStatus, setTxStatus] = useState<TxStatus>('idle');
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [activeTab, setActiveTab] = useState<'group' | 'expense' | 'balances' | 'settle' | 'feed'>('group');

  // ── Persistence ────────────────────────────────────────────────────────────
  useEffect(() => {
    const savedGroupId = localStorage.getItem('splitpay_group_id');
    if (savedGroupId) setGroupId(parseInt(savedGroupId));
    
    const savedActivity = localStorage.getItem('splitpay_activity');
    if (savedActivity) {
      try { setActivity(JSON.parse(savedActivity)); } catch { /* ignore */ }
    }
  }, []);

  useEffect(() => {
    if (groupId !== null) localStorage.setItem('splitpay_group_id', groupId.toString());
  }, [groupId]);

  useEffect(() => {
    if (activity.length > 0) localStorage.setItem('splitpay_activity', JSON.stringify(activity));
  }, [activity]);

  // ── Toast helpers ─────────────────────────────────────────────────────────
  const addToast = (message: string, type: Toast['type'] = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4500);
  };

  const addActivity = (type: ActivityItem['type'], message: string, txHash?: string) => {
    setActivity(prev => [
      { id: Date.now(), type, message, time: new Date().toLocaleTimeString(), txHash },
      ...prev,
    ].slice(0, 20));
  };

  // ── Refresh balances / members ─────────────────────────────────────────────
  useEffect(() => {
    if (groupId === null) return;
    const refresh = async () => {
      try {
        const [b, m] = await Promise.all([getBalances(groupId), getMembers(groupId)]);
        setBalances(b);
        setMembers(m);
      } catch (e) {
        console.error('refresh error', e);
      }
    };
    refresh();
    const interval = setInterval(refresh, 10_000);
    return () => clearInterval(interval);
  }, [groupId]);

  // ── Sign + Submit ──────────────────────────────────────────────────────────
  const signAndSubmit = async (txXdr: string): Promise<string> => {
    if (!address) throw new Error('Wallet not connected');
    setTxStatus('pending');
    const { signedTxXdr } = await signTransaction(txXdr, NETWORK_PASSPHRASE);
    const tx = TransactionBuilder.fromXDR(signedTxXdr, NETWORK_PASSPHRASE);
    const response = await server.sendTransaction(tx);
    if (response.status === 'ERROR') throw new Error(`Submit error: ${JSON.stringify(response.errorResult)}`);
    const hash = response.hash;
    await waitForTransaction(hash);
    setTxStatus('success');
    setTimeout(() => setTxStatus('idle'), 3000);
    return hash;
  };

  // ── Error handler ──────────────────────────────────────────────────────────
  const handleError = (e: unknown) => {
    setTxStatus('failed');
    setTimeout(() => setTxStatus('idle'), 3000);
    const msg = String((e as any)?.message ?? e).toLowerCase();
    if (msg.includes('rejected') || msg.includes('cancel') || msg.includes('closed'))
      addToast('Transaction rejected by user', 'error');
    else if (msg.includes('insufficient') || msg.includes('balance'))
      addToast('Insufficient XLM balance', 'error');
    else if (msg.includes('not connected') || msg.includes('wallet'))
      addToast('Please connect your wallet first', 'error');
    else
      addToast(`Error: ${(e as any)?.message ?? e}`, 'error');
    console.error(e);
  };

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleCreateGroup = async () => {
    if (!address) { addToast('Please connect wallet', 'error'); return; }
    try {
      const txXdr = await createGroupTx(address);
      const hash = await signAndSubmit(txXdr);
      // Group IDs start at 1 and increment; we store locally since contract returns via scval
      const newId = 1; // fresh contract — first group is 1
      setGroupId(newId);
      addToast('Group #1 created! 🎉', 'success');
      addActivity('group', `Group #1 created by ${shortAddr(address)}`, hash);
    } catch (e) { handleError(e); }
  };

  const handleJoinGroup = async () => {
    if (!address) { addToast('Please connect wallet', 'error'); return; }
    const id = parseInt(joinGroupIdInput);
    if (isNaN(id) || id < 1) { addToast('Enter a valid Group ID', 'error'); return; }
    try {
      const txXdr = await joinGroupTx(address, id);
      const hash = await signAndSubmit(txXdr);
      setGroupId(id);
      addToast(`Joined Group #${id} ✅`, 'success');
      addActivity('join', `${shortAddr(address)} joined Group #${id}`, hash);
    } catch (e) { handleError(e); }
  };

  const handleAddExpense = async () => {
    if (!address) { addToast('Please connect wallet', 'error'); return; }
    if (groupId === null) { addToast('Join or create a group first', 'error'); return; }
    const amtXlm = parseFloat(expAmount);
    if (isNaN(amtXlm) || amtXlm <= 0) { addToast('Enter a valid amount', 'error'); return; }
    const rawParts = expParticipants.split(',').map(s => s.trim()).filter(Boolean);
    const stellarAddrRegex = /^G[A-Z2-7]{55}$/;
    const parts = rawParts.filter(p => stellarAddrRegex.test(p));
    
    if (rawParts.length > 0 && parts.length === 0) {
      addToast('No valid Stellar addresses found in participant list', 'error');
      return;
    }
    if (parts.length === 0) parts.push(address);
    try {
      const txXdr = await addExpenseTx(address, groupId, stroopsFromXlm(amtXlm), parts);
      const hash = await signAndSubmit(txXdr);
      addToast(`Expense of ${amtXlm} XLM added ✅`, 'success');
      addActivity('expense', `${shortAddr(address)} paid ${amtXlm} XLM split among ${parts.length}`, hash);
      setExpAmount(''); setExpParticipants('');
      const [b, m] = await Promise.all([getBalances(groupId), getMembers(groupId)]);
      setBalances(b); setMembers(m);
    } catch (e) { handleError(e); }
  };

  const handleSettle = async () => {
    if (!address) { addToast('Please connect wallet', 'error'); return; }
    if (groupId === null) { addToast('Join or create a group first', 'error'); return; }
    const amtXlm = parseFloat(settleAmount);
    if (isNaN(amtXlm) || amtXlm <= 0) { addToast('Enter a valid amount', 'error'); return; }
    if (!settleToAddr) { addToast('Enter recipient address', 'error'); return; }
    try {
      const txXdr = await settlePaymentTx(address, groupId, settleToAddr, stroopsFromXlm(amtXlm), XLM_TOKEN_ID);
      const hash = await signAndSubmit(txXdr);
      addToast(`Settled ${amtXlm} XLM ✅`, 'success');
      addActivity('settle', `${shortAddr(address)} → ${shortAddr(settleToAddr)}: ${amtXlm} XLM`, hash);
      setSettleToAddr(''); setSettleAmount('');
      const [b, m] = await Promise.all([getBalances(groupId), getMembers(groupId)]);
      setBalances(b); setMembers(m);
    } catch (e) { handleError(e); }
  };

  // ── Sub-components ────────────────────────────────────────────────────────

  const TxBadge = () => {
    if (txStatus === 'idle') return null;
    const cfg = {
      pending: { icon: <Clock className="w-4 h-4 animate-spin" />, label: 'Transaction Pending…', cls: 'bg-yellow-500/20 border-yellow-500/40 text-yellow-200' },
      success: { icon: <CheckCircle2 className="w-4 h-4" />, label: 'Transaction Confirmed!', cls: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200' },
      failed:  { icon: <XCircle className="w-4 h-4" />, label: 'Transaction Failed', cls: 'bg-red-500/20 border-red-500/40 text-red-200' },
    }[txStatus];
    return (
      <div className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-2.5 rounded-full border text-sm font-semibold shadow-xl ${cfg.cls}`}
           style={{ backdropFilter: 'blur(12px)' }}>
        {cfg.icon}{cfg.label}
      </div>
    );
  };

  const tabs = [
    { id: 'group',    label: 'Group',    icon: <Users className="w-4 h-4" /> },
    { id: 'expense',  label: 'Expense',  icon: <PlusCircle className="w-4 h-4" /> },
    { id: 'balances', label: 'Balances', icon: <DollarSign className="w-4 h-4" /> },
    { id: 'settle',   label: 'Settle',   icon: <ArrowRightLeft className="w-4 h-4" /> },
    { id: 'feed',     label: 'Feed',     icon: <Activity className="w-4 h-4" /> },
  ] as const;

  const inputCls = "w-full px-3 py-2.5 rounded-lg text-white placeholder-slate-500 focus:outline-none text-sm transition-colors"
    + " bg-white/5 border border-white/10 focus:border-indigo-500";

  const btnCls = (color: string) =>
    `w-full py-2.5 rounded-xl font-semibold text-sm transition-all hover:shadow-lg ${color}`;

  const cardCls = "p-5 rounded-xl space-y-3 bg-white/[0.03] border border-white/[0.07]";

  return (
    <div className="min-h-screen text-slate-100" style={{ background: 'linear-gradient(135deg,#0B0F1A 0%,#111827 60%,#0D1321 100%)' }}>

      {/* Ambient glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="absolute top-[-5%] left-1/4 w-[500px] h-[500px] bg-indigo-700/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-[400px] h-[400px] bg-violet-700/10 rounded-full blur-3xl" />
      </div>

      <TxBadge />

      {/* Toasts */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 max-w-xs">
        {toasts.map(t => (
          <div key={t.id}
            className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center gap-2 shadow-xl
              ${t.type === 'success' ? 'bg-emerald-900/80 border-emerald-500/30 text-emerald-200'
                : t.type === 'error'  ? 'bg-red-900/80 border-red-500/30 text-red-200'
                : 'bg-slate-800/80 border-slate-600/30 text-slate-200'}`}
            style={{ backdropFilter: 'blur(10px)' }}>
            {t.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" />
              : t.type === 'error' ? <XCircle className="w-4 h-4 shrink-0" />
              : <Zap className="w-4 h-4 shrink-0" />}
            {t.message}
          </div>
        ))}
      </div>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="z-10 relative border-b border-white/5"
        style={{ background: 'rgba(11,15,26,0.85)', backdropFilter: 'blur(14px)' }}>
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/30"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              <Zap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white leading-tight">
                SplitPay <span className="text-indigo-400">Live</span>
              </h1>
              <p className="text-[11px] text-slate-500">Real-Time Expense Splitter · Stellar Testnet</p>
            </div>
          </div>

          {!address ? (
            <button id="btn-connect-wallet" onClick={connect}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all hover:shadow-lg hover:shadow-indigo-500/25 hover:bg-indigo-500"
              style={{ background: 'linear-gradient(135deg,#6366f1,#7c3aed)' }}>
              <Wallet className="w-4 h-4" /> Connect Wallet
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div className="px-3 py-1.5 rounded-lg text-xs font-mono text-slate-300 border border-white/10 bg-white/5">
                {shortAddr(address)}
              </div>
              <button id="btn-disconnect-wallet" onClick={disconnect}
                className="p-2 rounded-lg transition-all text-slate-400 hover:text-red-400 hover:bg-white/5">
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ── Main ───────────────────────────────────────────────────────────── */}
      <main className="relative z-10 max-w-5xl mx-auto px-6 py-8">

        {!address ? (
          /* Landing */
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center gap-8">
            <div className="w-20 h-20 rounded-2xl flex items-center justify-center shadow-2xl shadow-indigo-500/30"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
              <ArrowRightLeft className="w-10 h-10 text-white" />
            </div>
            <div>
              <h2 className="text-4xl font-extrabold bg-clip-text text-transparent"
                style={{ backgroundImage: 'linear-gradient(to right, #fff, #94a3b8)' }}>
                Split expenses on-chain
              </h2>
              <p className="mt-3 text-slate-400 max-w-md mx-auto text-base">
                Create groups, add shared expenses, and settle payments via Stellar smart contracts — in real time.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center max-w-xl">
              {[
                { icon: '🔗', title: 'Multi-Wallet', desc: 'Freighter, Albedo & more' },
                { icon: '📡', title: 'Real-Time', desc: 'Live event feed' },
                { icon: '⛓️', title: 'On-Chain', desc: 'Soroban smart contract' },
              ].map(f => (
                <div key={f.title} className={cardCls + ' bg-white/[0.04]'}>
                  <div className="text-2xl">{f.icon}</div>
                  <div className="text-sm font-semibold text-white">{f.title}</div>
                  <div className="text-xs text-slate-500">{f.desc}</div>
                </div>
              ))}
            </div>

            <button id="btn-connect-wallet-hero" onClick={connect}
              className="flex items-center gap-2 px-7 py-3 rounded-xl font-semibold text-lg transition-all hover:shadow-xl hover:shadow-indigo-500/30 hover:scale-105"
              style={{ background: 'linear-gradient(135deg,#6366f1,#7c3aed)' }}>
              <Wallet className="w-5 h-5" /> Connect Wallet to Begin
            </button>
          </div>
        ) : (
          /* App */
          <div className="space-y-5">

            {/* Active group banner */}
            {groupId !== null && (
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl border"
                style={{ background: 'rgba(99,102,241,0.08)', borderColor: 'rgba(99,102,241,0.25)' }}>
                <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                <span className="text-sm text-indigo-300">
                  Active Group: <strong className="text-white">#{groupId}</strong>
                </span>
                <span className="ml-auto text-xs text-slate-500">
                  {members.length} member{members.length !== 1 ? 's' : ''}
                </span>
              </div>
            )}

            {/* Tabs */}
            <div className="flex gap-1 bg-white/5 rounded-xl p-1 overflow-x-auto">
              {tabs.map(t => (
                <button key={t.id} onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all
                    ${activeTab === t.id
                      ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>
                  {t.icon}{t.label}
                </button>
              ))}
            </div>

            {/* Panel */}
            <div className="rounded-2xl p-6" style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)' }}>

              {/* ── GROUP ── */}
              {activeTab === 'group' && (
                <div className="space-y-6">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Users className="w-5 h-5 text-indigo-400" /> Group Management
                  </h2>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className={cardCls}>
                      <h3 className="font-semibold text-white">Create New Group</h3>
                      <p className="text-xs text-slate-400">Start a new expense group. You become the creator and first member.</p>
                      <button id="btn-create-group" onClick={handleCreateGroup} className={btnCls('bg-indigo-600 hover:bg-indigo-500')}>
                        Create Group
                      </button>
                    </div>
                    <div className={cardCls}>
                      <h3 className="font-semibold text-white">Join Existing Group</h3>
                      <input id="input-group-id" type="number" placeholder="Enter Group ID"
                        value={joinGroupIdInput} onChange={e => setJoinGroupIdInput(e.target.value)}
                        className={inputCls} />
                      <button id="btn-join-group" onClick={handleJoinGroup} className={btnCls('bg-violet-600 hover:bg-violet-500')}>
                        Join Group
                      </button>
                    </div>
                  </div>

                  {members.length > 0 && (
                    <div>
                      <h3 className="font-semibold text-white mb-3">Members</h3>
                      <div className="space-y-2">
                        {members.map((m, i) => (
                          <div key={i} className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-white/[0.04]">
                            <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold"
                              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                              {i + 1}
                            </div>
                            <span className="font-mono text-xs text-slate-300 truncate">{m}</span>
                            {m === address && <span className="ml-auto text-xs text-indigo-400 font-semibold shrink-0">You</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── EXPENSE ── */}
              {activeTab === 'expense' && (
                <div className="space-y-5">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <PlusCircle className="w-5 h-5 text-emerald-400" /> Add Expense
                  </h2>
                  {groupId === null && (
                    <div className="px-4 py-3 rounded-lg border border-yellow-500/20 bg-yellow-500/10 text-yellow-300 text-sm">
                      ⚠️ Please join or create a group first.
                    </div>
                  )}
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">Amount (XLM)</label>
                      <input id="input-expense-amount" type="number" placeholder="e.g. 10.5"
                        value={expAmount} onChange={e => setExpAmount(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">
                        Split Among (comma-separated addresses — blank = just you)
                      </label>
                      <textarea id="input-expense-participants" rows={3}
                        placeholder="GABC... (Enter valid Stellar addresses, comma separated)"
                        value={expParticipants} onChange={e => setExpParticipants(e.target.value)}
                        className={inputCls + ' resize-none font-mono'} />
                    </div>
                    <button id="btn-add-expense" onClick={handleAddExpense}
                      className={btnCls('bg-emerald-600 hover:bg-emerald-500 hover:shadow-emerald-500/25')}>
                      Add Expense
                    </button>
                  </div>
                </div>
              )}

              {/* ── BALANCES ── */}
              {activeTab === 'balances' && (
                <div className="space-y-5">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <DollarSign className="w-5 h-5 text-yellow-400" /> Balance Summary
                  </h2>
                  {Object.keys(balances).length === 0 ? (
                    <div className="text-center text-slate-500 py-12">No balances yet. Add an expense to get started.</div>
                  ) : (
                    <div className="space-y-2">
                      {Object.entries(balances).map(([addr, bal]) => {
                        const xlm = Number(bal) / 1e7;
                        return (
                          <div key={addr} className="flex items-center gap-4 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                            <div className="flex-1 min-w-0">
                              <div className="font-mono text-xs text-slate-400 truncate">{addr}</div>
                              {addr === address && <div className="text-xs text-indigo-400 font-semibold mt-0.5">You</div>}
                            </div>
                            <div className={`font-bold text-base shrink-0 ${xlm > 0 ? 'text-emerald-400' : xlm < 0 ? 'text-red-400' : 'text-slate-400'}`}>
                              {xlm > 0 ? '+' : ''}{xlm.toFixed(4)} XLM
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {address && balances[address] !== undefined && (
                    <div className="px-5 py-4 rounded-xl border"
                      style={{ background: 'linear-gradient(135deg,rgba(99,102,241,0.12),rgba(139,92,246,0.12))', borderColor: 'rgba(99,102,241,0.3)' }}>
                      <div className="text-sm text-slate-300">Your net balance</div>
                      <div className={`text-2xl font-bold mt-1 ${Number(balances[address]) / 1e7 >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {(Number(balances[address]) / 1e7).toFixed(4)} XLM
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {Number(balances[address]) > 0 ? '✅ You are owed this amount'
                          : Number(balances[address]) < 0 ? '⚠️ You owe this amount'
                          : '✨ All settled!'}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── SETTLE ── */}
              {activeTab === 'settle' && (
                <div className="space-y-5">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <ArrowRightLeft className="w-5 h-5 text-blue-400" /> Settle Payment
                  </h2>
                  {groupId === null && (
                    <div className="px-4 py-3 rounded-lg border border-yellow-500/20 bg-yellow-500/10 text-yellow-300 text-sm">
                      ⚠️ Please join or create a group first.
                    </div>
                  )}
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">Pay To (Stellar address)</label>
                      <input id="input-settle-to" type="text" placeholder="GABC…"
                        value={settleToAddr} onChange={e => setSettleToAddr(e.target.value)}
                        className={inputCls + ' font-mono'} />
                    </div>

                    {members.filter(m => m !== address).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        <span className="text-xs text-slate-500 self-center">Quick-fill:</span>
                        {members.filter(m => m !== address).map(m => (
                          <button key={m} onClick={() => setSettleToAddr(m)}
                            className="px-3 py-1 text-xs font-mono bg-white/5 hover:bg-indigo-600/30 border border-white/10 rounded-lg transition-all">
                            {shortAddr(m)}
                          </button>
                        ))}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs text-slate-400 mb-1.5">Amount (XLM)</label>
                      <input id="input-settle-amount" type="number" placeholder="e.g. 5"
                        value={settleAmount} onChange={e => setSettleAmount(e.target.value)}
                        className={inputCls} />
                    </div>
                    <button id="btn-settle" onClick={handleSettle}
                      className={btnCls('bg-blue-600 hover:bg-blue-500 hover:shadow-blue-500/25')}>
                      Settle Payment
                    </button>
                  </div>
                </div>
              )}

              {/* ── FEED ── */}
              {activeTab === 'feed' && (
                <div className="space-y-4">
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Activity className="w-5 h-5 text-pink-400" /> Live Activity Feed
                    <span className="ml-auto w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  </h2>
                  {activity.length === 0 ? (
                    <div className="text-center text-slate-500 py-12">
                      No activity yet — start interacting with the contract!
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activity.map(item => {
                        const icons: Record<ActivityItem['type'], string> = {
                          group: '🏠', expense: '💸', settle: '✅', join: '👋',
                        };
                        return (
                          <div key={item.id} className="flex gap-3 items-start px-4 py-3 rounded-xl bg-white/[0.04]">
                            <span className="text-xl shrink-0">{icons[item.type]}</span>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm text-slate-200">{item.message}</div>
                              {item.txHash && (
                                <a href={`https://stellar.expert/explorer/testnet/tx/${item.txHash}`}
                                  target="_blank" rel="noreferrer"
                                  className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5 mt-0.5">
                                  View on Explorer <ChevronRight className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                            <span className="text-xs text-slate-600 shrink-0">{item.time}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="relative z-10 border-t border-white/5 mt-10 py-4 text-center text-xs text-slate-600">
        SplitPay Live · Stellar Testnet · Contract:{' '}
        <span className="font-mono text-slate-500">CDM3HMVQ…EEXP</span>
      </footer>
    </div>
  );
};

export default App;

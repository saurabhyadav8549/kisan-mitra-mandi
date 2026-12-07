'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Lock,
  LogOut,
  RefreshCw,
  CheckCircle2,
  XCircle,
  MessageCircle,
  IndianRupee,
  Users,
  Sprout,
  ClipboardList,
  History,
  Plus,
  ArrowLeft,
} from 'lucide-react';
import {
  acceptAndScheduleRequest,
  addNewVariety,
  adminLogin,
  adminLogout,
  cancelFarmerRequest,
  getAdminDashboardData,
  markPickedUpAndPaid,
  updateVarietyRate,
} from '@/actions/adminActions';
import { formatDateIN, formatINR, getStatusVisual } from '@/lib/formatters';
import type {
  AdminDashboardData,
  FarmerRequestWithDetails,
  PaymentMethod,
  RiceCategory,
} from '@/types/database';

type AdminTab = 'present' | 'past' | 'payments' | 'rates' | 'farmers';

export default function AdminDashboardClient({
  initialAuthed,
  initialData,
}: {
  initialAuthed: boolean;
  initialData: AdminDashboardData | null;
}) {
  const [isAuthed, setIsAuthed] = useState(initialAuthed);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [data, setData] = useState<AdminDashboardData | null>(initialData);
  const [activeTab, setActiveTab] = useState<AdminTab>('present');
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Schedule pickup inline state
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [pickupDate, setPickupDate] = useState('');
  const [pickupSlot, setPickupSlot] = useState('सुबह 9:00 AM - 12:00 PM');
  const [adminNote, setAdminNote] = useState('');

  // Mark paid inline state
  const [payReqId, setPayReqId] = useState<string | null>(null);
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [upiRef, setUpiRef] = useState('');

  // Past search
  const [pastSearch, setPastSearch] = useState('');

  // Rate edits map
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});

  // Add new variety form
  const [newName, setNewName] = useState('');
  const [newLocal, setNewLocal] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newCat, setNewCat] = useState<RiceCategory>('Daily Use');
  const [newRate, setNewRate] = useState('');

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  async function refreshAll() {
    setRefreshing(true);
    const res = await getAdminDashboardData();
    setRefreshing(false);
    if (res.ok && res.data) {
      setData(res.data);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    const res = await adminLogin(password);
    setLoggingIn(false);

    if (!res.ok) {
      setLoginError(res.error || 'Login failed');
      return;
    }

    setIsAuthed(true);
    setPassword('');
    await refreshAll();
  }

  async function handleLogout() {
    await adminLogout();
    setIsAuthed(false);
    setData(null);
  }

  function buildWhatsAppUrl(req: FarmerRequestWithDetails): string {
    const phone = req.farmer?.phone || '';
    const msg =
      'नमस्ते ' +
      (req.farmer?.full_name || 'किसान भाई') +
      ' जी, आपकी Kisan Mitra Mandi रिक्वेस्ट (' +
      req.request_code +
      ') कन्फर्म हो गई है। वैरायटी: ' +
      req.variety_name_snapshot +
      ', मात्रा: ' +
      req.quantity_kg +
      ' kg, दर: Rs.' +
      req.offered_rate +
      '/kg। हमारी टीम ' +
      formatDateIN(req.pickup_date) +
      ' (' +
      (req.pickup_slot || 'सुबह') +
      ') को आपके लोकेशन से चावल उठाएगी और ' +
      req.payment_mode +
      ' से पेमेंट करेगी।';
    return 'https://wa.me/91' + phone + '?text=' + encodeURIComponent(msg);
  }

  async function handleConfirmSchedule(requestId: string) {
    const res = await acceptAndScheduleRequest({
      requestId,
      pickupDate,
      pickupSlot,
      adminNote,
    });
    if (res.ok) {
      setScheduleId(null);
      setAdminNote('');
      showToast('पिकअप डेट और समय सेव हो गया!');
      await refreshAll();
    } else {
      showToast(res.error || 'Error');
    }
  }

  async function handleConfirmPayment(req: FarmerRequestWithDetails) {
    const res = await markPickedUpAndPaid({
      requestId: req.id,
      farmerId: req.farmer_id,
      paidAmount: Number(paidAmount),
      paymentMethod,
      upiRef,
    });
    if (res.ok) {
      setPayReqId(null);
      setUpiRef('');
      showToast('ऑर्डर पूरा और पेमेंट रिकॉर्ड सेव हो गया!');
      await refreshAll();
    } else {
      showToast(res.error || 'Error');
    }
  }

  async function handleCancel(requestId: string) {
    const res = await cancelFarmerRequest(requestId);
    if (res.ok) {
      showToast('रिक्वेस्ट रद्द कर दी गई।');
      await refreshAll();
    }
  }

  async function handleSaveRate(varietyId: string, currentRate: number, isActive: boolean) {
    const draft = rateDrafts[varietyId];
    const nextRate = draft !== undefined && draft !== '' ? Number(draft) : currentRate;
    const res = await updateVarietyRate({ id: varietyId, ratePerKg: nextRate, isActive });
    if (res.ok) {
      showToast('लाइव रेट तुरंत अपडेट हो गया!');
      await refreshAll();
    } else {
      showToast(res.error || 'Rate update error');
    }
  }

  async function handleAddVariety(e: React.FormEvent) {
    e.preventDefault();
    const res = await addNewVariety({
      nameEn: newName,
      localNames: newLocal,
      region: newRegion,
      category: newCat,
      ratePerKg: Number(newRate),
    });
    if (res.ok) {
      setNewName('');
      setNewLocal('');
      setNewRegion('');
      setNewRate('');
      showToast('नई चावल वैरायटी जुड़ गई!');
      await refreshAll();
    } else {
      showToast(res.error || 'Error');
    }
  }

  const presentRequests = useMemo(
    () => (data?.requests || []).filter((r) => r.status === 'pending' || r.status === 'accepted'),
    [data]
  );

  const pastRequests = useMemo(() => {
    const q = pastSearch.trim().toLowerCase();
    return (data?.requests || [])
      .filter((r) => r.status === 'picked_up' || r.status === 'cancelled')
      .filter((r) => {
        if (!q) return true;
        return (
          r.request_code.toLowerCase().includes(q) ||
          r.variety_name_snapshot.toLowerCase().includes(q) ||
          (r.farmer?.full_name || '').toLowerCase().includes(q) ||
          (r.farmer?.phone || '').includes(q)
        );
      });
  }, [data, pastSearch]);

  const stats = useMemo(() => {
    const payments = data?.payments || [];
    const totalPaid = payments.reduce((sum, p) => sum + p.paid_amount, 0);
    const totalCash = payments
      .filter((p) => p.payment_method === 'Cash')
      .reduce((sum, p) => sum + p.paid_amount, 0);
    const totalOnline = totalPaid - totalCash;
    const totalKg = (data?.requests || [])
      .filter((r) => r.status === 'picked_up')
      .reduce((sum, r) => sum + r.quantity_kg, 0);
    const pendingCount = (data?.requests || []).filter((r) => r.status === 'pending').length;
    const scheduledCount = (data?.requests || []).filter((r) => r.status === 'accepted').length;
    return { totalPaid, totalCash, totalOnline, totalKg, pendingCount, scheduledCount };
  }, [data]);

  // ================= LOCKED LOGIN SCREEN =================
  if (!isAuthed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-950 via-emerald-900 to-green-800 p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
        >
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
              <Lock className="h-7 w-7" />
            </div>
            <h1 className="mt-3 text-xl font-extrabold text-emerald-950">
              एडमिन पैनल लॉगिन
            </h1>
            <p className="text-xs text-slate-600">Kisan Mitra Mandi — सुरक्षित डैशबोर्ड</p>
          </div>

          {loginError && (
            <div className="rounded-xl bg-rose-50 p-3 text-center text-xs font-bold text-rose-700">
              {loginError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-emerald-900">
              Admin Password / PIN
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="अपना एडमिन पासवर्ड डालें"
              className="w-full rounded-xl border border-emerald-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-700"
            />
          </div>

          <button
            type="submit"
            disabled={loggingIn}
            className="w-full rounded-xl bg-emerald-700 py-3 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {loggingIn ? 'जाँच हो रही है...' : 'अनलॉक करें 🔓'}
          </button>

          <Link
            href="/"
            className="flex items-center justify-center gap-1 pt-2 text-xs font-bold text-emerald-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            किसान ऐप पर वापस जाएं
          </Link>
        </form>
      </div>
    );
  }

  // ================= AUTHENTICATED DASHBOARD =================
  return (
    <div className="min-h-screen pb-16">
      <header className="bg-emerald-950 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🌾</span>
            <div>
              <h1 className="text-lg font-extrabold">किसान मित्र मंडी — Admin Panel</h1>
              <p className="text-xs text-emerald-300">Live Procurement, Rates & Payment Ledger</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20"
            >
              किसान ऐप देखें
            </Link>
            <button
              type="button"
              onClick={refreshAll}
              disabled={refreshing}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold hover:bg-emerald-600"
            >
              <RefreshCw className={'h-3.5 w-3.5 ' + (refreshing ? 'animate-spin' : '')} />
              रिफ्रेश
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold hover:bg-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              लॉक करें
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-5 space-y-5">
        {toast && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900 shadow-sm">
            ✅ {toast}
          </div>
        )}

        {/* KPI CARDS */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold text-amber-700">पेंडिंग रिक्वेस्ट</p>
            <p className="mt-1 text-2xl font-black text-emerald-950">{stats.pendingCount}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold text-emerald-700">पिकअप तय (Scheduled)</p>
            <p className="mt-1 text-2xl font-black text-emerald-950">{stats.scheduledCount}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold text-emerald-700">कुल खरीद (क्विंटल)</p>
            <p className="mt-1 text-2xl font-black text-emerald-950">
              {(stats.totalKg / 100).toFixed(2)} Q
            </p>
          </div>
          <div className="rounded-2xl border border-green-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold text-green-700">कुल पेमेंट (Paid)</p>
            <p className="mt-1 text-xl font-black text-green-800">{formatINR(stats.totalPaid)}</p>
          </div>
        </div>

        {/* TABS */}
        <div className="flex flex-wrap gap-2 rounded-2xl border border-emerald-100 bg-white p-2 shadow-sm">
          {(
            [
              { key: 'present', label: 'चालू ऑर्डर (' + presentRequests.length + ')', icon: ClipboardList },
              { key: 'past', label: 'पुराने ऑर्डर', icon: History },
              { key: 'payments', label: 'पेमेंट हिसाब', icon: IndianRupee },
              { key: 'rates', label: 'रेट मैनेजर (' + (data?.varieties.length || 0) + ')', icon: Sprout },
              { key: 'farmers', label: 'किसान लिस्ट (' + (data?.farmers.length || 0) + ')', icon: Users },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={
                  'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ' +
                  (activeTab === t.key
                    ? 'bg-emerald-800 text-white'
                    : 'text-emerald-900 hover:bg-emerald-50')
                }
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* ================= PRESENT ORDERS ================= */}
        {activeTab === 'present' && (
          <div className="space-y-3">
            {presentRequests.length === 0 ? (
              <div className="rounded-2xl border border-emerald-100 bg-white p-10 text-center text-sm text-slate-600">
                अभी कोई पेंडिंग या शेड्यूल्ड ऑर्डर नहीं है।
              </div>
            ) : (
              presentRequests.map((req) => {
                const st = getStatusVisual(req.status);
                return (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-500">{req.request_code}</span>
                          <span className={'rounded-full border px-2.5 py-0.5 text-[11px] font-bold ' + st.badgeClass}>
                            {st.labelHi}
                          </span>
                        </div>
                        <h3 className="mt-1 text-base font-extrabold text-emerald-950">
                          🌾 {req.variety_name_snapshot} — {req.quantity_kg} kg ({(req.quantity_kg / 100).toFixed(2)} Q)
                        </h3>
                        <p className="text-xs font-semibold text-slate-700">
                          किसान: {req.farmer?.full_name} • 📞 {req.farmer?.phone} • 📍 {req.farmer?.village_address}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          माध्यम: {req.payment_mode}
                          {req.farmer?.upi_id ? ' (' + req.farmer.upi_id + ')' : ''} • दर: {formatINR(req.offered_rate)}/kg
                        </p>
                        {req.pickup_date && (
                          <p className="mt-1 text-xs font-bold text-emerald-800">
                            🚚 पिकअप तय: {formatDateIN(req.pickup_date)} ({req.pickup_slot})
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <div className="text-lg font-black text-emerald-800">
                          {formatINR(req.total_amount)}
                        </div>
                        <div className="mt-2 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleId(req.id);
                              setPickupDate(req.pickup_date || new Date().toISOString().slice(0, 10));
                              setPickupSlot(req.pickup_slot || 'सुबह 9:00 AM - 12:00 PM');
                              setAdminNote(req.admin_note || '');
                            }}
                            className="rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                          >
                            {req.status === 'pending' ? 'Accept & Date दें' : 'Date बदलें'}
                          </button>

                          {req.status === 'accepted' && (
                            <>
                              <a
                                href={buildWhatsAppUrl(req)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-xl bg-green-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-700"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                WhatsApp
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayReqId(req.id);
                                  setPaidAmount(String(req.total_amount));
                                  setPaymentMethod(req.payment_mode);
                                  setUpiRef('');
                                }}
                                className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-400"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Picked & Paid
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCancel(req.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            रद्द
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Inline Schedule Box */}
                    {scheduleId === req.id && (
                      <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 sm:grid-cols-4">
                        <input
                          type="date"
                          value={pickupDate}
                          onChange={(e) => setPickupDate(e.target.value)}
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <select
                          value={pickupSlot}
                          onChange={(e) => setPickupSlot(e.target.value)}
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <option>सुबह 8:00 AM - 11:00 AM</option>
                          <option>सुबह 9:00 AM - 12:00 PM</option>
                          <option>दोपहर 12:00 PM - 3:00 PM</option>
                          <option>शाम 3:00 PM - 6:00 PM</option>
                        </select>
                        <input
                          type="text"
                          value={adminNote}
                          onChange={(e) => setAdminNote(e.target.value)}
                          placeholder="नोट (Optional)"
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleConfirmSchedule(req.id)}
                            className="flex-1 rounded-lg bg-emerald-800 py-1.5 text-xs font-bold text-white"
                          >
                            सेव करें
                          </button>
                          <button
                            type="button"
                            onClick={() => setScheduleId(null)}
                            className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600"
                          >
                            बंद
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Payment Box */}
                    {payReqId === req.id && (
                      <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 sm:grid-cols-4">
                        <input
                          type="number"
                          value={paidAmount}
                          onChange={(e) => setPaidAmount(e.target.value)}
                          placeholder="कुल पेमेंट (Rs)"
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                        />
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <option value="Cash">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                        <input
                          type="text"
                          value={upiRef}
                          onChange={(e) => setUpiRef(e.target.value)}
                          placeholder="UPI Ref / UTR (Optional)"
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleConfirmPayment(req)}
                            className="flex-1 rounded-lg bg-green-700 py-1.5 text-xs font-bold text-white"
                          >
                            पेमेंट सेव
                          </button>
                          <button
                            type="button"
                            onClick={() => setPayReqId(null)}
                            className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600"
                          >
                            बंद
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ================= PAST ORDERS ================= */}
        {activeTab === 'past' && (
          <div className="space-y-3">
            <input
              type="text"
              value={pastSearch}
              onChange={(e) => setPastSearch(e.target.value)}
              placeholder="किसान का नाम, मोबाइल नंबर, या ऑर्डर कोड खोजें..."
              className="w-full rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-700"
            />
            {pastRequests.length === 0 ? (
              <div className="rounded-2xl border border-emerald-100 bg-white p-8 text-center text-sm text-slate-600">
                कोई पुराना ऑर्डर नहीं मिला।
              </div>
            ) : (
              pastRequests.map((req) => {
                const st = getStatusVisual(req.status);
                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"
                  >
                    <div>
                      <span className="text-xs font-bold text-slate-500">
                        {req.request_code} • {formatDateIN(req.created_at)}
                      </span>
                      <p className="text-sm font-extrabold text-emerald-950">
                        {req.variety_name_snapshot} ({req.quantity_kg} kg) — {req.farmer?.full_name} ({req.farmer?.phone})
                      </p>
                      {req.payment && (
                        <p className="text-xs font-semibold text-green-700">
                          Paid: {formatINR(req.payment.paid_amount)} via {req.payment.payment_method}
                          {req.payment.upi_ref ? ' • Ref: ' + req.payment.upi_ref : ''}
                        </p>
                      )}
                    </div>
                    <span className={'rounded-full border px-2.5 py-0.5 text-xs font-bold ' + st.badgeClass}>
                      {st.labelHi}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ================= PAYMENT LEDGER ================= */}
        {activeTab === 'payments' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-green-200 bg-green-50 p-4">
                <p className="text-xs font-bold text-green-800">कुल पेमेंट</p>
                <p className="text-xl font-black text-green-950">{formatINR(stats.totalPaid)}</p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-bold text-amber-800">Cash पेमेंट</p>
                <p className="text-xl font-black text-amber-950">{formatINR(stats.totalCash)}</p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs font-bold text-emerald-800">UPI / Online पेमेंट</p>
                <p className="text-xl font-black text-emerald-950">{formatINR(stats.totalOnline)}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-emerald-100 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-emerald-50 text-emerald-900">
                  <tr>
                    <th className="p-3">तारीख</th>
                    <th className="p-3">कोड</th>
                    <th className="p-3">किसान</th>
                    <th className="p-3">चावल / वजन</th>
                    <th className="p-3">माध्यम / Ref</th>
                    <th className="p-3 text-right">राशि</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-50">
                  {(data?.payments || []).map((p) => (
                    <tr key={p.id}>
                      <td className="p-3">{formatDateIN(p.paid_at)}</td>
                      <td className="p-3 font-bold">{p.request_code}</td>
                      <td className="p-3">
                        {p.farmer_name} ({p.farmer_phone})
                      </td>
                      <td className="p-3">
                        {p.variety_name} ({p.quantity_kg} kg)
                      </td>
                      <td className="p-3">
                        {p.payment_method}
                        {p.upi_ref ? ' • ' + p.upi_ref : ''}
                      </td>
                      <td className="p-3 text-right font-extrabold text-green-800">
                        {formatINR(p.paid_amount)}
                      </td>
                    </tr>
                  ))}
                  {(data?.payments || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        अभी कोई पेमेंट रिकॉर्ड नहीं है।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================= RATE MANAGER ================= */}
        {activeTab === 'rates' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddVariety}
              className="grid grid-cols-1 gap-2.5 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:grid-cols-6"
            >
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="असली नाम (जैसे: Pusa 1121)"
                className="rounded-xl border border-emerald-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={newLocal}
                onChange={(e) => setNewLocal(e.target.value)}
                placeholder="गाँव का नाम"
                className="rounded-xl border border-emerald-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={newRegion}
                onChange={(e) => setNewRegion(e.target.value)}
                placeholder="क्षेत्र (UP/Bihar)"
                className="rounded-xl border border-emerald-200 px-3 py-2 text-xs"
              />
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as RiceCategory)}
                className="rounded-xl border border-emerald-200 px-3 py-2 text-xs"
              >
                <option value="Daily Use">Daily Use</option>
                <option value="Sugandhit Premium">Sugandhit Premium</option>
                <option value="Usna / Desi">Usna / Desi</option>
                <option value="Long Grain">Long Grain</option>
              </select>
              <input
                type="number"
                step="0.5"
                required
                value={newRate}
                onChange={(e) => setNewRate(e.target.value)}
                placeholder="रेट (Rs/kg)"
                className="rounded-xl border border-emerald-200 px-3 py-2 text-xs font-bold"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <Plus className="h-4 w-4" />
                जोड़ें
              </button>
            </form>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(data?.varieties || []).map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-100 bg-white p-3.5 shadow-sm"
                >
                  <div>
                    <p className="text-sm font-extrabold text-emerald-950">{v.name_en}</p>
                    <p className="text-[11px] text-slate-600">{v.local_names}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      defaultValue={v.rate_per_kg}
                      onChange={(e) =>
                        setRateDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                      }
                      className="w-20 rounded-lg border border-emerald-300 px-2 py-1.5 text-xs font-bold text-emerald-950"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveRate(v.id, v.rate_per_kg, v.is_active)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      सेव
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveRate(v.id, v.rate_per_kg, !v.is_active)}
                      className={
                        'rounded-lg px-2.5 py-1.5 text-[11px] font-bold ' +
                        (v.is_active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600')
                      }
                    >
                      {v.is_active ? 'चालू' : 'बंद'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= FARMERS LIST ================= */}
        {activeTab === 'farmers' && (
          <div className="overflow-x-auto rounded-2xl border border-emerald-100 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-emerald-50 text-emerald-900">
                <tr>
                  <th className="p-3">नाम</th>
                  <th className="p-3">मोबाइल</th>
                  <th className="p-3">गाँव / पता</th>
                  <th className="p-3">पेमेंट माध्यम</th>
                  <th className="p-3">जुड़ने की तारीख</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-50">
                {(data?.farmers || []).map((f) => (
                  <tr key={f.id}>
                    <td className="p-3 font-bold text-emerald-950">{f.full_name}</td>
                    <td className="p-3 font-bold text-emerald-700">{f.phone}</td>
                    <td className="p-3">{f.village_address}</td>
                    <td className="p-3">
                      {f.default_payment_mode}
                      {f.upi_id ? ' (' + f.upi_id + ')' : ''}
                    </td>
                    <td className="p-3">{formatDateIN(f.created_at)}</td>
                  </tr>
                ))}
                {(data?.farmers || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      अभी कोई किसान रजिस्टर नहीं हुआ है।
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

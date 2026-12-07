'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  MapPin,
  CheckCircle2,
  Clock,
  Phone,
  ShieldCheck,
  Sprout,
  Edit3,
  IndianRupee,
  RefreshCw,
  ArrowRight,
  PackageCheck,
} from 'lucide-react';
import { supabaseClient } from '@/lib/supabaseClient';
import {
  formatDateIN,
  formatINR,
  getCategoryVisual,
  getStatusVisual,
  isValidIndianPhone,
  normalizeIndianPhone,
} from '@/lib/formatters';
import {
  getFarmerOrdersByPhone,
  lookupFarmerByPhone,
  submitSellRequest,
  updateFarmerProfile,
} from '@/actions/farmerActions';
import type {
  FarmerProfile,
  FarmerRequestWithDetails,
  PaymentMode,
  RiceCategory,
  RiceVariety,
} from '@/types/database';

type TabKey = 'rates' | 'sell' | 'orders';

const CATEGORIES: Array<'All' | RiceCategory> = [
  'All',
  'Sugandhit Premium',
  'Daily Use',
  'Usna / Desi',
  'Long Grain',
];

export default function KisanAppClient({
  initialVarieties,
}: {
  initialVarieties: RiceVariety[];
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('rates');
  const [varieties, setVarieties] = useState<RiceVariety[]>(initialVarieties);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | RiceCategory>('All');
  const [livePulse, setLivePulse] = useState(false);

  // Farmer Profile & Sell Form State
  const [phone, setPhone] = useState('');
  const [savedProfile, setSavedProfile] = useState<FarmerProfile | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);

  const [fullName, setFullName] = useState('');
  const [villageAddress, setVillageAddress] = useState('');
  const [gpsCoords, setGpsCoords] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [upiId, setUpiId] = useState('');

  const [selectedVarietyId, setSelectedVarietyId] = useState<string>(
    initialVarieties[0]?.id || ''
  );
  const [qtyUnit, setQtyUnit] = useState<'kg' | 'quintal'>('quintal');
  const [qtyValue, setQtyValue] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // My Orders State
  const [ordersPhone, setOrdersPhone] = useState('');
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersFarmer, setOrdersFarmer] = useState<FarmerProfile | null>(null);
  const [ordersList, setOrdersList] = useState<FarmerRequestWithDetails[]>([]);
  const [ordersSubTab, setOrdersSubTab] = useState<'present' | 'past'>('present');

  // Restore last used phone from localStorage
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('kmm_farmer_phone');
      if (stored && isValidIndianPhone(stored)) {
        setPhone(stored);
        setOrdersPhone(stored);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Realtime Live Rate Sync from Supabase
  useEffect(() => {
    const channel = supabaseClient
      .channel('live-rice-varieties')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rice_varieties' },
        (payload) => {
          setLivePulse(true);
          setTimeout(() => setLivePulse(false), 1800);

          if (payload.eventType === 'INSERT') {
            const row = payload.new as Record<string, unknown>;
            if (Boolean(row.is_active)) {
              const item: RiceVariety = {
                id: String(row.id),
                name_en: String(row.name_en),
                local_names: String(row.local_names),
                region: String(row.region),
                category: row.category as RiceCategory,
                rate_per_kg: Number(row.rate_per_kg),
                is_active: true,
                sort_order: Number(row.sort_order),
                updated_at: String(row.updated_at),
              };
              setVarieties((prev) => [...prev, item].sort((a, b) => a.sort_order - b.sort_order));
            }
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as Record<string, unknown>;
            const id = String(row.id);
            const isActive = Boolean(row.is_active);
            setVarieties((prev) => {
              if (!isActive) return prev.filter((v) => v.id !== id);
              const exists = prev.some((v) => v.id === id);
              const updatedItem: RiceVariety = {
                id,
                name_en: String(row.name_en),
                local_names: String(row.local_names),
                region: String(row.region),
                category: row.category as RiceCategory,
                rate_per_kg: Number(row.rate_per_kg),
                is_active: true,
                sort_order: Number(row.sort_order),
                updated_at: String(row.updated_at),
              };
              if (!exists) return [...prev, updatedItem].sort((a, b) => a.sort_order - b.sort_order);
              return prev.map((v) => (v.id === id ? updatedItem : v));
            });
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Record<string, unknown>;
            const id = String(oldRow.id);
            setVarieties((prev) => prev.filter((v) => v.id !== id));
          }
        }
      )
      .subscribe();

    return () => {
      supabaseClient.removeChannel(channel);
    };
  }, []);

  // Auto-lookup farmer profile when 10 digits entered
  useEffect(() => {
    const clean = normalizeIndianPhone(phone);
    if (!isValidIndianPhone(clean)) {
      setSavedProfile(null);
      setIsEditingProfile(false);
      return;
    }

    let cancelled = false;
    setLookingUp(true);
    lookupFarmerByPhone(clean)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data) {
          setSavedProfile(res.data);
          setFullName(res.data.full_name);
          setVillageAddress(res.data.village_address);
          setGpsCoords(res.data.gps_coords || '');
          setPaymentMode(res.data.default_payment_mode);
          setUpiId(res.data.upi_id || '');
          setIsEditingProfile(false);
        } else {
          setSavedProfile(null);
          setIsEditingProfile(false);
        }
      })
      .finally(() => {
        if (!cancelled) setLookingUp(false);
      });

    return () => {
      cancelled = true;
    };
  }, [phone]);

  const filteredVarieties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return varieties.filter((v) => {
      const catMatch = selectedCategory === 'All' || v.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        v.name_en.toLowerCase().includes(q) ||
        v.local_names.toLowerCase().includes(q) ||
        v.region.toLowerCase().includes(q)
      );
    });
  }, [varieties, searchQuery, selectedCategory]);

  const selectedVariety = useMemo(
    () => varieties.find((v) => v.id === selectedVarietyId) || varieties[0] || null,
    [varieties, selectedVarietyId]
  );

  const computedKg = useMemo(() => {
    const num = Number(qtyValue);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return qtyUnit === 'quintal' ? num * 100 : num;
  }, [qtyValue, qtyUnit]);

  const estimatedTotal = useMemo(() => {
    if (!selectedVariety || computedKg <= 0) return 0;
    return computedKg * selectedVariety.rate_per_kg;
  }, [selectedVariety, computedKg]);

  const presentOrders = useMemo(
    () => ordersList.filter((o) => o.status === 'pending' || o.status === 'accepted'),
    [ordersList]
  );

  const pastOrders = useMemo(
    () => ordersList.filter((o) => o.status === 'picked_up' || o.status === 'cancelled'),
    [ordersList]
  );

  function handleSelectForSell(varietyId: string) {
    setSelectedVarietyId(varietyId);
    setFormMsg(null);
    setActiveTab('sell');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleDetectGPS() {
    if (!navigator.geolocation) {
      setFormMsg({ type: 'err', text: 'आपके फोन में GPS लोकेशन सपोर्ट नहीं है।' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = pos.coords.latitude.toFixed(5) + ', ' + pos.coords.longitude.toFixed(5);
        setGpsCoords(coords);
      },
      () => {
        setFormMsg({ type: 'err', text: 'लोकेशन परमिशन नहीं मिली, कृपया गाँव का पूरा पता लिखें।' });
      }
    );
  }

  async function handleSaveEditedProfile() {
    setFormMsg(null);
    const res = await updateFarmerProfile({
      phone,
      fullName,
      villageAddress,
      gpsCoords,
      defaultPaymentMode: paymentMode,
      upiId,
    });
    if (res.ok && res.data) {
      setSavedProfile(res.data);
      setIsEditingProfile(false);
      setFormMsg({ type: 'ok', text: 'आपकी किसान प्रोफाइल अपडेट हो गई है।' });
    } else {
      setFormMsg({ type: 'err', text: res.error || 'प्रोफाइल अपडेट नहीं हो सकी।' });
    }
  }

  async function handleSubmitSell(e: React.FormEvent) {
    e.preventDefault();
    setFormMsg(null);
    if (!selectedVariety) {
      setFormMsg({ type: 'err', text: 'कृपया चावल की वैरायटी चुनें।' });
      return;
    }

    setSubmitting(true);
    const res = await submitSellRequest({
      phone,
      fullName,
      villageAddress,
      gpsCoords,
      varietyId: selectedVariety.id,
      quantityKg: computedKg,
      paymentMode,
      upiId,
    });
    setSubmitting(false);

    if (!res.ok || !res.data) {
      setFormMsg({ type: 'err', text: res.error || 'रिक्वेस्ट नहीं भेजी जा सकी।' });
      return;
    }

    const cleanPhone = normalizeIndianPhone(phone);
    try {
      window.localStorage.setItem('kmm_farmer_phone', cleanPhone);
    } catch {
      // ignore
    }

    setSavedProfile(res.data.farmer);
    setOrdersPhone(cleanPhone);
    setQtyValue('');
    setFormMsg({
      type: 'ok',
      text:
        'बधाई हो! आपकी रिक्वेस्ट (' +
        res.data.requestCode +
        ') भेज दी गई है। हमारी टीम जल्द पिकअप की तारीख और समय कन्फर्म करेगी।',
    });
  }

  async function loadMyOrders(targetPhone?: string) {
    const ph = normalizeIndianPhone(targetPhone ?? ordersPhone);
    if (!isValidIndianPhone(ph)) {
      setOrdersError('कृपया सही 10 अंकों का मोबाइल नंबर डालें।');
      return;
    }
    setOrdersError(null);
    setOrdersLoading(true);
    const res = await getFarmerOrdersByPhone(ph);
    setOrdersLoading(false);

    if (!res.ok || !res.data) {
      setOrdersError(res.error || 'ऑर्डर लोड नहीं हो सके।');
      return;
    }
    try {
      window.localStorage.setItem('kmm_farmer_phone', ph);
    } catch {
      // ignore
    }
    setOrdersFarmer(res.data.farmer);
    setOrdersList(res.data.orders);
  }

  function handleSwitchToOrders() {
    setActiveTab('orders');
    const ph = normalizeIndianPhone(ordersPhone || phone);
    if (isValidIndianPhone(ph)) {
      setOrdersPhone(ph);
      void loadMyOrders(ph);
    }
  }

  return (
    <div className="min-h-screen pb-16">
      {/* HARIYAALI HERO HEADER */}
      <header className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-green-700 text-white shadow-lg">
        <div className="mx-auto max-w-5xl px-4 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-2xl ring-2 ring-amber-300/60">
                🌾
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                  किसान मित्र मंडी
                </h1>
                <p className="text-xs text-emerald-100 sm:text-sm">
                  Kisan Mitra Mandi • सीधा किसान से खरीद, सीधा पेमेंट
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ' +
                  (livePulse
                    ? 'bg-amber-400 text-emerald-950'
                    : 'bg-emerald-950/50 text-emerald-100 ring-1 ring-emerald-400/40')
                }
              >
                <span className="h-2 w-2 rounded-full bg-lime-400 animate-pulse" />
                लाइव मंडी भाव
              </span>
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                एडमिन
              </Link>
            </div>
          </div>

          {/* NAVIGATION TABS */}
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-emerald-950/35 p-1.5 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => setActiveTab('rates')}
              className={
                'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition sm:text-sm ' +
                (activeTab === 'rates'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-emerald-100 hover:bg-white/10')
              }
            >
              <Sprout className="h-4 w-4" />
              आज के भाव
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sell')}
              className={
                'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition sm:text-sm ' +
                (activeTab === 'sell'
                  ? 'bg-amber-400 text-emerald-950 shadow-sm'
                  : 'text-emerald-100 hover:bg-white/10')
              }
            >
              <IndianRupee className="h-4 w-4" />
              चावल बेचें
            </button>
            <button
              type="button"
              onClick={handleSwitchToOrders}
              className={
                'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition sm:text-sm ' +
                (activeTab === 'orders'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-emerald-100 hover:bg-white/10')
              }
            >
              <PackageCheck className="h-4 w-4" />
              मेरी रिक्वेस्ट
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6">
        {/* ================= TAB 1: LIVE RATES ================= */}
        {activeTab === 'rates' && (
          <section className="space-y-5">
            {/* Search & Category Filter */}
            <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="धान/चावल खोजें (जैसे: Adamchini, नाटी मंसूरी, सरजू 52, कतरनी...)"
                  className="w-full rounded-xl border border-emerald-200 bg-emerald-50/40 py-2.5 pl-10 pr-4 text-sm text-emerald-950 outline-none focus:border-emerald-600 focus:bg-white"
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={
                      'rounded-full px-3.5 py-1.5 text-xs font-semibold transition ' +
                      (selectedCategory === cat
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100')
                    }
                  >
                    {cat === 'All' ? 'सभी वैरायटी (' + varieties.length + ')' : cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Varieties Grid */}
            {filteredVarieties.length === 0 ? (
              <div className="rounded-2xl border border-emerald-100 bg-white p-10 text-center text-sm text-emerald-700">
                कोई वैरायटी नहीं मिली। कृपया दूसरा नाम सर्च करें।
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredVarieties.map((v) => {
                  const visual = getCategoryVisual(v.category);
                  const quintalRate = v.rate_per_kg * 100;
                  return (
                    <div
                      key={v.id}
                      className="flex flex-col justify-between rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={
                                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-lg ' +
                                visual.iconBgClass
                              }
                            >
                              {visual.sticker}
                            </div>
                            <div>
                              <h2 className="text-base font-extrabold text-emerald-950">
                                {v.name_en}
                              </h2>
                              <p className="text-xs font-medium text-emerald-700">{v.region}</p>
                            </div>
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                          <span className="font-semibold text-emerald-900">गाँव का नाम: </span>
                          {v.local_names}
                        </p>

                        <span
                          className={
                            'mt-2.5 inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ' +
                            visual.badgeClass
                          }
                        >
                          {v.category}
                        </span>
                      </div>

                      <div className="mt-4 flex items-end justify-between border-t border-emerald-50 pt-3">
                        <div>
                          <div className="text-xl font-black text-emerald-800">
                            {formatINR(v.rate_per_kg)}
                            <span className="text-xs font-semibold text-slate-500"> / kg</span>
                          </div>
                          <div className="text-xs font-semibold text-amber-700">
                            {formatINR(quintalRate)} / क्विंटल
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSelectForSell(v.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800"
                        >
                          बेचें
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ================= TAB 2: SELL FORM (1 MOBILE = 1 PROFILE) ================= */}
        {activeTab === 'sell' && (
          <section className="mx-auto max-w-2xl">
            <form
              onSubmit={handleSubmitSell}
              className="space-y-5 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6"
            >
              <div>
                <h2 className="text-lg font-extrabold text-emerald-950">
                  🌾 चावल बेचने की रिक्वेस्ट भेजें
                </h2>
                <p className="text-xs text-slate-600">
                  अपना 10 अंकों का मोबाइल नंबर डालें — एक बार सेव होने के बाद दोबारा नाम-पता नहीं भरना पड़ेगा।
                </p>
              </div>

              {formMsg && (
                <div
                  className={
                    'rounded-xl border p-3.5 text-sm font-semibold ' +
                    (formMsg.type === 'ok'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-rose-300 bg-rose-50 text-rose-800')
                  }
                >
                  {formMsg.text}
                </div>
              )}

              {/* Mobile Number Input */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-emerald-900">
                  मोबाइल नंबर (10 अंक) *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
                  <input
                    type="tel"
                    maxLength={10}
                    required
                    value={phone}
                    onChange={(e) => setPhone(normalizeIndianPhone(e.target.value))}
                    placeholder="उदाहरण: 9876543210"
                    className="w-full rounded-xl border border-emerald-200 bg-emerald-50/30 py-2.5 pl-10 pr-4 text-sm font-bold tracking-wider text-emerald-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </div>
                {lookingUp && (
                  <p className="mt-1 text-xs text-emerald-700">किसान प्रोफाइल खोजी जा रही है...</p>
                )}
              </div>

              {/* Saved Profile Card OR Registration Fields */}
              {savedProfile && !isEditingProfile ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        <CheckCircle2 className="h-3 w-3" />
                        किसान प्रोफाइल मिल गई
                      </span>
                      <p className="mt-2 text-sm font-extrabold text-emerald-950">
                        {savedProfile.full_name}
                      </p>
                      <p className="text-xs text-emerald-800">{savedProfile.village_address}</p>
                      {savedProfile.gps_coords && (
                        <p className="mt-0.5 text-[11px] text-emerald-700">
                          GPS: {savedProfile.gps_coords}
                        </p>
                      )}
                      <p className="mt-1 text-xs font-semibold text-amber-800">
                        पेमेंट माध्यम: {savedProfile.default_payment_mode}
                        {savedProfile.upi_id ? ' (' + savedProfile.upi_id + ')' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      बदलें
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 rounded-xl border border-emerald-100 bg-emerald-50/30 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-emerald-900">
                      {savedProfile ? 'प्रोफाइल अपडेट करें' : 'किसान जानकारी (सिर्फ पहली बार)'}
                    </p>
                    {savedProfile && (
                      <button
                        type="button"
                        onClick={handleSaveEditedProfile}
                        className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        प्रोफाइल सेव करें
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      किसान का पूरा नाम *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="जैसे: रामेश्वर यादव"
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      गाँव, ब्लॉक व जिला (पिकअप लोकेशन) *
                    </label>
                    <input
                      type="text"
                      required
                      value={villageAddress}
                      onChange={(e) => setVillageAddress(e.target.value)}
                      placeholder="जैसे: ग्राम खगवल, सकलडीहा, चंदौली"
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDetectGPS}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      मेरी GPS लोकेशन लें (Optional)
                    </button>
                    {gpsCoords && (
                      <span className="text-xs font-medium text-emerald-700">
                        सेव: {gpsCoords}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Variety Selection */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-emerald-900">
                  चावल की वैरायटी चुनें *
                </label>
                <select
                  value={selectedVarietyId}
                  onChange={(e) => setSelectedVarietyId(e.target.value)}
                  className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-emerald-950 outline-none focus:border-emerald-600"
                >
                  {varieties.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name_en} ({formatINR(v.rate_per_kg)}/kg) — {v.local_names}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quantity Input */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-bold text-emerald-900">
                    चावल की मात्रा (Quantity) *
                  </label>
                  <div className="inline-flex rounded-lg bg-emerald-100 p-0.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setQtyUnit('quintal')}
                      className={
                        'rounded-md px-2.5 py-1 ' +
                        (qtyUnit === 'quintal' ? 'bg-emerald-700 text-white' : 'text-emerald-900')
                      }
                    >
                      क्विंटल
                    </button>
                    <button
                      type="button"
                      onClick={() => setQtyUnit('kg')}
                      className={
                        'rounded-md px-2.5 py-1 ' +
                        (qtyUnit === 'kg' ? 'bg-emerald-700 text-white' : 'text-emerald-900')
                      }
                    >
                      किलो (Kg)
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={qtyValue}
                  onChange={(e) => setQtyValue(e.target.value)}
                  placeholder={qtyUnit === 'quintal' ? 'उदाहरण: 5 (क्विंटल)' : 'उदाहरण: 250 (किलो)'}
                  className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-sm font-bold outline-none focus:border-emerald-600"
                />
                {computedKg > 0 && selectedVariety && (
                  <div className="mt-2.5 flex items-center justify-between rounded-xl bg-amber-50 px-3.5 py-2.5 border border-amber-200">
                    <span className="text-xs font-semibold text-amber-900">
                      कुल वजन: {computedKg} kg × {formatINR(selectedVariety.rate_per_kg)}
                    </span>
                    <span className="text-base font-black text-emerald-900">
                      अनुमानित: {formatINR(estimatedTotal)}
                    </span>
                  </div>
                )}
              </div>

              {/* Payment Mode */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-emerald-900">
                  पेमेंट कैसे लेना चाहेंगे? *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('Cash')}
                    className={
                      'rounded-xl border py-2.5 text-xs font-bold transition ' +
                      (paymentMode === 'Cash'
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50')
                    }
                  >
                    💵 Cash (पिकअप पर नकद)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('UPI')}
                    className={
                      'rounded-xl border py-2.5 text-xs font-bold transition ' +
                      (paymentMode === 'UPI'
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50')
                    }
                  >
                    📱 UPI / ऑनलाइन पेमेंट
                  </button>
                </div>

                {paymentMode === 'UPI' && (
                  <input
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="अपनी UPI ID या PhonePe/GPay नंबर लिखें"
                    className="mt-2.5 w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-gradient-to-r from-emerald-700 to-green-600 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:from-emerald-800 hover:to-green-700 disabled:opacity-60"
              >
                {submitting ? 'भेजा जा रहा है...' : 'चावल बेचने की रिक्वेस्ट भेजें 🌾'}
              </button>
            </form>
          </section>
        )}

        {/* ================= TAB 3: MY ORDERS (PRESENT & PAST) ================= */}
        {activeTab === 'orders' && (
          <section className="mx-auto max-w-3xl space-y-5">
            <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
              <label className="mb-2 block text-xs font-bold text-emerald-900">
                अपना 10 अंकों का मोबाइल नंबर डालें (चालू और पुराने ऑर्डर देखें)
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  maxLength={10}
                  value={ordersPhone}
                  onChange={(e) => setOrdersPhone(normalizeIndianPhone(e.target.value))}
                  placeholder="9876543210"
                  className="flex-1 rounded-xl border border-emerald-200 bg-emerald-50/40 px-3.5 py-2.5 text-sm font-bold tracking-wider outline-none focus:border-emerald-600 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => loadMyOrders()}
                  disabled={ordersLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <RefreshCw className={'h-4 w-4 ' + (ordersLoading ? 'animate-spin' : '')} />
                  देखें
                </button>
              </div>
              {ordersError && <p className="mt-2 text-xs font-semibold text-rose-600">{ordersError}</p>}
            </div>

            {ordersFarmer && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                  <div>
                    <p className="text-sm font-extrabold text-emerald-950">
                      {ordersFarmer.full_name} ({ordersFarmer.phone})
                    </p>
                    <p className="text-xs text-emerald-800">{ordersFarmer.village_address}</p>
                  </div>
                  <div className="inline-flex rounded-xl bg-white p-1 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setOrdersSubTab('present')}
                      className={
                        'rounded-lg px-3 py-1.5 text-xs font-bold ' +
                        (ordersSubTab === 'present'
                          ? 'bg-emerald-700 text-white'
                          : 'text-emerald-900')
                      }
                    >
                      चालू रिक्वेस्ट ({presentOrders.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrdersSubTab('past')}
                      className={
                        'rounded-lg px-3 py-1.5 text-xs font-bold ' +
                        (ordersSubTab === 'past'
                          ? 'bg-emerald-700 text-white'
                          : 'text-emerald-900')
                      }
                    >
                      पुराने ऑर्डर ({pastOrders.length})
                    </button>
                  </div>
                </div>

                {(ordersSubTab === 'present' ? presentOrders : pastOrders).length === 0 ? (
                  <div className="rounded-2xl border border-emerald-100 bg-white p-8 text-center text-sm text-slate-600">
                    {ordersSubTab === 'present'
                      ? 'अभी कोई चालू रिक्वेस्ट नहीं है।'
                      : 'अभी कोई पुराना ऑर्डर नहीं है।'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(ordersSubTab === 'present' ? presentOrders : pastOrders).map((ord) => {
                      const st = getStatusVisual(ord.status);
                      return (
                        <div
                          key={ord.id}
                          className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-bold text-slate-500">
                                {ord.request_code} • {formatDateIN(ord.created_at)}
                              </span>
                              <h3 className="text-base font-extrabold text-emerald-950">
                                🌾 {ord.variety_name_snapshot}
                              </h3>
                              <p className="text-xs font-semibold text-slate-700">
                                वजन: {ord.quantity_kg} kg ({(ord.quantity_kg / 100).toFixed(2)} क्विंटल) • दर:{' '}
                                {formatINR(ord.offered_rate)}/kg
                              </p>
                            </div>
                            <div className="text-right">
                              <span
                                className={
                                  'inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ' +
                                  st.badgeClass
                                }
                              >
                                {st.labelHi}
                              </span>
                              <div className="mt-1 text-base font-black text-emerald-800">
                                {formatINR(ord.total_amount)}
                              </div>
                            </div>
                          </div>

                          {ord.status === 'accepted' && ord.pickup_date && (
                            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                              <Clock className="h-4 w-4 shrink-0 text-emerald-700" />
                              <span>
                                पिकअप तय: {formatDateIN(ord.pickup_date)} ({ord.pickup_slot || 'सुबह'})
                                {ord.admin_note ? ' • ' + ord.admin_note : ''}
                              </span>
                            </div>
                          )}

                          {ord.status === 'picked_up' && ord.payment && (
                            <div className="mt-3 rounded-xl border border-green-200 bg-green-50 p-3 text-xs font-bold text-green-900">
                              ✅ पेमेंट पूरा: {formatINR(ord.payment.paid_amount)} (
                              {ord.payment.payment_method})
                              {ord.payment.upi_ref ? ' • Ref: ' + ord.payment.upi_ref : ''} •{' '}
                              {formatDateIN(ord.payment.paid_at)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

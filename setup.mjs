import fs from 'node:fs';
import path from 'node:path';

const files = {
  'supabase_schema.sql': `-- =========================================================
-- KISAN MITRA MANDI - COMPLETE SUPABASE DATABASE SCHEMA
-- =========================================================

-- 1. RICE VARIETIES TABLE (Live Rates & 21 Varieties)
CREATE TABLE IF NOT EXISTS public.rice_varieties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_en TEXT NOT NULL,
  local_names TEXT NOT NULL,
  region TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Sugandhit Premium', 'Daily Use', 'Usna / Desi', 'Long Grain')),
  rate_per_kg NUMERIC(10,2) NOT NULL CHECK (rate_per_kg > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 100,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. FARMERS TABLE (1 Mobile Number = 1 Unique Account)
CREATE TABLE IF NOT EXISTS public.farmers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(10) NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),
  full_name TEXT NOT NULL,
  village_address TEXT NOT NULL,
  gps_coords TEXT,
  default_payment_mode TEXT NOT NULL DEFAULT 'Cash' CHECK (default_payment_mode IN ('Cash', 'UPI')),
  upi_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. FARMER REQUESTS TABLE (Present & Past Orders)
CREATE TABLE IF NOT EXISTS public.farmer_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code TEXT NOT NULL UNIQUE,
  farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE RESTRICT,
  variety_id UUID REFERENCES public.rice_varieties(id) ON DELETE SET NULL,
  variety_name_snapshot TEXT NOT NULL,
  quantity_kg NUMERIC(10,2) NOT NULL CHECK (quantity_kg > 0),
  offered_rate NUMERIC(10,2) NOT NULL CHECK (offered_rate > 0),
  total_amount NUMERIC(12,2) GENERATED ALWAYS AS (quantity_kg * offered_rate) STORED,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'picked_up', 'cancelled')),
  pickup_date DATE,
  pickup_slot TEXT,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. PAYMENT LOGS TABLE (Complete Payment Hisab)
CREATE TABLE IF NOT EXISTS public.payment_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL UNIQUE REFERENCES public.farmer_requests(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES public.farmers(id) ON DELETE RESTRICT,
  paid_amount NUMERIC(12,2) NOT NULL CHECK (paid_amount >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Bank Transfer')),
  upi_ref TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. PERFORMANCE INDEXES (Zero Lag)
CREATE INDEX IF NOT EXISTS idx_varieties_active ON public.rice_varieties (is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_farmers_phone ON public.farmers (phone);
CREATE INDEX IF NOT EXISTS idx_requests_farmer_created ON public.farmer_requests (farmer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_status_pickup ON public.farmer_requests (status, pickup_date);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON public.payment_logs (paid_at DESC);

-- 6. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.rice_varieties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active varieties" ON public.rice_varieties;
CREATE POLICY "Public read active varieties"
  ON public.rice_varieties FOR SELECT
  USING (is_active = true);

-- 7. ENABLE REALTIME FOR INSTANT RATE UPDATES
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'rice_varieties'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.rice_varieties;
  END IF;
END $$;

-- 8. SEED 21 RICE VARIETIES (16 Selected + 5 Purvanchal/Bihar Local)
INSERT INTO public.rice_varieties (name_en, local_names, region, category, rate_per_kg, sort_order)
SELECT * FROM (VALUES
  ('Kalanamak', 'Kala Namak, Buddha Rice, Kala Dhaan', 'UP (Siddharthnagar - GI Tag)', 'Sugandhit Premium', 75.00, 1),
  ('Adamchini', 'Adamchini, Chini Dhaan, Sugandhit Chhota', 'UP (Chandauli, Varanasi - GI Tag)', 'Sugandhit Premium', 68.00, 2),
  ('Samba Mahsuri (BPT-5204)', 'Nati Mansuri, Samba Mansuri, Jeera Battis', 'Chandauli / Purvanchal', 'Daily Use', 48.00, 3),
  ('Chintu', 'Chintu, Chintu Mansuri, Chhota Chintu', 'Eastern UP (Purvanchal)', 'Daily Use', 46.00, 4),
  ('Sarju 52', 'Sarju-52, Bawan (52) Dhaan, Mota Sarju', 'Uttar Pradesh', 'Daily Use', 42.00, 5),
  ('Basmati (1121 / 1509 / 1718)', 'Lamba Basmati, 1121 Sella, 1509, 1718', 'UP / North India', 'Long Grain', 72.00, 6),
  ('Katarni', 'Bhagalpuri Katarni, Chura wala Katarni', 'Bihar (Bhagalpur - GI Tag)', 'Sugandhit Premium', 65.00, 7),
  ('Swarna (MTU-7029)', 'Lal Swarna, Moti Swarna, Swarna Sub-1', 'UP / Bihar', 'Usna / Desi', 40.00, 8),
  ('Sonam', 'Sonam, Sonam Mansuri', 'UP / Bihar', 'Daily Use', 49.00, 9),
  ('Damini', 'Damini, Chhota Damini', 'Purvanchal', 'Daily Use', 45.00, 10),
  ('Vishnubhog', 'Vishnubhog, Badshahbhog, Khushbudar Desi', 'Purvanchal / Bihar', 'Sugandhit Premium', 62.00, 11),
  ('Ratna', 'Ratna, Patla Ratna', 'UP / Bihar / WB', 'Daily Use', 44.00, 12),
  ('Ladli Sella', 'Ladli Usna (Parboiled), Ladli Sella', 'Bihar / Eastern UP', 'Usna / Desi', 45.00, 13),
  ('Sarada / Ma Sarada', 'Sharda, Ma Sharda, Patla Sharda', 'Bihar (Bhagalpur)', 'Daily Use', 47.00, 14),
  ('Gamrah', 'Desi Gamrah, Kosi Gamrah', 'Bihar (Kosi Belt)', 'Usna / Desi', 43.00, 15),
  ('Gobindobhog', 'Govindbhog, Khasa, Kheer wala Chawal', 'WB (Hooghly - GI Tag)', 'Sugandhit Premium', 70.00, 16),
  ('Tulaipanji', 'Tulaipanji, Tulai Panji', 'West Bengal (GI Tag)', 'Sugandhit Premium', 66.00, 17),
  ('Miniket', 'Miniket, Patla Miniket, Shatabdi', 'WB / Bihar Border', 'Daily Use', 50.00, 18),
  ('Kalijira', 'Kalijira, Chhota Jeera, Baby Basmati', 'WB / Eastern India', 'Sugandhit Premium', 74.00, 19),
  ('Banskathi', 'Banskathi, Lamba Patla Banskathi', 'WB (N. 24 Parganas)', 'Daily Use', 52.00, 20),
  ('Dheki Rice', 'Dheki Kuta Chawal, Haath Kuta (Unpolished)', 'WB / UP-Bihar Gaav', 'Usna / Desi', 58.00, 21)
) AS v(name_en, local_names, region, category, rate_per_kg, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.rice_varieties LIMIT 1);
`,

  '.env.local.example': `# Copy this file as .env.local and fill your Supabase keys
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY

# Admin Panel Password & Secret Key
ADMIN_PASSWORD=Kisan@2026
ADMIN_SESSION_SECRET=kmm_change_this_secret_key_987654321
`,

  'src/types/database.ts': `export type RiceCategory =
  | 'Sugandhit Premium'
  | 'Daily Use'
  | 'Usna / Desi'
  | 'Long Grain';

export type PaymentMode = 'Cash' | 'UPI';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer';
export type RequestStatus = 'pending' | 'accepted' | 'picked_up' | 'cancelled';

export interface RiceVariety {
  id: string;
  name_en: string;
  local_names: string;
  region: string;
  category: RiceCategory;
  rate_per_kg: number;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
}

export interface FarmerProfile {
  id: string;
  phone: string;
  full_name: string;
  village_address: string;
  gps_coords: string | null;
  default_payment_mode: PaymentMode;
  upi_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentLog {
  id: string;
  request_id: string;
  farmer_id: string;
  paid_amount: number;
  payment_method: PaymentMethod;
  upi_ref: string | null;
  paid_at: string;
}

export interface FarmerRequestWithDetails {
  id: string;
  request_code: string;
  farmer_id: string;
  variety_id: string | null;
  variety_name_snapshot: string;
  quantity_kg: number;
  offered_rate: number;
  total_amount: number;
  payment_mode: PaymentMode;
  status: RequestStatus;
  pickup_date: string | null;
  pickup_slot: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
  farmer: FarmerProfile | null;
  payment: PaymentLog | null;
}

export interface PaymentLedgerItem extends PaymentLog {
  farmer_name: string;
  farmer_phone: string;
  request_code: string;
  variety_name: string;
  quantity_kg: number;
}

export interface AdminDashboardData {
  varieties: RiceVariety[];
  requests: FarmerRequestWithDetails[];
  farmers: FarmerProfile[];
  payments: PaymentLedgerItem[];
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}
`,

  'src/lib/supabaseClient.ts': `import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const supabaseClient = createClient(supabaseUrl, supabaseAnonKey);
`,

  'src/lib/supabaseAdmin.ts': `import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});
`,

  'src/lib/adminAuth.ts': `import crypto from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE_NAME = 'kmm_admin_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

function getSecret(): string {
  return process.env.ADMIN_SESSION_SECRET || 'fallback-dev-secret-change-in-env';
}

function signPayload(payload: string): string {
  return crypto.createHmac('sha256', getSecret()).update(payload).digest('hex');
}

export function createAdminSessionToken(): string {
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  const payload = 'admin:' + String(expiresAt);
  const signature = signPayload(payload);
  return payload + '.' + signature;
}

export function isValidToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const payload = parts[0];
  const providedSig = parts[1];

  const payloadParts = payload.split(':');
  if (payloadParts.length !== 2 || payloadParts[0] !== 'admin') return false;

  const expiresAt = Number(payloadParts[1]);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  const expectedSig = signPayload(payload);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

export async function setAdminCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, createAdminSessionToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearAdminCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function verifyAdminSession(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  return isValidToken(token);
}
`,

  'src/lib/formatters.ts': `import type { RiceCategory, RequestStatus } from '@/types/database';

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function isValidIndianPhone(phone: string): boolean {
  return /^[6-9][0-9]{9}$/.test(phone);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

export function formatDateIN(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getCategoryVisual(category: RiceCategory): {
  sticker: string;
  badgeClass: string;
  iconBgClass: string;
} {
  switch (category) {
    case 'Sugandhit Premium':
      return {
        sticker: '✨🌾',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
        iconBgClass: 'bg-gradient-to-br from-amber-50 to-amber-100 border-amber-200',
      };
    case 'Long Grain':
      return {
        sticker: '🌾⭐',
        badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-200',
        iconBgClass: 'bg-gradient-to-br from-yellow-50 to-amber-100 border-yellow-200',
      };
    case 'Usna / Desi':
      return {
        sticker: '🌿🍚',
        badgeClass: 'bg-lime-100 text-lime-900 border-lime-200',
        iconBgClass: 'bg-gradient-to-br from-lime-50 to-emerald-100 border-lime-200',
      };
    default:
      return {
        sticker: '🌾',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
        iconBgClass: 'bg-gradient-to-br from-emerald-50 to-green-100 border-emerald-200',
      };
  }
}

export function getStatusVisual(status: RequestStatus): {
  labelHi: string;
  badgeClass: string;
} {
  switch (status) {
    case 'pending':
      return {
        labelHi: 'पेंडिंग (इंतजार)',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      };
    case 'accepted':
      return {
        labelHi: 'कन्फर्म (पिकअप तय)',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      };
    case 'picked_up':
      return {
        labelHi: 'पिकअप व पेमेंट पूरा',
        badgeClass: 'bg-green-700 text-white border-green-800',
      };
    case 'cancelled':
      return {
        labelHi: 'रद्द (Cancelled)',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
      };
  }
}
`,

  'src/actions/farmerActions.ts': `'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { isValidIndianPhone, normalizeIndianPhone } from '@/lib/formatters';
import type {
  ActionResult,
  FarmerProfile,
  FarmerRequestWithDetails,
  PaymentLog,
  PaymentMode,
  RiceVariety,
} from '@/types/database';

function extractOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function mapVariety(row: Record<string, unknown>): RiceVariety {
  return {
    id: String(row.id),
    name_en: String(row.name_en),
    local_names: String(row.local_names),
    region: String(row.region),
    category: row.category as RiceVariety['category'],
    rate_per_kg: Number(row.rate_per_kg),
    is_active: Boolean(row.is_active),
    sort_order: Number(row.sort_order),
    updated_at: String(row.updated_at),
  };
}

export async function getActiveVarieties(): Promise<RiceVariety[]> {
  const { data, error } = await supabaseAdmin
    .from('rice_varieties')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name_en', { ascending: true });

  if (error || !data) {
    return [];
  }
  return data.map((r) => mapVariety(r as Record<string, unknown>));
}

export async function lookupFarmerByPhone(
  rawPhone: string
): Promise<ActionResult<FarmerProfile | null>> {
  const phone = normalizeIndianPhone(rawPhone);
  if (!isValidIndianPhone(phone)) {
    return { ok: false, error: 'कृपया सही 10 अंकों का मोबाइल नंबर डालें।' };
  }

  const { data, error } = await supabaseAdmin
    .from('farmers')
    .select('*')
    .eq('phone', phone)
    .maybeSingle();

  if (error) {
    return { ok: false, error: 'प्रोफाइल लोड करने में समस्या आई।' };
  }

  return { ok: true, data: (data as FarmerProfile | null) ?? null };
}

export async function updateFarmerProfile(input: {
  phone: string;
  fullName: string;
  villageAddress: string;
  gpsCoords?: string | null;
  defaultPaymentMode: PaymentMode;
  upiId?: string | null;
}): Promise<ActionResult<FarmerProfile>> {
  const phone = normalizeIndianPhone(input.phone);
  if (!isValidIndianPhone(phone)) {
    return { ok: false, error: 'सही 10 अंकों का मोबाइल नंबर डालें।' };
  }
  const fullName = input.fullName.trim();
  const villageAddress = input.villageAddress.trim();
  if (fullName.length < 2 || villageAddress.length < 3) {
    return { ok: false, error: 'कृपया पूरा नाम और गाँव/पता भरें।' };
  }

  const { data, error } = await supabaseAdmin
    .from('farmers')
    .update({
      full_name: fullName,
      village_address: villageAddress,
      gps_coords: input.gpsCoords?.trim() || null,
      default_payment_mode: input.defaultPaymentMode,
      upi_id: input.defaultPaymentMode === 'UPI' ? (input.upiId?.trim() || null) : null,
      updated_at: new Date().toISOString(),
    })
    .eq('phone', phone)
    .select('*')
    .single();

  if (error || !data) {
    return { ok: false, error: 'प्रोफाइल अपडेट नहीं हो सकी।' };
  }

  return { ok: true, data: data as FarmerProfile };
}

export async function submitSellRequest(input: {
  phone: string;
  fullName: string;
  villageAddress: string;
  gpsCoords?: string | null;
  varietyId: string;
  quantityKg: number;
  paymentMode: PaymentMode;
  upiId?: string | null;
}): Promise<ActionResult<{ requestCode: string; farmer: FarmerProfile }>> {
  const phone = normalizeIndianPhone(input.phone);
  if (!isValidIndianPhone(phone)) {
    return { ok: false, error: 'कृपया सही 10 अंकों का मोबाइल नंबर डालें।' };
  }

  const fullName = input.fullName.trim();
  const villageAddress = input.villageAddress.trim();
  if (fullName.length < 2 || villageAddress.length < 3) {
    return { ok: false, error: 'कृपया किसान का नाम और गाँव/पता सही से भरें।' };
  }

  const quantityKg = Number(input.quantityKg);
  if (!Number.isFinite(quantityKg) || quantityKg <= 0) {
    return { ok: false, error: 'कृपया चावल की सही मात्रा (Qty) डालें।' };
  }

  if (input.paymentMode === 'UPI' && (!input.upiId || input.upiId.trim().length < 5)) {
    return { ok: false, error: 'UPI पेमेंट के लिए कृपया अपनी सही UPI ID या UPI नंबर डालें।' };
  }

  // 1. Fetch authoritative live rate from DB
  const { data: varietyRow, error: varietyErr } = await supabaseAdmin
    .from('rice_varieties')
    .select('*')
    .eq('id', input.varietyId)
    .eq('is_active', true)
    .single();

  if (varietyErr || !varietyRow) {
    return { ok: false, error: 'चुनी गई चावल वैरायटी अभी उपलब्ध नहीं है।' };
  }

  // 2. Upsert farmer profile (1 Mobile Number = 1 Unique Account)
  const { data: farmerRow, error: farmerErr } = await supabaseAdmin
    .from('farmers')
    .upsert(
      {
        phone,
        full_name: fullName,
        village_address: villageAddress,
        gps_coords: input.gpsCoords?.trim() || null,
        default_payment_mode: input.paymentMode,
        upi_id: input.paymentMode === 'UPI' ? (input.upiId?.trim() || null) : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'phone' }
    )
    .select('*')
    .single();

  if (farmerErr || !farmerRow) {
    return { ok: false, error: 'किसान प्रोफाइल सेव करने में त्रुटि आई।' };
  }

  // 3. Create sell request
  const now = new Date();
  const datePart =
    String(now.getFullYear()).slice(-2) +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0');
  const randomPart = String(Math.floor(1000 + Math.random() * 9000));
  const requestCode = 'KMM-' + datePart + '-' + randomPart;

  const { error: reqErr } = await supabaseAdmin.from('farmer_requests').insert({
    request_code: requestCode,
    farmer_id: farmerRow.id,
    variety_id: varietyRow.id,
    variety_name_snapshot: String(varietyRow.name_en),
    quantity_kg: quantityKg,
    offered_rate: Number(varietyRow.rate_per_kg),
    payment_mode: input.paymentMode,
    status: 'pending',
  });

  if (reqErr) {
    return { ok: false, error: 'रिक्वेस्ट सबमिट नहीं हो सकी। कृपया दोबारा प्रयास करें।' };
  }

  revalidatePath('/');
  revalidatePath('/admin');

  return {
    ok: true,
    data: {
      requestCode,
      farmer: farmerRow as FarmerProfile,
    },
  };
}

export async function getFarmerOrdersByPhone(
  rawPhone: string
): Promise<ActionResult<{ farmer: FarmerProfile | null; orders: FarmerRequestWithDetails[] }>> {
  const phone = normalizeIndianPhone(rawPhone);
  if (!isValidIndianPhone(phone)) {
    return { ok: false, error: 'कृपया सही 10 अंकों का मोबाइल नंबर डालें।' };
  }

  const { data: farmerRow, error: fErr } = await supabaseAdmin
    .from('farmers')
    .select('*')
    .eq('phone', phone)
    .maybeSingle();

  if (fErr) {
    return { ok: false, error: 'डेटा लोड करने में समस्या आई।' };
  }

  if (!farmerRow) {
    return { ok: true, data: { farmer: null, orders: [] } };
  }

  const { data: reqRows, error: rErr } = await supabaseAdmin
    .from('farmer_requests')
    .select('*, payment_logs(*)')
    .eq('farmer_id', farmerRow.id)
    .order('created_at', { ascending: false });

  if (rErr || !reqRows) {
    return { ok: false, error: 'ऑर्डर लिस्ट लोड नहीं हो सकी।' };
  }

  const orders: FarmerRequestWithDetails[] = reqRows.map((row) => {
    const r = row as Record<string, unknown>;
    const payRaw = extractOne(r.payment_logs as PaymentLog | PaymentLog[] | null);
    const payment: PaymentLog | null = payRaw
      ? {
          id: String(payRaw.id),
          request_id: String(payRaw.request_id),
          farmer_id: String(payRaw.farmer_id),
          paid_amount: Number(payRaw.paid_amount),
          payment_method: payRaw.payment_method,
          upi_ref: payRaw.upi_ref ? String(payRaw.upi_ref) : null,
          paid_at: String(payRaw.paid_at),
        }
      : null;

    return {
      id: String(r.id),
      request_code: String(r.request_code),
      farmer_id: String(r.farmer_id),
      variety_id: r.variety_id ? String(r.variety_id) : null,
      variety_name_snapshot: String(r.variety_name_snapshot),
      quantity_kg: Number(r.quantity_kg),
      offered_rate: Number(r.offered_rate),
      total_amount: Number(r.total_amount),
      payment_mode: r.payment_mode as PaymentMode,
      status: r.status as FarmerRequestWithDetails['status'],
      pickup_date: r.pickup_date ? String(r.pickup_date) : null,
      pickup_slot: r.pickup_slot ? String(r.pickup_slot) : null,
      admin_note: r.admin_note ? String(r.admin_note) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
      farmer: farmerRow as FarmerProfile,
      payment,
    };
  });

  return {
    ok: true,
    data: {
      farmer: farmerRow as FarmerProfile,
      orders,
    },
  };
}
`,

  'src/actions/adminActions.ts': `'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { clearAdminCookie, setAdminCookie, verifyAdminSession } from '@/lib/adminAuth';
import type {
  ActionResult,
  AdminDashboardData,
  FarmerProfile,
  FarmerRequestWithDetails,
  PaymentLedgerItem,
  PaymentLog,
  PaymentMethod,
  PaymentMode,
  RiceCategory,
  RiceVariety,
} from '@/types/database';

function extractOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

export async function adminLogin(password: string): Promise<ActionResult> {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    return { ok: false, error: 'ADMIN_PASSWORD .env.local mein set nahi hai.' };
  }
  if (password.trim() !== expected) {
    return { ok: false, error: 'Galat Admin Password / PIN!' };
  }
  await setAdminCookie();
  return { ok: true };
}

export async function adminLogout(): Promise<ActionResult> {
  await clearAdminCookie();
  return { ok: true };
}

export async function getAdminDashboardData(): Promise<ActionResult<AdminDashboardData>> {
  const isAuthed = await verifyAdminSession();
  if (!isAuthed) {
    return { ok: false, error: 'Unauthorized' };
  }

  const [varRes, reqRes, farmRes, payRes] = await Promise.all([
    supabaseAdmin
      .from('rice_varieties')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name_en', { ascending: true }),
    supabaseAdmin
      .from('farmer_requests')
      .select('*, farmers(*), payment_logs(*)')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('farmers')
      .select('*')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('payment_logs')
      .select('*, farmers(full_name, phone), farmer_requests(request_code, variety_name_snapshot, quantity_kg)')
      .order('paid_at', { ascending: false }),
  ]);

  if (varRes.error || reqRes.error || farmRes.error || payRes.error) {
    return { ok: false, error: 'Database se admin data fetch karne mein error aaya.' };
  }

  const varieties: RiceVariety[] = (varRes.data || []).map((r) => ({
    id: String(r.id),
    name_en: String(r.name_en),
    local_names: String(r.local_names),
    region: String(r.region),
    category: r.category as RiceCategory,
    rate_per_kg: Number(r.rate_per_kg),
    is_active: Boolean(r.is_active),
    sort_order: Number(r.sort_order),
    updated_at: String(r.updated_at),
  }));

  const requests: FarmerRequestWithDetails[] = (reqRes.data || []).map((row) => {
    const r = row as Record<string, unknown>;
    const farmer = extractOne(r.farmers as FarmerProfile | FarmerProfile[] | null);
    const payRaw = extractOne(r.payment_logs as PaymentLog | PaymentLog[] | null);
    const payment: PaymentLog | null = payRaw
      ? {
          id: String(payRaw.id),
          request_id: String(payRaw.request_id),
          farmer_id: String(payRaw.farmer_id),
          paid_amount: Number(payRaw.paid_amount),
          payment_method: payRaw.payment_method,
          upi_ref: payRaw.upi_ref ? String(payRaw.upi_ref) : null,
          paid_at: String(payRaw.paid_at),
        }
      : null;

    return {
      id: String(r.id),
      request_code: String(r.request_code),
      farmer_id: String(r.farmer_id),
      variety_id: r.variety_id ? String(r.variety_id) : null,
      variety_name_snapshot: String(r.variety_name_snapshot),
      quantity_kg: Number(r.quantity_kg),
      offered_rate: Number(r.offered_rate),
      total_amount: Number(r.total_amount),
      payment_mode: r.payment_mode as PaymentMode,
      status: r.status as FarmerRequestWithDetails['status'],
      pickup_date: r.pickup_date ? String(r.pickup_date) : null,
      pickup_slot: r.pickup_slot ? String(r.pickup_slot) : null,
      admin_note: r.admin_note ? String(r.admin_note) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
      farmer,
      payment,
    };
  });

  const farmers = (farmRes.data || []) as FarmerProfile[];

  const payments: PaymentLedgerItem[] = (payRes.data || []).map((row) => {
    const r = row as Record<string, unknown>;
    const f = extractOne(r.farmers as { full_name: string; phone: string } | { full_name: string; phone: string }[] | null);
    const req = extractOne(
      r.farmer_requests as
        | { request_code: string; variety_name_snapshot: string; quantity_kg: number }
        | { request_code: string; variety_name_snapshot: string; quantity_kg: number }[]
        | null
    );

    return {
      id: String(r.id),
      request_id: String(r.request_id),
      farmer_id: String(r.farmer_id),
      paid_amount: Number(r.paid_amount),
      payment_method: r.payment_method as PaymentMethod,
      upi_ref: r.upi_ref ? String(r.upi_ref) : null,
      paid_at: String(r.paid_at),
      farmer_name: f?.full_name || 'Unknown',
      farmer_phone: f?.phone || '-',
      request_code: req?.request_code || '-',
      variety_name: req?.variety_name_snapshot || '-',
      quantity_kg: Number(req?.quantity_kg || 0),
    };
  });

  return {
    ok: true,
    data: { varieties, requests, farmers, payments },
  };
}

export async function acceptAndScheduleRequest(input: {
  requestId: string;
  pickupDate: string;
  pickupSlot: string;
  adminNote?: string;
}): Promise<ActionResult> {
  if (!(await verifyAdminSession())) {
    return { ok: false, error: 'Unauthorized' };
  }
  if (!input.pickupDate || !input.pickupSlot) {
    return { ok: false, error: 'Pickup date aur time slot dono zaroori hain.' };
  }

  const { error } = await supabaseAdmin
    .from('farmer_requests')
    .update({
      status: 'accepted',
      pickup_date: input.pickupDate,
      pickup_slot: input.pickupSlot,
      admin_note: input.adminNote?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.requestId);

  if (error) {
    return { ok: false, error: 'Schedule update nahi ho saka.' };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: true };
}

export async function markPickedUpAndPaid(input: {
  requestId: string;
  farmerId: string;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  upiRef?: string;
}): Promise<ActionResult> {
  if (!(await verifyAdminSession())) {
    return { ok: false, error: 'Unauthorized' };
  }

  const paidAmount = Number(input.paidAmount);
  if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
    return { ok: false, error: 'Sahi payment amount daalein.' };
  }

  const { error: reqErr } = await supabaseAdmin
    .from('farmer_requests')
    .update({
      status: 'picked_up',
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.requestId);

  if (reqErr) {
    return { ok: false, error: 'Order status update nahi ho saka.' };
  }

  const { error: payErr } = await supabaseAdmin.from('payment_logs').upsert(
    {
      request_id: input.requestId,
      farmer_id: input.farmerId,
      paid_amount: paidAmount,
      payment_method: input.paymentMethod,
      upi_ref: input.upiRef?.trim() || null,
      paid_at: new Date().toISOString(),
    },
    { onConflict: 'request_id' }
  );

  if (payErr) {
    return { ok: false, error: 'Payment log save nahi ho saka.' };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: true };
}

export async function cancelFarmerRequest(
  requestId: string,
  adminNote?: string
): Promise<ActionResult> {
  if (!(await verifyAdminSession())) {
    return { ok: false, error: 'Unauthorized' };
  }

  const { error } = await supabaseAdmin
    .from('farmer_requests')
    .update({
      status: 'cancelled',
      admin_note: adminNote?.trim() || 'Admin dwara radd kiya gaya',
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  if (error) {
    return { ok: false, error: 'Request cancel nahi ho saki.' };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: true };
}

export async function updateVarietyRate(input: {
  id: string;
  ratePerKg: number;
  isActive: boolean;
}): Promise<ActionResult> {
  if (!(await verifyAdminSession())) {
    return { ok: false, error: 'Unauthorized' };
  }

  const rate = Number(input.ratePerKg);
  if (!Number.isFinite(rate) || rate <= 0) {
    return { ok: false, error: 'Sahi rate (Rs/kg) daalein.' };
  }

  const { error } = await supabaseAdmin
    .from('rice_varieties')
    .update({
      rate_per_kg: rate,
      is_active: input.isActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.id);

  if (error) {
    return { ok: false, error: 'Rate update nahi ho saka.' };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: true };
}

export async function addNewVariety(input: {
  nameEn: string;
  localNames: string;
  region: string;
  category: RiceCategory;
  ratePerKg: number;
}): Promise<ActionResult> {
  if (!(await verifyAdminSession())) {
    return { ok: false, error: 'Unauthorized' };
  }

  const rate = Number(input.ratePerKg);
  if (!input.nameEn.trim() || !input.localNames.trim() || !input.region.trim() || !Number.isFinite(rate) || rate <= 0) {
    return { ok: false, error: 'Sabhi fields aur sahi rate bharna zaroori hai.' };
  }

  const { error } = await supabaseAdmin.from('rice_varieties').insert({
    name_en: input.nameEn.trim(),
    local_names: input.localNames.trim(),
    region: input.region.trim(),
    category: input.category,
    rate_per_kg: rate,
    is_active: true,
    sort_order: 50,
  });

  if (error) {
    return { ok: false, error: 'Nayi variety add nahi ho saki.' };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: true };
}
`,

  'src/app/globals.css': `@import "tailwindcss";

:root {
  --bg-hariyaali: #f4f9f4;
  --text-deep: #0f291e;
}

html {
  scroll-behavior: smooth;
}

body {
  background-color: var(--bg-hariyaali);
  color: var(--text-deep);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
`,

  'src/app/layout.tsx': `import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Kisan Mitra Mandi | किसान मित्र मंडी',
  description: 'सीधा किसान से चावल खरीद, आज के लाइव मंडी भाव और तुरंत पेमेंट।',
};

export const viewport: Viewport = {
  themeColor: '#065f46',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hi">
      <body className="min-h-screen antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
`,

  'src/components/farmer/KisanAppClient.tsx': `'use client';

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
`,

  'src/app/page.tsx': `import KisanAppClient from '@/components/farmer/KisanAppClient';
import { getActiveVarieties } from '@/actions/farmerActions';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const varieties = await getActiveVarieties();
  return <KisanAppClient initialVarieties={varieties} />;
}
`,

  'src/components/admin/AdminDashboardClient.tsx': `'use client';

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
`,

  'src/app/admin/page.tsx': `import AdminDashboardClient from '@/components/admin/AdminDashboardClient';
import { verifyAdminSession } from '@/lib/adminAuth';
import { getAdminDashboardData } from '@/actions/adminActions';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const isAuthed = await verifyAdminSession();
  const initialRes = isAuthed ? await getAdminDashboardData() : null;

  return (
    <AdminDashboardClient
      initialAuthed={isAuthed}
      initialData={initialRes?.ok && initialRes.data ? initialRes.data : null}
    />
  );
}
`,
};

for (const [relativePath, content] of Object.entries(files)) {
  const fullPath = path.join(process.cwd(), relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
  console.log('Created:', relativePath);
}

console.log('\\nSabhi files Kisan Mitra Mandi ke liye create ho gayi hain!');
console.log('Agla step: supabase_schema.sql Supabase mein run karein aur .env.local set karein.');
import fs from 'node:fs';
import path from 'node:path';

const farmerActionsCode = `'use server';

import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { supabaseClient } from '@/lib/supabaseClient';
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

export async function getActiveVarietiesWithDiagnostics(): Promise<{
  varieties: RiceVariety[];
  diagnosticError: string | null;
}> {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !url.startsWith('https://') || !url.includes('.supabase.co')) {
    return {
      varieties: [],
      diagnosticError:
        'NEXT_PUBLIC_SUPABASE_URL galat hai (abhi value: "' +
        (url ? url.slice(0, 35) + '...' : 'EMPTY') +
        '"). Yeh https://xxxxx.supabase.co format mein hona chahiye.',
    };
  }

  if (!serviceKey && !anonKey) {
    return {
      varieties: [],
      diagnosticError:
        'Vercel mein SUPABASE_SERVICE_ROLE_KEY aur NEXT_PUBLIC_SUPABASE_ANON_KEY dono missing hain.',
    };
  }

  const primary = await supabaseAdmin
    .from('rice_varieties')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name_en', { ascending: true });

  if (!primary.error && primary.data && primary.data.length > 0) {
    return {
      varieties: primary.data.map((r) => mapVariety(r as Record<string, unknown>)),
      diagnosticError: null,
    };
  }

  const fallback = await supabaseClient
    .from('rice_varieties')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name_en', { ascending: true });

  if (!fallback.error && fallback.data && fallback.data.length > 0) {
    return {
      varieties: fallback.data.map((r) => mapVariety(r as Record<string, unknown>)),
      diagnosticError: null,
    };
  }

  const details = [
    primary.error ? 'AdminKey: ' + primary.error.message : null,
    fallback.error ? 'AnonKey: ' + fallback.error.message : null,
    !primary.error && !fallback.error
      ? 'Connected to ' + url.slice(0, 32) + '... par table mein 0 active rows mili.'
      : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    varieties: [],
    diagnosticError: details || 'Unknown Supabase error',
  };
}

export async function getActiveVarieties(): Promise<RiceVariety[]> {
  const res = await getActiveVarietiesWithDiagnostics();
  return res.varieties;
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

  const { data: varietyRow, error: varietyErr } = await supabaseAdmin
    .from('rice_varieties')
    .select('*')
    .eq('id', input.varietyId)
    .eq('is_active', true)
    .single();

  if (varietyErr || !varietyRow) {
    return { ok: false, error: 'चुनी गई चावल वैरायटी अभी उपलब्ध नहीं है।' };
  }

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
`;

const pageCode = `import KisanAppClient from '@/components/farmer/KisanAppClient';
import { getActiveVarietiesWithDiagnostics } from '@/actions/farmerActions';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { varieties, diagnosticError } = await getActiveVarietiesWithDiagnostics();
  return (
    <>
      {diagnosticError && (
        <div className="bg-rose-600 px-4 py-2.5 text-center text-xs font-bold text-white">
          Supabase Error: {diagnosticError}
        </div>
      )}
      <KisanAppClient initialVarieties={varieties} />
    </>
  );
}
`;

fs.writeFileSync(path.join(process.cwd(), 'src/actions/farmerActions.ts'), farmerActionsCode, 'utf8');
fs.writeFileSync(path.join(process.cwd(), 'src/app/page.tsx'), pageCode, 'utf8');
console.log('Updated farmerActions.ts and page.tsx successfully!');
'use server';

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

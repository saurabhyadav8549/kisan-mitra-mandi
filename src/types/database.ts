export type RiceCategory =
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

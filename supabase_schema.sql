-- =========================================================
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

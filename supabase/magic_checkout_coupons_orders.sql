-- ═══════════════════════════════════════════════════════════════════════════
-- Magic Checkout, Coupons & My Orders Migration
-- Run this in your Supabase Dashboard -> SQL Editor (safe to run multiple times)
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Coupons table (managed in Supabase Table Editor)
CREATE TABLE IF NOT EXISTS coupons (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  code         TEXT        UNIQUE NOT NULL,
  summary      TEXT,                                 -- short label shown in Razorpay modal (e.g. "10% off")
  description  TEXT,                                 -- longer details shown in modal
  type         TEXT        NOT NULL CHECK (type IN ('percentage', 'fixed_amount')),
  value        NUMERIC     NOT NULL CHECK (value > 0),-- percentage (e.g. 10 = 10%) OR rupees (e.g. 200 = ₹200 off)
  max_discount NUMERIC,                              -- optional max discount cap in rupees (for percentage)
  min_order    NUMERIC     NOT NULL DEFAULT 0,       -- minimum cart subtotal in rupees
  max_uses     INTEGER,                              -- NULL = unlimited
  used_count   INTEGER     NOT NULL DEFAULT 0,
  valid_from   TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until  TIMESTAMPTZ,                          -- NULL = never expires
  is_active    BOOLEAN     NOT NULL DEFAULT true,
  show_in_list BOOLEAN     NOT NULL DEFAULT true,    -- show automatically in Razorpay "Available Coupons"
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Always store coupon codes uppercase & trimmed
CREATE OR REPLACE FUNCTION normalize_coupon_code()
RETURNS TRIGGER AS $$
BEGIN
  NEW.code = UPPER(TRIM(NEW.code));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS coupons_normalize_code ON coupons;
CREATE TRIGGER coupons_normalize_code
  BEFORE INSERT OR UPDATE ON coupons
  FOR EACH ROW EXECUTE FUNCTION normalize_coupon_code();

-- RLS for coupons (Edge Functions use service_role; admin dashboard uses authenticated)
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Auth full access coupons" ON coupons;
CREATE POLICY "Auth full access coupons"
  ON coupons FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 2. Add coupon & discount columns to orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS coupon_code     TEXT,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders (customer_phone);

-- 3. Helper RPC to increment coupon usage safely after paid order
CREATE OR REPLACE FUNCTION increment_coupon_usage(p_code TEXT)
RETURNS void AS $$
BEGIN
  UPDATE coupons
  SET used_count = used_count + 1
  WHERE UPPER(code) = UPPER(TRIM(p_code));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Helper RPC to look up orders by last 10 digits of phone number
--    (handles "+91 98765 43210", "9876543210", "+919876543210", etc.)
CREATE OR REPLACE FUNCTION get_orders_for_phone(p_phone TEXT)
RETURNS SETOF orders AS $$
DECLARE
  v_digits TEXT;
  v_last10 TEXT;
BEGIN
  v_digits := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_digits) < 10 THEN
    RETURN;
  END IF;
  v_last10 := right(v_digits, 10);

  RETURN QUERY
  SELECT *
  FROM orders
  WHERE right(regexp_replace(COALESCE(customer_phone, ''), '\D', '', 'g'), 10) = v_last10
  ORDER BY created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Restrict RPC execution to service_role only (called from Edge Functions)
REVOKE ALL ON FUNCTION increment_coupon_usage(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_coupon_usage(TEXT) TO service_role;

REVOKE ALL ON FUNCTION get_orders_for_phone(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_orders_for_phone(TEXT) TO service_role;

-- 5. Optional: Insert a sample coupon (uncomment to add a test coupon)
-- INSERT INTO coupons (code, summary, description, type, value, max_discount, min_order, is_active, show_in_list)
-- VALUES ('WELCOME10', '10% off your order', 'Get 10% off on orders above ₹999 (up to ₹500)', 'percentage', 10, 500, 999, true, true)
-- ON CONFLICT (code) DO NOTHING;

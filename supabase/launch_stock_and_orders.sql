-- ═══════════════════════════════════════════════════════════════════════════
-- Launch Migration — Atomic Stock Deduction, Verified Checkout Sessions & Order Lookup
-- Safe to run multiple times (idempotent)
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Track whether stock was already deducted for an order (idempotency guard)
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT false;

-- Guarantee unique razorpay_order_id when non-null (prevents duplicate paid orders)
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_order_id_unique
  ON orders (razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

-- 2. Server-only staging table for verified Razorpay checkout sessions
--    Keeps abandoned checkouts out of `orders` and guarantees prices/items cannot be tampered with.
CREATE TABLE IF NOT EXISTS checkout_sessions (
  razorpay_order_id TEXT        PRIMARY KEY,
  mode              TEXT        NOT NULL DEFAULT 'standard' CHECK (mode IN ('magic', 'standard')),
  customer_name     TEXT        NOT NULL DEFAULT '',
  customer_email    TEXT,
  customer_phone    TEXT        NOT NULL DEFAULT '',
  shipping_address  JSONB       NOT NULL DEFAULT '{}'::jsonb,
  items             JSONB       NOT NULL DEFAULT '[]'::jsonb,
  subtotal          NUMERIC     NOT NULL DEFAULT 0,
  shipping_fee      NUMERIC     NOT NULL DEFAULT 120,
  coupon_code       TEXT,
  discount_amount   NUMERIC     NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE checkout_sessions
  ADD COLUMN IF NOT EXISTS coupon_code TEXT,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC NOT NULL DEFAULT 0;

-- Enable RLS with NO public policies — only Edge Functions (service_role) access this table
ALTER TABLE checkout_sessions ENABLE ROW LEVEL SECURITY;

-- 3. Atomic RPC: insert verified paid order + deduct stock + flip sold when stock hits 0
--    + increment coupon usage — all in a single database transaction.
CREATE OR REPLACE FUNCTION finalize_razorpay_order(
  p_razorpay_order_id   TEXT,
  p_razorpay_payment_id TEXT,
  p_customer_name       TEXT,
  p_customer_email      TEXT,
  p_customer_phone      TEXT,
  p_shipping_address    JSONB,
  p_items               JSONB,
  p_subtotal            NUMERIC,
  p_shipping_fee        NUMERIC,
  p_discount_amount     NUMERIC,
  p_coupon_code         TEXT,
  p_total_amount        NUMERIC
)
RETURNS TABLE(order_id UUID, already_exists BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing_id UUID;
  v_order_id    UUID;
  v_item        JSONB;
  v_prod_id     UUID;
  v_qty         INTEGER;
  v_cur_stock   INTEGER;
  v_prod_name   TEXT;
  v_notes       TEXT := '';
  v_agg         RECORD;
BEGIN
  -- Serialize concurrent verification retries for the same Razorpay order
  PERFORM pg_advisory_xact_lock(hashtext(COALESCE(p_razorpay_order_id, '')));

  SELECT id INTO v_existing_id
  FROM orders
  WHERE razorpay_order_id = p_razorpay_order_id
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN QUERY SELECT v_existing_id, true;
    RETURN;
  END IF;

  -- Aggregate requested quantities per product_id and deduct atomically with row locks
  FOR v_agg IN
    SELECT
      (elem->>'product_id')::UUID AS prod_id,
      SUM(GREATEST(0, COALESCE((elem->>'quantity')::INTEGER, 0)))::INTEGER AS total_qty
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) AS elem
    WHERE (elem->>'product_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    GROUP BY (elem->>'product_id')::UUID
  LOOP
    v_prod_id := v_agg.prod_id;
    v_qty := v_agg.total_qty;

    IF v_qty <= 0 THEN
      CONTINUE;
    END IF;

    SELECT stock, name INTO v_cur_stock, v_prod_name
    FROM products
    WHERE id = v_prod_id
    FOR UPDATE;

    IF FOUND AND v_cur_stock IS NOT NULL THEN
      IF v_cur_stock < v_qty THEN
        v_notes := trim(both E'\n' from v_notes || E'\n' ||
          format('STOCK WARNING: "%s" had %s left when %s unit(s) were paid for. Please review/contact customer.', v_prod_name, v_cur_stock, v_qty));
      END IF;

      UPDATE products
      SET
        stock = GREATEST(0, v_cur_stock - v_qty),
        sold  = CASE WHEN GREATEST(0, v_cur_stock - v_qty) = 0 THEN true ELSE sold END
      WHERE id = v_prod_id;
    END IF;
  END LOOP;

  -- Insert the verified paid order
  INSERT INTO orders (
    razorpay_order_id,
    razorpay_payment_id,
    customer_name,
    customer_email,
    customer_phone,
    shipping_address,
    items,
    subtotal,
    shipping_fee,
    discount_amount,
    coupon_code,
    total_amount,
    status,
    notes,
    stock_deducted
  )
  VALUES (
    p_razorpay_order_id,
    p_razorpay_payment_id,
    COALESCE(NULLIF(trim(p_customer_name), ''), 'Customer'),
    NULLIF(trim(COALESCE(p_customer_email, '')), ''),
    COALESCE(NULLIF(trim(p_customer_phone), ''), ''),
    COALESCE(p_shipping_address, '{}'::jsonb),
    COALESCE(p_items, '[]'::jsonb),
    COALESCE(p_subtotal, 0),
    COALESCE(p_shipping_fee, 120),
    COALESCE(p_discount_amount, 0),
    NULLIF(UPPER(trim(COALESCE(p_coupon_code, ''))), ''),
    COALESCE(p_total_amount, 0),
    'paid',
    NULLIF(v_notes, ''),
    true
  )
  RETURNING id INTO v_order_id;

  -- Increment coupon usage once on first order creation
  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' THEN
    UPDATE coupons
    SET used_count = used_count + 1
    WHERE UPPER(code) = UPPER(trim(p_coupon_code));
  END IF;

  RETURN QUERY SELECT v_order_id, false;
END;
$$;

REVOKE ALL ON FUNCTION finalize_razorpay_order(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, NUMERIC, NUMERIC, NUMERIC, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION finalize_razorpay_order(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, NUMERIC, NUMERIC, NUMERIC, TEXT, NUMERIC) TO service_role;

-- 4. Single-order lookup RPC for /order/$id (allows viewing one order by its UUID v4
--    without exposing the entire orders table via SELECT USING (true))
CREATE OR REPLACE FUNCTION get_order_by_id(p_order_id UUID)
RETURNS SETOF orders
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT *
  FROM orders
  WHERE id = p_order_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION get_order_by_id(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_order_by_id(UUID) TO anon, authenticated, service_role;

-- 5. NOTE (run AFTER frontend is deployed on Netlify so live older bundles keep working):
-- DROP POLICY IF EXISTS "Public read own order" ON orders;
-- DROP POLICY IF EXISTS "Public insert orders" ON orders;

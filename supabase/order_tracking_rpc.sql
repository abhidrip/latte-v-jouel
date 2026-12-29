-- ═══════════════════════════════════════════════════════════════════════════
-- Self-Service Order Tracking RPC (Order ID + Phone Number)
-- No SMS/OTP required — safe to run multiple times (idempotent)
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION track_order(
  p_order_ref TEXT,
  p_phone     TEXT
)
RETURNS TABLE (
  id               UUID,
  status           TEXT,
  customer_name    TEXT,
  items            JSONB,
  subtotal         NUMERIC,
  shipping_fee     NUMERIC,
  discount_amount  NUMERIC,
  coupon_code      TEXT,
  total_amount     NUMERIC,
  tracking_number  TEXT,
  shipping_city    TEXT,
  shipping_state   TEXT,
  shipping_pincode TEXT,
  created_at       TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
AS $$
DECLARE
  v_ref    TEXT;
  v_digits TEXT;
  v_last10 TEXT;
  v_is_uuid BOOLEAN;
BEGIN
  v_ref := UPPER(regexp_replace(COALESCE(p_order_ref, ''), '[^a-zA-Z0-9-]', '', 'g'));
  v_digits := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');

  -- Require at least an 8-char order reference and a 10-digit phone number
  IF length(v_ref) < 8 OR length(v_digits) < 10 THEN
    RETURN;
  END IF;

  v_last10 := right(v_digits, 10);
  v_is_uuid := v_ref ~* '^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$';

  RETURN QUERY
  SELECT
    o.id,
    o.status,
    o.customer_name,
    o.items,
    o.subtotal,
    o.shipping_fee,
    o.discount_amount,
    o.coupon_code,
    o.total_amount,
    o.tracking_number,
    o.shipping_address->>'city'    AS shipping_city,
    o.shipping_address->>'state'   AS shipping_state,
    o.shipping_address->>'pincode' AS shipping_pincode,
    o.created_at,
    o.updated_at
  FROM orders o
  WHERE (
      (v_is_uuid AND o.id = v_ref::UUID)
      OR (NOT v_is_uuid AND UPPER(split_part(o.id::TEXT, '-', 1)) = left(v_ref, 8))
    )
    AND right(regexp_replace(COALESCE(o.customer_phone, ''), '\D', '', 'g'), 10) = v_last10
  ORDER BY o.created_at DESC
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION track_order(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION track_order(TEXT, TEXT) TO anon, authenticated, service_role;

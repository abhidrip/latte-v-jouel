-- ═══════════════════════════════════════════════════════════════════════════
-- Support Free Shipping Coupons (alongside Percentage & legacy Fixed Amount)
-- Safe to run multiple times (idempotent)
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE coupons
  DROP CONSTRAINT IF EXISTS coupons_type_check,
  DROP CONSTRAINT IF EXISTS coupons_value_check;

ALTER TABLE coupons
  ADD CONSTRAINT coupons_type_check
    CHECK (type IN ('percentage', 'fixed_amount', 'free_shipping')),
  ADD CONSTRAINT coupons_value_check
    CHECK (
      (type = 'free_shipping' AND value >= 0)
      OR (type = 'percentage' AND value > 0 AND value <= 100)
      OR (type = 'fixed_amount' AND value > 0)
    );

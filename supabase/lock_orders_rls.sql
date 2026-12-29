-- ═══════════════════════════════════════════════════════════════════════════
-- Security Lockdown — Remove overly broad public SELECT/INSERT on `orders`
-- Safe because:
--   - Paid orders are inserted strictly server-side via create-razorpay-order (service_role)
--   - /order/$id reads a single order via get_order_by_id(UUID) RPC
--   - /my-orders tracks a single order via track_order(order_ref, phone) RPC
--   - Admin dashboard accesses orders via authenticated role ("Auth full access orders")
-- ═══════════════════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "Public read own order" ON orders;
DROP POLICY IF EXISTS "Public insert orders" ON orders;

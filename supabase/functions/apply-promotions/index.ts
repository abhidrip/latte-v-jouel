// Supabase Edge Function: apply-promotions
// Razorpay Magic Checkout calls this endpoint when a customer enters or selects a coupon code.
// Deploy with: npx supabase functions deploy apply-promotions --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.6";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface CouponRow {
  id: string;
  code: string;
  summary: string | null;
  description: string | null;
  type: "percentage" | "fixed_amount" | "free_shipping";
  value: number;
  max_discount: number | null;
  min_order: number;
  max_uses: number | null;
  used_count: number;
  valid_from: string;
  valid_until: string | null;
  is_active: boolean;
}

function errorResponse(code: string, description: string, status = 400) {
  return new Response(
    JSON.stringify({
      success: false,
      error: { code, description },
    }),
    { status, headers: { ...CORS, "Content-Type": "application/json" } }
  );
}

async function fetchOrderSubtotalPaise(razorpayOrderId: string): Promise<number | null> {
  const keyId = Deno.env.get("RAZORPAY_KEY_ID") || "rzp_live_TwZdmzgdIbx55r";
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (!keyId || !keySecret) return null;

  try {
    const credentials = btoa(`${keyId}:${keySecret}`);
    const res = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {
      headers: { Authorization: `Basic ${credentials}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const total = Number(data.line_items_total ?? data.amount);
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {
    const payload = await req.json();
    const rawCode = String(payload.code ?? "").trim().toUpperCase();
    if (!rawCode) {
      return errorResponse("INVALID_PROMO_CODE", "Please enter a coupon code.");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return errorResponse("SERVER_ERROR", "Coupon service is not configured.", 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const { data, error } = await supabase
      .from("coupons")
      .select("*")
      .eq("code", rawCode)
      .maybeSingle();

    if (error || !data) {
      return errorResponse("INVALID_PROMO_CODE", "Invalid coupon code.");
    }

    const coupon = data as CouponRow;
    const now = Date.now();
    const startsAt = new Date(coupon.valid_from).getTime();
    const endsAt = coupon.valid_until ? new Date(coupon.valid_until).getTime() : null;

    if (!coupon.is_active) {
      return errorResponse("INACTIVE_PROMO_CODE", "This coupon is no longer active.");
    }
    if (Number.isFinite(startsAt) && startsAt > now) {
      return errorResponse("PROMO_NOT_STARTED", "This coupon is not active yet.");
    }
    if (endsAt !== null && Number.isFinite(endsAt) && endsAt < now) {
      return errorResponse("EXPIRED_PROMO_CODE", "This coupon has expired.");
    }
    if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
      return errorResponse("USAGE_LIMIT_REACHED", "This coupon has reached its usage limit.");
    }

    // Determine order subtotal in paise
    let subtotalPaise: number | null = null;
    if (typeof payload.cart?.cart_amount === "number") {
      subtotalPaise = payload.cart.cart_amount;
    } else if (typeof payload.amount === "number") {
      subtotalPaise = payload.amount;
    } else {
      const rzpOrderId =
        payload.razorpay_order_id ||
        (typeof payload.order_id === "string" && payload.order_id.startsWith("order_")
          ? payload.order_id
          : null);
      if (rzpOrderId) {
        subtotalPaise = await fetchOrderSubtotalPaise(rzpOrderId);
      }
    }

    const minOrderPaise = Math.round(Number(coupon.min_order ?? 0) * 100);
    if (subtotalPaise !== null && subtotalPaise < minOrderPaise) {
      return errorResponse(
        "MIN_ORDER_NOT_MET",
        `Add items worth ₹${Number(coupon.min_order).toLocaleString("en-IN")} or more to apply ${coupon.code}.`
      );
    }

    const isFreeShipping = coupon.type === "free_shipping";
    let discountPaise = 0;

    if (!isFreeShipping) {
      if (coupon.type === "percentage") {
        const basePaise = subtotalPaise ?? 0;
        discountPaise = Math.round((basePaise * Number(coupon.value)) / 100);
        if (coupon.max_discount !== null && Number(coupon.max_discount) > 0) {
          discountPaise = Math.min(discountPaise, Math.round(Number(coupon.max_discount) * 100));
        }
      } else {
        discountPaise = Math.round(Number(coupon.value) * 100);
      }

      // Round to whole rupees so UI preview and Razorpay order total always match identically
      discountPaise = Math.round(discountPaise / 100) * 100;

      // Keep final payable amount at least ₹1 (100 paise) for Razorpay
      if (subtotalPaise !== null) {
        discountPaise = Math.max(0, Math.min(discountPaise, Math.max(0, subtotalPaise - 100)));
      }

      if (discountPaise <= 0) {
        return errorResponse("NOT_APPLICABLE", "This coupon is not applicable to your cart.");
      }
    }

    const savedRupees = Math.round(discountPaise / 100);
    return new Response(
      JSON.stringify({
        success: true,
        promotion: {
          reference_id: coupon.id,
          type: "coupon",
          code: coupon.code,
          value: discountPaise,
          value_type: isFreeShipping ? "free_shipping" : "fixed_amount",
          free_shipping: isFreeShipping,
          description:
            coupon.summary ||
            coupon.description ||
            (isFreeShipping
              ? "Free pan-India shipping applied"
              : `₹${savedRupees.toLocaleString("en-IN")} off applied`),
        },
      }),
      { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("apply-promotions error:", err);
    return errorResponse("SERVER_ERROR", "Could not apply coupon right now.", 500);
  }
});

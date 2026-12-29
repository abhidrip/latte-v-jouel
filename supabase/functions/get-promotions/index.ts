// Supabase Edge Function: get-promotions
// Razorpay Magic Checkout calls this endpoint to fetch available coupons for the customer.
// Deploy with: npx supabase functions deploy get-promotions --no-verify-jwt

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
  show_in_list: boolean;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return new Response(
        JSON.stringify({ promotions: [] }),
        { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const { data, error } = await supabase
      .from("coupons")
      .select("*")
      .eq("is_active", true)
      .eq("show_in_list", true)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("get-promotions query error:", error);
      return new Response(
        JSON.stringify({ promotions: [] }),
        { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const now = Date.now();
    const active = ((data ?? []) as CouponRow[]).filter((c) => {
      const startsAt = new Date(c.valid_from).getTime();
      const endsAt = c.valid_until ? new Date(c.valid_until).getTime() : null;
      if (Number.isFinite(startsAt) && startsAt > now) return false;
      if (endsAt !== null && Number.isFinite(endsAt) && endsAt < now) return false;
      if (c.max_uses !== null && c.used_count >= c.max_uses) return false;
      return true;
    });

    const promotions = active.map((c) => {
      const defaultSummary =
        c.type === "free_shipping"
          ? "Free shipping"
          : c.type === "percentage"
            ? `${c.value}% off`
            : `₹${Number(c.value).toLocaleString("en-IN")} off`;

      const minNote =
        Number(c.min_order) > 0
          ? `Min order ₹${Number(c.min_order).toLocaleString("en-IN")}.`
          : "No minimum order.";

      return {
        reference_id: c.id,
        code: c.code,
        type: "coupon",
        summary: c.summary || defaultSummary,
        description: c.description || `${defaultSummary} · ${minNote}`,
        value:
          c.type === "free_shipping"
            ? 0
            : c.type === "percentage"
              ? Math.round(Number(c.max_discount ?? 0) * 100)
              : Math.round(Number(c.value) * 100),
        value_type: c.type,
        free_shipping: c.type === "free_shipping",
      };
    });

    return new Response(JSON.stringify({ promotions }), {
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("get-promotions error:", err);
    return new Response(
      JSON.stringify({ promotions: [] }),
      { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  }
});

// Supabase Edge Function: get-orders-by-phone
// Verifies the user's Supabase Auth JWT (from Phone OTP sign-in) and returns
// all orders matching that verified phone number.
// Deploy with: npx supabase functions deploy get-orders-by-phone --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.6";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(
        JSON.stringify({ error: "Missing authorization token. Please verify your phone number." }),
        { status: 401, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return new Response(
        JSON.stringify({ error: "Server configuration missing." }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceKey);
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);

    if (userErr || !userData?.user?.phone) {
      return new Response(
        JSON.stringify({ error: "Session expired or phone not verified. Please sign in again." }),
        { status: 401, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const verifiedPhone = userData.user.phone;
    const { data: orders, error: ordersErr } = await supabaseAdmin.rpc(
      "get_orders_for_phone",
      { p_phone: verifiedPhone }
    );

    if (ordersErr) {
      console.error("get-orders-by-phone RPC error:", ordersErr);
      return new Response(
        JSON.stringify({ error: "Could not load orders right now." }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        phone: verifiedPhone,
        orders: orders ?? [],
      }),
      { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("get-orders-by-phone error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error." }),
      { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  }
});

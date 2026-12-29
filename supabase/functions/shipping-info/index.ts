// Supabase Edge Function: shipping-info
// Razorpay Magic Checkout calls this endpoint to check pincode serviceability and shipping fees.
// Deploy with: npx supabase functions deploy shipping-info --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FLAT_SHIPPING_FEE_PAISE = 12_000; // ₹120 flat pan-India

interface IncomingAddress {
  id?: string | number;
  zipcode?: string;
  state_code?: string;
  country?: string;
}

async function checkDelhiveryServiceability(zipcode: string): Promise<boolean> {
  const cleanPin = zipcode.replace(/\D/g, "");
  if (cleanPin.length !== 6) return false;

  const delhiveryToken = Deno.env.get("DELHIVERY_API_TOKEN");
  if (!delhiveryToken) {
    // No Delhivery token configured — accept all valid 6-digit Indian pincodes
    return true;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `https://track.delhivery.com/c/api/pin-codes/json/?filter_codes=${cleanPin}`,
      {
        headers: {
          Authorization: `Token ${delhiveryToken}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return true; // fail open so courier API hiccups don't block checkout

    const data = await res.json();
    const codes = data?.delivery_codes;
    if (!Array.isArray(codes) || codes.length === 0) return false;
    const postal = codes[0]?.postal_code;
    // Prepaid orders only
    return postal ? postal.pre_paid === "Y" : true;
  } catch {
    return true;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const rawAddresses: IncomingAddress[] = Array.isArray(payload.addresses)
      ? payload.addresses
      : [];

    const addresses = await Promise.all(
      rawAddresses.map(async (addr, idx) => {
        const zipcode = String(addr.zipcode ?? "").trim();
        const country = String(addr.country ?? "IN").toUpperCase();
        const isIndia = country === "IN" || country === "INDIA" || country === "";
        const serviceable = isIndia ? await checkDelhiveryServiceability(zipcode) : false;

        return {
          id: String(addr.id ?? idx),
          zipcode,
          state_code: addr.state_code ?? "",
          country: addr.country ?? "IN",
          shipping_methods: [
            {
              id: "standard",
              name: "Standard Pan-India Shipping",
              description: "Flat ₹120 pan-India · Dispatched in 2 working days",
              serviceable,
              shipping_fee: serviceable ? FLAT_SHIPPING_FEE_PAISE : 0,
              cod: false,
              cod_fee: 0,
            },
          ],
        };
      })
    );

    return new Response(JSON.stringify({ addresses }), {
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("shipping-info error:", err);
    return new Response(
      JSON.stringify({ error: "Failed to calculate shipping info." }),
      { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  }
});

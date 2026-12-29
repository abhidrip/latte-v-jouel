// Supabase Edge Function: create-razorpay-order
// Deploy with: npx supabase functions deploy create-razorpay-order --no-verify-jwt
//
// Runs server-side so RAZORPAY_KEY_SECRET and order finalization never rely on browser trust.
// Supports:
// 1. Order creation (new): { mode: "magic" | "standard", cart_items, contact, shipping_address?, currency, receipt }
//    -> validates live stock & DB prices, creates Razorpay order, stages checkout_sessions row
// 2. Signature verification: { action: "verify", orderId, paymentId, signature }
//    -> verifies HMAC-SHA256 signature, fetches Razorpay order/payment details,
//       atomically creates paid order + deducts product stock + increments coupon usage,
//       and triggers send-order-email server-side once.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.6";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FLAT_SHIPPING_FEE_RUPEES = 120;
const FLAT_SHIPPING_FEE_PAISE = FLAT_SHIPPING_FEE_RUPEES * 100;

interface IncomingCartItem {
  productId?: string;
  name: string;
  price?: number;
  quantity: number;
  img?: string;
}

interface VerifiedOrderItem {
  product_id: string | null;
  name: string;
  price: number;
  quantity: number;
  img?: string;
}

interface ShippingAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
}

interface ProductRow {
  id: string;
  name: string;
  price: number | null;
  sold: boolean | null;
  stock: number | null;
  img: string | null;
}

function stripSizeSuffix(rawName: string): string {
  return rawName.replace(/\s*\(Size\s+[^)]+\)\s*$/i, "").trim();
}

function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length < 10) return String(raw || "").trim();
  return `+91${digits.slice(-10)}`;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const aa = a.toLowerCase();
  const bb = b.toLowerCase();
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) {
    diff |= aa.charCodeAt(i) ^ bb.charCodeAt(i);
  }
  return diff === 0;
}

function isUuid(val: unknown): val is string {
  return (
    typeof val === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
  );
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {
    const payload = await req.json();

    const keyId = Deno.env.get("RAZORPAY_KEY_ID") || "rzp_live_TwZdmzgdIbx55r";
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!keyId || !keySecret) {
      return new Response(
        JSON.stringify({ error: "Razorpay credentials not configured." }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const credentials = btoa(`${keyId}:${keySecret}`);
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey) : null;

    // ── Signature Verification + Atomic Order Finalization ────────────────────
    if (payload.action === "verify") {
      const orderId = payload.orderId || payload.order_id;
      const paymentId = payload.paymentId || payload.payment_id;
      const signature = payload.signature;

      if (!orderId || !paymentId || !signature) {
        return new Response(
          JSON.stringify({
            error: "Missing orderId, paymentId, or signature for verification.",
            isValid: false,
          }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const enc = new TextEncoder();
      const body = `${orderId}|${paymentId}`;
      const cryptoKey = await crypto.subtle.importKey(
        "raw",
        enc.encode(keySecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );

      const signatureBuffer = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(body));
      const computedHex = Array.from(new Uint8Array(signatureBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      const isValid = timingSafeEqualHex(computedHex, String(signature));
      if (!isValid) {
        return new Response(
          JSON.stringify({ isValid: false }),
          { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      // Fetch Razorpay order, payment, and staged checkout_session in parallel
      const [orderRes, paymentRes, sessionResult] = await Promise.all([
        fetch(`https://api.razorpay.com/v1/orders/${orderId}`, {
          headers: { Authorization: `Basic ${credentials}` },
        }).catch(() => null),
        fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
          headers: { Authorization: `Basic ${credentials}` },
        }).catch(() => null),
        supabaseAdmin
          ? supabaseAdmin
              .from("checkout_sessions")
              .select("*")
              .eq("razorpay_order_id", orderId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

      const orderData = orderRes && orderRes.ok ? await orderRes.json() : null;
      const paymentData = paymentRes && paymentRes.ok ? await paymentRes.json() : null;
      const session = sessionResult?.data ?? null;

      if (paymentData?.order_id && paymentData.order_id !== orderId) {
        return new Response(
          JSON.stringify({ error: "Payment does not match order.", isValid: false }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const customerDetails =
        paymentData?.customer_details || orderData?.customer_details || null;

      const rawShip = customerDetails?.shipping_address || null;
      const razorpayAddress: ShippingAddress | null = rawShip && String(rawShip.line1 ?? "").trim()
        ? {
            line1: String(rawShip.line1 ?? "").trim(),
            line2: String(rawShip.line2 ?? "").trim(),
            city: String(rawShip.city ?? "").trim(),
            state: String(rawShip.state ?? "").trim(),
            pincode: String(rawShip.zipcode ?? rawShip.pincode ?? "").trim(),
            country: String(rawShip.country ?? "India").trim() || "India",
          }
        : null;

      // Extract promotion / coupon details if applied in Magic Checkout
      const promo =
        (Array.isArray(orderData?.promotions) && orderData.promotions[0]) ||
        (Array.isArray(paymentData?.promotions) && paymentData.promotions[0]) ||
        null;

      const couponCode: string | null = promo?.code
        ? String(promo.code).trim().toUpperCase()
        : null;
      const discountPaise: number = Number(promo?.value ?? orderData?.discount ?? 0) || 0;
      const shippingFeePaise: number | null =
        typeof orderData?.shipping_fee === "number" ? orderData.shipping_fee : null;
      const totalPaidPaise: number | null =
        typeof paymentData?.amount === "number"
          ? paymentData.amount
          : typeof orderData?.amount_paid === "number"
            ? orderData.amount_paid
            : null;

      const paymentDetails = {
        customerName: rawShip?.name || customerDetails?.name || null,
        customerEmail: customerDetails?.email || paymentData?.email || null,
        customerPhone:
          rawShip?.contact || customerDetails?.contact || paymentData?.contact || null,
        shippingAddress: razorpayAddress,
        couponCode,
        discountPaise,
        shippingFeePaise,
        totalPaidPaise,
      };

      // If no staged checkout session (e.g., an in-flight legacy checkout tab), fall back gracefully
      if (!session || !supabaseAdmin) {
        if (couponCode && supabaseAdmin) {
          await supabaseAdmin
            .rpc("increment_coupon_usage", { p_code: couponCode })
            .catch((e) => console.error("Failed to increment coupon usage:", e));
        }
        return new Response(
          JSON.stringify({
            isValid: true,
            orderId: null,
            legacyFallback: true,
            paymentDetails,
          }),
          { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const finalName = String(
        paymentDetails.customerName || session.customer_name || "Customer"
      ).trim();
      const finalEmail = String(
        paymentDetails.customerEmail || session.customer_email || ""
      ).trim();
      const rawPhone = String(
        paymentDetails.customerPhone || session.customer_phone || ""
      ).trim();
      const finalPhone = normalizeIndianPhone(rawPhone);

      const sessionAddr = session.shipping_address as Partial<ShippingAddress> | null;
      const finalAddress: ShippingAddress =
        razorpayAddress ||
        (sessionAddr && sessionAddr.line1
          ? {
              line1: String(sessionAddr.line1 ?? "").trim(),
              line2: String(sessionAddr.line2 ?? "").trim(),
              city: String(sessionAddr.city ?? "").trim(),
              state: String(sessionAddr.state ?? "").trim(),
              pincode: String(sessionAddr.pincode ?? "").trim(),
              country: String(sessionAddr.country ?? "India").trim() || "India",
            }
          : {
              line1: "Selected via Razorpay Magic Checkout",
              line2: "",
              city: "",
              state: "",
              pincode: "",
              country: "India",
            });

      const subtotalRupees = Number(session.subtotal ?? 0);
      const shippingRupees =
        session.mode === "magic" && shippingFeePaise !== null
          ? Math.round(shippingFeePaise / 100)
          : Number(session.shipping_fee ?? FLAT_SHIPPING_FEE_RUPEES);
      const finalCouponCode: string | null =
        couponCode ||
        (session.coupon_code ? String(session.coupon_code).trim().toUpperCase() : null);
      const discountRupees =
        discountPaise > 0
          ? Math.round(discountPaise / 100)
          : Number(session.discount_amount ?? 0) || 0;
      const totalRupees =
        totalPaidPaise !== null
          ? Math.round(totalPaidPaise / 100)
          : Math.max(1, subtotalRupees - discountRupees) + shippingRupees;

      const { data: finalizedRows, error: finalizeErr } = await supabaseAdmin.rpc(
        "finalize_razorpay_order",
        {
          p_razorpay_order_id: orderId,
          p_razorpay_payment_id: paymentId,
          p_customer_name: finalName,
          p_customer_email: finalEmail || null,
          p_customer_phone: finalPhone,
          p_shipping_address: finalAddress,
          p_items: session.items ?? [],
          p_subtotal: subtotalRupees,
          p_shipping_fee: shippingRupees,
          p_discount_amount: discountRupees,
          p_coupon_code: finalCouponCode,
          p_total_amount: totalRupees,
        }
      );

      if (finalizeErr) {
        console.error("finalize_razorpay_order error:", finalizeErr);
        return new Response(
          JSON.stringify({
            error: "Payment verified but order could not be saved. Please WhatsApp us immediately.",
            isValid: true,
            orderId: null,
          }),
          { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const row = Array.isArray(finalizedRows) ? finalizedRows[0] : finalizedRows;
      const savedOrderId = row?.order_id as string;
      const alreadyExists = Boolean(row?.already_exists);

      // Fire order email server-side exactly once so closed browser tabs never lose alerts
      if (!alreadyExists && savedOrderId && supabaseUrl) {
        const emailItems = (Array.isArray(session.items) ? session.items : []).map(
          (i: VerifiedOrderItem) => ({
            name: i.name,
            price: Number(i.price),
            quantity: Number(i.quantity),
          })
        );
        await fetch(`${supabaseUrl}/functions/v1/send-order-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(serviceKey ? { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } : {}),
          },
          body: JSON.stringify({
            orderId: savedOrderId,
            customerName: finalName,
            customerEmail: finalEmail,
            customerPhone: finalPhone,
            address: finalAddress,
            items: emailItems,
            subtotal: subtotalRupees,
            shippingFee: shippingRupees,
            discountAmount: discountRupees,
            couponCode: finalCouponCode,
            grandTotal: totalRupees,
          }),
        }).catch((e) => console.error("Server-side send-order-email error:", e));
      }

      return new Response(
        JSON.stringify({
          isValid: true,
          orderId: savedOrderId,
          alreadyExists,
          paymentDetails,
        }),
        { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // ── Order Creation (with DB Price Verification + Live Stock Check) ────────
    const {
      mode = "standard",
      cart_items,
      coupon_code,
      contact,
      shipping_address,
      currency = "INR",
      receipt,
      amount: legacyAmount,
      line_items_total: legacyLineItemsTotal,
      line_items: legacyLineItems,
    } = payload as {
      mode?: "magic" | "standard";
      cart_items?: IncomingCartItem[];
      coupon_code?: string | null;
      contact?: { name?: string; email?: string; phone?: string };
      shipping_address?: Partial<ShippingAddress>;
      currency?: string;
      receipt?: string;
      amount?: number;
      line_items_total?: number;
      line_items?: Array<Record<string, unknown>>;
    };

    // Legacy fallback path (keeps in-flight older browser tabs working during rollout)
    if (!Array.isArray(cart_items) || cart_items.length === 0) {
      if (!legacyAmount || typeof legacyAmount !== "number" || legacyAmount < 100) {
        return new Response(
          JSON.stringify({ error: "Invalid cart or amount." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const legacyPayload: Record<string, unknown> = {
        amount: legacyAmount,
        currency,
        receipt: receipt ?? `receipt_${Date.now()}`,
        payment_capture: true,
      };
      if (typeof legacyLineItemsTotal === "number" && legacyLineItemsTotal >= 100) {
        legacyPayload.line_items_total = legacyLineItemsTotal;
      }
      if (Array.isArray(legacyLineItems) && legacyLineItems.length > 0) {
        legacyPayload.line_items = legacyLineItems;
      }

      const legacyRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(legacyPayload),
      });
      const legacyData = await legacyRes.json();
      if (!legacyRes.ok) {
        return new Response(
          JSON.stringify({ error: legacyData.error?.description ?? "Razorpay order creation failed." }),
          { status: legacyRes.status, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          order_id: legacyData.id,
          amount: legacyData.amount,
          currency: legacyData.currency,
          key_id: keyId,
        }),
        { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    if (!supabaseAdmin) {
      return new Response(
        JSON.stringify({ error: "Server database configuration missing." }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // Fetch authoritative products from DB (by UUID or fallback base name)
    const uuidIds = Array.from(
      new Set(cart_items.map((i) => i.productId).filter(isUuid))
    );
    const fallbackNames = Array.from(
      new Set(
        cart_items
          .filter((i) => !isUuid(i.productId))
          .map((i) => stripSizeSuffix(String(i.name ?? "")))
          .filter(Boolean)
      )
    );

    const productById = new Map<string, ProductRow>();
    const productByName = new Map<string, ProductRow>();

    if (uuidIds.length > 0) {
      const { data, error } = await supabaseAdmin
        .from("products")
        .select("id, name, price, sold, stock, img")
        .in("id", uuidIds);
      if (error) {
        console.error("Product lookup by id failed:", error);
        return new Response(
          JSON.stringify({ error: "Could not verify product availability right now." }),
          { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      for (const row of (data ?? []) as ProductRow[]) {
        productById.set(row.id, row);
        productByName.set(row.name.trim().toLowerCase(), row);
      }
    }

    if (fallbackNames.length > 0) {
      const { data, error } = await supabaseAdmin
        .from("products")
        .select("id, name, price, sold, stock, img")
        .in("name", fallbackNames);
      if (!error && data) {
        for (const row of data as ProductRow[]) {
          productById.set(row.id, row);
          productByName.set(row.name.trim().toLowerCase(), row);
        }
      }
    }

    const qtyByProductId = new Map<string, { qty: number; product: ProductRow }>();
    const verifiedItems: VerifiedOrderItem[] = [];
    let subtotalRupees = 0;

    for (const rawItem of cart_items) {
      const qty = Math.floor(Number(rawItem.quantity));
      if (!Number.isFinite(qty) || qty < 1) {
        return new Response(
          JSON.stringify({ error: "Invalid item quantity in cart." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const dbProduct =
        (isUuid(rawItem.productId) ? productById.get(rawItem.productId) : undefined) ||
        productByName.get(stripSizeSuffix(String(rawItem.name ?? "")).toLowerCase());

      if (!dbProduct) {
        return new Response(
          JSON.stringify({
            error: `"${rawItem.name}" is no longer available. Please remove it from your cart and try again.`,
          }),
          { status: 409, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const unitPrice = Number(dbProduct.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return new Response(
          JSON.stringify({
            error: `"${rawItem.name}" is currently unavailable for online checkout.`,
          }),
          { status: 409, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const prev = qtyByProductId.get(dbProduct.id);
      qtyByProductId.set(dbProduct.id, {
        qty: (prev?.qty ?? 0) + qty,
        product: dbProduct,
      });

      subtotalRupees += unitPrice * qty;
      verifiedItems.push({
        product_id: dbProduct.id,
        name: String(rawItem.name || dbProduct.name).trim(),
        price: unitPrice,
        quantity: qty,
        img: rawItem.img || dbProduct.img || undefined,
      });
    }

    // Validate live stock — NEVER disclose exact stock counts in error messages
    for (const { qty, product } of qtyByProductId.values()) {
      if (product.sold || product.stock === 0) {
        return new Response(
          JSON.stringify({
            error: `"${product.name}" is currently Out of Stock. Please remove it from your cart to continue.`,
          }),
          { status: 409, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      if (product.stock !== null && product.stock !== undefined && qty > product.stock) {
        return new Response(
          JSON.stringify({
            error: `The requested quantity for "${product.name}" is currently unavailable. Please lower the quantity in your cart.`,
          }),
          { status: 409, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
    }

    const subtotalPaise = Math.round(subtotalRupees * 100);
    if (subtotalPaise < 100) {
      return new Response(
        JSON.stringify({ error: "Order amount must be at least ₹1." }),
        { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const isMagic = mode === "magic";

    // Server-side coupon validation for Standard Checkout (Magic Checkout applies coupons via Razorpay API)
    let appliedCouponCode: string | null = null;
    let appliedDiscountRupees = 0;
    let appliedFreeShipping = false;

    if (!isMagic && typeof coupon_code === "string" && coupon_code.trim()) {
      const normalizedCode = coupon_code.trim().toUpperCase();
      const { data: coupon, error: couponErr } = await supabaseAdmin
        .from("coupons")
        .select("*")
        .eq("code", normalizedCode)
        .maybeSingle();

      if (couponErr || !coupon) {
        return new Response(
          JSON.stringify({ error: "Invalid coupon code. Please remove it and try again." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      const now = Date.now();
      const startsAt = new Date(coupon.valid_from).getTime();
      const endsAt = coupon.valid_until ? new Date(coupon.valid_until).getTime() : null;

      if (!coupon.is_active) {
        return new Response(
          JSON.stringify({ error: "This coupon is no longer active." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      if (Number.isFinite(startsAt) && startsAt > now) {
        return new Response(
          JSON.stringify({ error: "This coupon is not active yet." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      if (endsAt !== null && Number.isFinite(endsAt) && endsAt < now) {
        return new Response(
          JSON.stringify({ error: "This coupon has expired." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
        return new Response(
          JSON.stringify({ error: "This coupon has reached its usage limit." }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
      if (subtotalRupees < Number(coupon.min_order ?? 0)) {
        return new Response(
          JSON.stringify({
            error: `Add items worth ₹${Number(coupon.min_order).toLocaleString("en-IN")} or more to apply ${coupon.code}.`,
          }),
          { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      if (coupon.type === "free_shipping") {
        appliedFreeShipping = true;
        appliedDiscountRupees = 0;
        appliedCouponCode = String(coupon.code).toUpperCase();
      } else {
        let rawDiscountRupees = 0;
        if (coupon.type === "percentage") {
          rawDiscountRupees = Math.round((subtotalRupees * Number(coupon.value)) / 100);
          if (coupon.max_discount !== null && Number(coupon.max_discount) > 0) {
            rawDiscountRupees = Math.min(rawDiscountRupees, Math.round(Number(coupon.max_discount)));
          }
        } else {
          rawDiscountRupees = Math.round(Number(coupon.value));
        }

        // Keep product portion at least ₹1; flat ₹120 pan-India shipping always applies unless free_shipping coupon
        appliedDiscountRupees = Math.max(
          0,
          Math.min(rawDiscountRupees, Math.max(0, Math.round(subtotalRupees) - 1))
        );
        if (appliedDiscountRupees > 0) {
          appliedCouponCode = String(coupon.code).toUpperCase();
        }
      }
    }

    const effectiveShippingRupees = appliedFreeShipping ? 0 : FLAT_SHIPPING_FEE_RUPEES;
    const effectiveShippingPaise = effectiveShippingRupees * 100;

    const payableStandardPaise =
      Math.max(100, subtotalPaise - appliedDiscountRupees * 100) + effectiveShippingPaise;

    const orderPayload: Record<string, unknown> = {
      amount: isMagic ? subtotalPaise : payableStandardPaise,
      currency,
      receipt: receipt ?? `lj_${Date.now()}`,
      payment_capture: true,
    };

    if (isMagic) {
      orderPayload.line_items_total = subtotalPaise;
      orderPayload.line_items = verifiedItems.map((item, idx) => ({
        sku: `${item.product_id ?? "LJ"}-${idx + 1}`,
        name: item.name,
        price: Math.round(item.price * 100),
        offer_price: Math.round(item.price * 100),
        quantity: item.quantity,
        ...(item.img ? { image_url: item.img } : {}),
      }));
    }

    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(orderPayload),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Razorpay API error:", data);
      return new Response(
        JSON.stringify({
          error: data.error?.description ?? "Razorpay order creation failed.",
        }),
        { status: response.status, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // Stage checkout session server-side so verification is tamper-proof
    const cleanPhone = normalizeIndianPhone(String(contact?.phone ?? ""));
    const stagedAddress: ShippingAddress =
      shipping_address && shipping_address.line1
        ? {
            line1: String(shipping_address.line1 ?? "").trim(),
            line2: String(shipping_address.line2 ?? "").trim(),
            city: String(shipping_address.city ?? "").trim(),
            state: String(shipping_address.state ?? "").trim(),
            pincode: String(shipping_address.pincode ?? "").trim(),
            country: String(shipping_address.country ?? "India").trim() || "India",
          }
        : {
            line1: "",
            line2: "",
            city: "",
            state: "",
            pincode: "",
            country: "India",
          };

    const { error: sessionErr } = await supabaseAdmin.from("checkout_sessions").insert({
      razorpay_order_id: data.id,
      mode: isMagic ? "magic" : "standard",
      customer_name: String(contact?.name ?? "").trim(),
      customer_email: String(contact?.email ?? "").trim() || null,
      customer_phone: cleanPhone,
      shipping_address: stagedAddress,
      items: verifiedItems,
      subtotal: subtotalRupees,
      shipping_fee: effectiveShippingRupees,
      coupon_code: appliedCouponCode,
      discount_amount: appliedDiscountRupees,
    });

    if (sessionErr) {
      console.error("Failed to stage checkout_session:", sessionErr);
      return new Response(
        JSON.stringify({ error: "Could not initialize checkout session. Please try again." }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        order_id: data.id,
        amount: data.amount,
        currency: data.currency,
        key_id: keyId,
      }),
      { status: 200, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Edge function error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error." }),
      { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  }
});

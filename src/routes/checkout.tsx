import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useCart } from "../context/CartContext";
import { supabase } from "../lib/supabase";
import { MAGIC_CHECKOUT_ENABLED, normalizeIndianPhone } from "../lib/razorpay";
import { FLAT_SHIPPING_FEE } from "../lib/constants";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout — Lattév Jouel" },
      { name: "description", content: "Complete your order from Lattév Jouel." },
    ],
  }),
  component: CheckoutPage,
});

// ── Types ─────────────────────────────────────────────────────────────────────

declare global {
  interface Window {
    Razorpay: new (opts: RazorpayOptions) => RazorpayInstance;
  }
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  image?: string;
  one_click_checkout?: boolean;
  show_coupons?: boolean;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  handler: (r: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayInstance {
  open(): void;
}

type Step = "contact" | "address" | "review" | "payment";

interface ShippingAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
}

interface VerifiedPaymentDetails {
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  shippingAddress?: ShippingAddress | null;
  couponCode?: string | null;
  discountPaise?: number;
  shippingFeePaise?: number | null;
  totalPaidPaise?: number | null;
}

function loadRazorpay(useMagicCheckout: boolean): Promise<boolean> {
  const targetSrc = useMagicCheckout
    ? "https://checkout.razorpay.com/v1/magic-checkout.js"
    : "https://checkout.razorpay.com/v1/checkout.js";

  return new Promise((resolve) => {
    const existing = document.querySelector(`script[src="${targetSrc}"]`);
    if (existing && window.Razorpay) return resolve(true);

    const s = document.createElement("script");
    s.src = targetSrc;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

// ── Step indicator ────────────────────────────────────────────────────────────
const MAGIC_STEPS: { id: Step; label: string }[] = [
  { id: "contact", label: "Contact" },
  { id: "payment", label: "Address & Pay" },
];

const MANUAL_STEPS: { id: Step; label: string }[] = [
  { id: "contact", label: "Contact" },
  { id: "address", label: "Address" },
  { id: "review", label: "Review" },
  { id: "payment", label: "Payment" },
];

function StepBar({ current, steps }: { current: Step; steps: { id: Step; label: string }[] }) {
  const idx = steps.findIndex((s) => s.id === current);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: "2.5rem" }}>
      {steps.map((s, i) => (
        <div
          key={s.id}
          style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : 0 }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem" }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: "50%",
                background: i <= idx ? "var(--color-gold)" : "rgba(107,115,38,0.15)",
                color: i <= idx ? "#fff" : "var(--color-umber)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.72rem",
                fontWeight: 700,
                fontFamily: "'DM Sans', sans-serif",
                transition: "background 0.3s",
              }}
            >
              {i < idx ? "✓" : i + 1}
            </div>
            <span
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: "0.6rem",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: i <= idx ? "var(--color-gold)" : "var(--color-umber)",
                opacity: i <= idx ? 1 : 0.4,
                whiteSpace: "nowrap",
              }}
            >
              {s.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div
              style={{
                flex: 1,
                height: 1.5,
                background: i < idx ? "var(--color-gold)" : "rgba(107,115,38,0.15)",
                margin: "0 0.5rem",
                marginBottom: "1.2rem",
                transition: "background 0.3s",
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Form field ────────────────────────────────────────────────────────────────
function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  hint?: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
      <label
        htmlFor={id}
        style={{
          fontFamily: "'DM Sans', sans-serif",
          fontSize: "0.65rem",
          letterSpacing: "0.15em",
          textTransform: "uppercase",
          color: "var(--color-umber)",
          opacity: 0.55,
        }}
      >
        {label}
        {required && " *"}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        style={{
          padding: "0.75rem 1rem",
          fontFamily: "'DM Sans', sans-serif",
          fontSize: "0.88rem",
          color: "var(--color-umber)",
          background: "rgba(255,248,228,0.5)",
          border: "1.5px solid rgba(107,115,38,0.22)",
          borderRadius: 8,
          outline: "none",
          transition: "border-color 0.2s",
          width: "100%",
          boxSizing: "border-box",
        }}
        onFocus={(e) => {
          (e.target as HTMLElement).style.borderColor = "rgba(107,115,38,0.6)";
        }}
        onBlur={(e) => {
          (e.target as HTMLElement).style.borderColor = "rgba(107,115,38,0.22)";
        }}
      />
      {hint && (
        <span
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "0.65rem",
            color: "var(--color-umber)",
            opacity: 0.45,
          }}
        >
          {hint}
        </span>
      )}
    </div>
  );
}

// ── Order summary sidebar ─────────────────────────────────────────────────────
interface AppliedCoupon {
  code: string;
  discountRupees: number;
  freeShipping: boolean;
  description: string;
}

function OrderSidebar({
  items,
  subtotal,
  shipping,
  appliedCoupon,
  couponInput,
  onCouponInputChange,
  onApplyCoupon,
  onRemoveCoupon,
  couponLoading,
  couponError,
}: {
  items: { name: string; price: number; quantity: number; img?: string }[];
  subtotal: number;
  shipping: number;
  appliedCoupon: AppliedCoupon | null;
  couponInput: string;
  onCouponInputChange: (v: string) => void;
  onApplyCoupon: () => void;
  onRemoveCoupon: () => void;
  couponLoading: boolean;
  couponError: string;
}) {
  const discount = appliedCoupon?.discountRupees ?? 0;
  const effectiveShipping = appliedCoupon?.freeShipping ? 0 : shipping;
  const finalTotal = Math.max(1, subtotal - discount) + effectiveShipping;

  return (
    <div
      style={{
        background: "rgba(232,185,138,0.12)",
        border: "1px solid rgba(232,185,138,0.25)",
        borderRadius: 12,
        padding: "1.5rem",
      }}
    >
      <h3
        style={{
          fontFamily: "'Cormorant Garamond', serif",
          fontSize: "1.15rem",
          fontWeight: 400,
          color: "var(--color-umber)",
          marginBottom: "1.25rem",
        }}
      >
        Your Order
      </h3>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", marginBottom: "1.25rem" }}>
        {items.map((item) => (
          <div key={item.name} style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            {item.img && (
              <img
                src={item.img}
                alt={item.name}
                width={48}
                height={48}
                style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 6, flexShrink: 0 }}
              />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  color: "var(--color-umber)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.name}
              </div>
              <div
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.7rem",
                  color: "var(--color-umber)",
                  opacity: 0.5,
                }}
              >
                Qty {item.quantity}
              </div>
            </div>
            <div
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: "0.78rem",
                fontWeight: 600,
                color: "var(--color-umber)",
                flexShrink: 0,
              }}
            >
              ₹{(item.price * item.quantity).toLocaleString("en-IN")}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          borderTop: "1px solid rgba(107,115,38,0.15)",
          paddingTop: "1rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.4rem",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "0.75rem",
            color: "var(--color-umber)",
            opacity: 0.6,
          }}
        >
          <span>Subtotal</span>
          <span>₹{subtotal.toLocaleString("en-IN")}</span>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "0.75rem",
            color: "var(--color-umber)",
            opacity: 0.6,
          }}
        >
          <span>Shipping (Pan-India)</span>
          {effectiveShipping === 0 ? (
            <span style={{ color: "#2a7a1f", fontWeight: 700 }}>
              <span style={{ textDecoration: "line-through", opacity: 0.45, marginRight: "0.35rem", fontWeight: 400 }}>₹{shipping}</span>
              Free
            </span>
          ) : (
            <span>₹{effectiveShipping}</span>
          )}
        </div>
        {MAGIC_CHECKOUT_ENABLED ? (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.72rem",
              color: "var(--color-gold)",
              opacity: 0.85,
            }}
          >
            <span>Coupons</span>
            <span>Applied in next step</span>
          </div>
        ) : (
          <div style={{ marginTop: "0.55rem", paddingTop: "0.65rem", borderTop: "1px dashed rgba(107,115,38,0.18)" }}>
            {appliedCoupon ? (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.5rem",
                  background: "rgba(59,107,40,0.1)",
                  border: "1px solid rgba(59,107,40,0.22)",
                  borderRadius: 8,
                  padding: "0.5rem 0.7rem",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "0.72rem", fontWeight: 700, color: "#2a7a1f", letterSpacing: "0.06em" }}>
                    {appliedCoupon.code} applied
                  </div>
                  <div style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "0.64rem", color: "#2a7a1f", opacity: 0.85 }}>
                    {appliedCoupon.freeShipping
                      ? `Free pan-India shipping (saved ₹${shipping})`
                      : `You save ₹${appliedCoupon.discountRupees.toLocaleString("en-IN")}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRemoveCoupon}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.65rem",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: "#a03c3c",
                    flexShrink: 0,
                  }}
                >
                  Remove
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <label
                  htmlFor="checkout-coupon"
                  style={{
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.6rem",
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color: "var(--color-umber)",
                    opacity: 0.55,
                  }}
                >
                  Coupon Code
                </label>
                <div style={{ display: "flex", gap: "0.45rem" }}>
                  <input
                    id="checkout-coupon"
                    type="text"
                    value={couponInput}
                    onChange={(e) => onCouponInputChange(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onApplyCoupon();
                      }
                    }}
                    placeholder="Enter code"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "0.55rem 0.7rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.78rem",
                      color: "var(--color-umber)",
                      background: "rgba(255,248,228,0.65)",
                      border: "1px solid rgba(107,115,38,0.25)",
                      borderRadius: 7,
                      outline: "none",
                      letterSpacing: "0.06em",
                    }}
                  />
                  <button
                    type="button"
                    onClick={onApplyCoupon}
                    disabled={couponLoading || !couponInput.trim()}
                    style={{
                      padding: "0.55rem 0.9rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.66rem",
                      fontWeight: 700,
                      letterSpacing: "0.14em",
                      textTransform: "uppercase",
                      color: couponInput.trim() ? "#fff" : "var(--color-umber)",
                      background: couponInput.trim() ? "var(--color-gold)" : "rgba(107,115,38,0.15)",
                      border: "none",
                      borderRadius: 7,
                      cursor: couponLoading || !couponInput.trim() ? "not-allowed" : "pointer",
                      opacity: couponLoading ? 0.6 : 1,
                      flexShrink: 0,
                    }}
                  >
                    {couponLoading ? "…" : "Apply"}
                  </button>
                </div>
                {couponError && (
                  <span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "0.66rem", color: "#a03c3c" }}>
                    {couponError}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
        {!MAGIC_CHECKOUT_ENABLED && discount > 0 && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.75rem",
              color: "#2a7a1f",
              fontWeight: 600,
              marginTop: "0.2rem",
            }}
          >
            <span>Discount ({appliedCoupon?.code})</span>
            <span>−₹{discount.toLocaleString("en-IN")}</span>
          </div>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "1rem",
            fontWeight: 700,
            color: "var(--color-umber)",
            marginTop: "0.5rem",
            paddingTop: "0.5rem",
            borderTop: "1px solid rgba(107,115,38,0.15)",
          }}
        >
          <span>{MAGIC_CHECKOUT_ENABLED ? "Estimated Total" : "Total"}</span>
          <span>₹{finalTotal.toLocaleString("en-IN")}</span>
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
function CheckoutPage() {
  const { items, total, clearCart } = useCart();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>("contact");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pincode, setPincode] = useState("");
  const [processing, setProcessing] = useState(false);
  const [redirectingToOrder, setRedirectingToOrder] = useState(false);
  const completingOrderRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");

  const shipping = FLAT_SHIPPING_FEE;
  const discountRupees = !MAGIC_CHECKOUT_ENABLED ? (appliedCoupon?.discountRupees ?? 0) : 0;
  const effectiveShipping =
    !MAGIC_CHECKOUT_ENABLED && appliedCoupon?.freeShipping ? 0 : shipping;
  const grandTotal = Math.max(1, total - discountRupees) + effectiveShipping;
  const steps = MAGIC_CHECKOUT_ENABLED ? MAGIC_STEPS : MANUAL_STEPS;

  // Clear applied coupon if cart subtotal changes
  useEffect(() => {
    setAppliedCoupon(null);
    setCouponError("");
  }, [total]);

  // ── Apply coupon code (Standard Checkout) ──
  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCouponLoading(true);
    setCouponError("");
    try {
      const supabaseUrl =
        (import.meta.env.VITE_SUPABASE_URL as string) || "https://funbtudlvyvxweduqzrm.supabase.co";
      const supabaseKey =
        (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
        "sb_publishable_pFNBEndgp55azbQQ1Lkbyw_r8QcA1LE";
      const res = await fetch(`${supabaseUrl}/functions/v1/apply-promotions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ code, amount: Math.round(total * 100) }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.promotion) {
        setAppliedCoupon(null);
        setCouponError(data?.error?.description ?? "Invalid coupon code.");
        return;
      }
      const isFreeShipping =
        data.promotion.free_shipping === true ||
        data.promotion.value_type === "free_shipping";
      const discountAmt = isFreeShipping
        ? 0
        : Math.round(Number(data.promotion.value ?? 0) / 100);
      if (!isFreeShipping && discountAmt <= 0) {
        setAppliedCoupon(null);
        setCouponError("This coupon is not applicable to your cart.");
        return;
      }
      setAppliedCoupon({
        code: String(data.promotion.code).toUpperCase(),
        discountRupees: discountAmt,
        freeShipping: isFreeShipping,
        description: String(data.promotion.description ?? ""),
      });
      setCouponInput("");
      setCouponError("");
    } catch {
      setCouponError("Could not validate coupon right now. Please try again.");
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponError("");
  };

  // Redirect to cart if empty (never interrupt redirect to /order/$id after payment!)
  useEffect(() => {
    if (items.length === 0 && !completingOrderRef.current) {
      navigate({ to: "/cart" });
    }
  }, [items.length, navigate]);

  // Pre-fill verified phone if customer previously signed in on /my-orders
  useEffect(() => {
    supabase.auth
      .getUser()
      .then(({ data }) => {
        const verifiedPhone = data?.user?.phone;
        if (verifiedPhone) {
          setPhone((prev) => prev || verifiedPhone);
        }
      })
      .catch(() => {
        /* silent */
      });
  }, []);

  // Pincode auto-fill (used only in manual fallback mode)
  useEffect(() => {
    if (MAGIC_CHECKOUT_ENABLED || pincode.length !== 6) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pincode}`);
        const data = await res.json();
        if (data[0]?.Status === "Success") {
          const p = data[0].PostOffice[0];
          setCity((prev) => prev || p.Division);
          setState((prev) => prev || p.State);
        }
      } catch {
        /* silent */
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [pincode]);

  // ── Save order to Supabase ──
  const saveOrder = async (
    razorpayOrderId: string | null,
    razorpayPaymentId: string | null,
    status: string,
    verified?: VerifiedPaymentDetails | null
  ) => {
    const finalName = verified?.customerName?.trim() || name.trim();
    const finalEmail = verified?.customerEmail?.trim() || email.trim() || null;
    const rawPhone = verified?.customerPhone?.trim() || phone.trim();
    const finalPhone = normalizeIndianPhone(rawPhone) || rawPhone;

    const finalAddress: ShippingAddress =
      verified?.shippingAddress && verified.shippingAddress.line1
        ? verified.shippingAddress
        : MAGIC_CHECKOUT_ENABLED
          ? {
            line1: verified?.shippingAddress?.line1 || "Selected via Razorpay Magic Checkout",
            line2: verified?.shippingAddress?.line2 || "",
            city: verified?.shippingAddress?.city || "",
            state: verified?.shippingAddress?.state || "",
            pincode: verified?.shippingAddress?.pincode || "",
            country: verified?.shippingAddress?.country || "India",
          }
          : { line1, line2, city, state, pincode, country: "India" };

    const finalShipping =
      typeof verified?.shippingFeePaise === "number"
        ? Math.round(verified.shippingFeePaise / 100)
        : shipping;

    const finalDiscount =
      typeof verified?.discountPaise === "number" && verified.discountPaise > 0
        ? Math.round(verified.discountPaise / 100)
        : 0;

    const finalTotal =
      typeof verified?.totalPaidPaise === "number"
        ? Math.round(verified.totalPaidPaise / 100)
        : Math.max(1, total + finalShipping - finalDiscount);

    const { data, error } = await supabase
      .from("orders")
      .insert({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        customer_name: finalName,
        customer_email: finalEmail,
        customer_phone: finalPhone,
        shipping_address: finalAddress,
        items: items.map((i) => ({ name: i.name, price: i.price, quantity: i.quantity, img: i.img })),
        subtotal: total,
        shipping_fee: finalShipping,
        discount_amount: finalDiscount,
        coupon_code: verified?.couponCode ?? null,
        total_amount: finalTotal,
        status,
      })
      .select("id")
      .single();
    if (error) throw error;
    return {
      orderId: data.id as string,
      finalName,
      finalEmail: finalEmail || "",
      finalPhone,
      finalAddress,
      finalShipping,
      finalDiscount,
      couponCode: verified?.couponCode ?? null,
      finalTotal,
    };
  };

  // ── Send email notification (fire-and-forget) ──
  const notifyOrder = (saved: Awaited<ReturnType<typeof saveOrder>>) => {
    const supabaseUrl =
      (import.meta.env.VITE_SUPABASE_URL as string) || "https://funbtudlvyvxweduqzrm.supabase.co";
    const supabaseKey =
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
      "sb_publishable_pFNBEndgp55azbQQ1Lkbyw_r8QcA1LE";
    fetch(`${supabaseUrl}/functions/v1/send-order-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({
        orderId: saved.orderId,
        customerName: saved.finalName,
        customerEmail: saved.finalEmail,
        customerPhone: saved.finalPhone,
        address: saved.finalAddress,
        items: items.map((i) => ({ name: i.name, price: i.price, quantity: i.quantity })),
        subtotal: total,
        shippingFee: saved.finalShipping,
        discountAmount: saved.finalDiscount,
        couponCode: saved.couponCode,
        grandTotal: saved.finalTotal,
      }),
    }).catch(() => {
      /* email errors should never block checkout */
    });
  };

  // ── Razorpay payment (Magic Checkout or Standard fallback) ──
  const handleRazorpay = async () => {
    setProcessing(true);
    setErrorMsg("");
    try {
      const loaded = await loadRazorpay(MAGIC_CHECKOUT_ENABLED);
      if (!loaded) throw new Error("Could not load payment gateway. Check your internet connection.");

      const supabaseUrl =
        (import.meta.env.VITE_SUPABASE_URL as string) || "https://funbtudlvyvxweduqzrm.supabase.co";
      const supabaseKey =
        (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
        "sb_publishable_pFNBEndgp55azbQQ1Lkbyw_r8QcA1LE";

      const orderBody = {
        mode: MAGIC_CHECKOUT_ENABLED ? "magic" : "standard",
        currency: "INR",
        receipt: `lj_${Date.now()}`,
        coupon_code: !MAGIC_CHECKOUT_ENABLED ? appliedCoupon?.code ?? null : null,
        cart_items: items.map((i) => ({
          productId: i.productId,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          img: i.img,
        })),
        contact: {
          name: name.trim(),
          email: email.trim(),
          phone: normalizeIndianPhone(phone) || phone.trim(),
        },
        shipping_address: MAGIC_CHECKOUT_ENABLED
          ? undefined
          : {
              line1: line1.trim(),
              line2: line2.trim(),
              city: city.trim(),
              state: state.trim(),
              pincode: pincode.trim(),
              country: "India",
            },
      };

      const res = await fetch(`${supabaseUrl}/functions/v1/create-razorpay-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify(orderBody),
      });
      const rzpData = await res.json();
      if (!res.ok || !rzpData.order_id) {
        throw new Error(rzpData.error ?? "Payment setup failed. Please try again.");
      }

      const keyIdToUse = rzpData.key_id || "rzp_live_TwZdmzgdIbx55r";
      const logoUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}/lattev_transparent.webp`
          : "https://lattevjouel.com/lattev_transparent.webp";

      const normalizedPhone = normalizeIndianPhone(phone) || phone.trim();

      const rzp = new window.Razorpay({
        key: keyIdToUse,
        amount: rzpData.amount,
        currency: rzpData.currency,
        order_id: rzpData.order_id,
        name: "Lattév Jouel",
        description: `Order of ${items.length} piece${items.length > 1 ? "s" : ""}`,
        image: logoUrl,
        ...(MAGIC_CHECKOUT_ENABLED ? { one_click_checkout: true, show_coupons: true } : {}),
        prefill: {
          name: name.trim(),
          email: email.trim(),
          contact: normalizedPhone,
        },
        theme: { color: "#6B7326" },
        handler: async (response) => {
          try {
            const verifyRes = await fetch(`${supabaseUrl}/functions/v1/create-razorpay-order`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({
                action: "verify",
                orderId: rzpData.order_id,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.isValid) {
              throw new Error(
                verifyData.error ?? "Payment verification failed. Please contact us on WhatsApp."
              );
            }

            if (verifyData.orderId) {
              // Lock out empty-cart redirect before clearing cart so buyer lands on /order/$id
              completingOrderRef.current = true;
              setRedirectingToOrder(true);
              clearCart();
              navigate({ to: "/order/$id", params: { id: verifyData.orderId }, replace: true });
              return;
            }

            // Legacy fallback only if Edge Function had no staged checkout_session
            const saved = await saveOrder(
              rzpData.order_id,
              response.razorpay_payment_id,
              "paid",
              verifyData.paymentDetails ?? null
            );
            notifyOrder(saved);
            completingOrderRef.current = true;
            setRedirectingToOrder(true);
            clearCart();
            navigate({ to: "/order/$id", params: { id: saved.orderId }, replace: true });
          } catch (verifyErr) {
            setErrorMsg(
              verifyErr instanceof Error
                ? verifyErr.message
                : "Payment succeeded but we couldn't save your order. Please WhatsApp us immediately."
            );
            setProcessing(false);
          }
        },
        modal: { ondismiss: () => setProcessing(false) },
      });
      rzp.open();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setProcessing(false);
    }
  };

  // ── Step validation ──
  const phoneDigits = phone.replace(/\D/g, "");
  const pincodeDigits = pincode.replace(/\D/g, "");
  const contactOk = name.trim().length >= 2 && phoneDigits.length >= 10;
  const addressOk = line1.trim() && city.trim() && state.trim() && pincodeDigits.length === 6;

  const nextStep = () => {
    if (MAGIC_CHECKOUT_ENABLED) {
      if (step === "contact" && contactOk) setStep("payment");
      return;
    }
    if (step === "contact" && contactOk) setStep("address");
    else if (step === "address" && addressOk) setStep("review");
    else if (step === "review") setStep("payment");
  };

  const prevStep = () => {
    if (MAGIC_CHECKOUT_ENABLED) {
      if (step === "payment") setStep("contact");
      return;
    }
    if (step === "address") setStep("contact");
    else if (step === "review") setStep("address");
    else if (step === "payment") setStep("review");
  };

  if (redirectingToOrder) {
    return (
      <div
        style={{
          background: "var(--background)",
          color: "var(--foreground)",
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          textAlign: "center",
          gap: "1rem",
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: "50%",
            background: "linear-gradient(135deg, #4F5820, #6B7326)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1.6rem",
          }}
        >
          ✓
        </div>
        <h1
          className="font-display"
          style={{ fontSize: "clamp(1.8rem, 5vw, 2.6rem)", fontWeight: 300, color: "var(--color-umber)", margin: 0 }}
        >
          Order Placed!
        </h1>
        <p style={{ fontFamily: "'DM Sans', sans-serif", fontSize: "0.85rem", opacity: 0.65, margin: 0 }}>
          Taking you to your order confirmation…
        </p>
      </div>
    );
  }

  return (
    <div style={{ background: "var(--background)", color: "var(--foreground)", minHeight: "100vh" }}>
      {/* Nav */}
      <nav
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          padding: "1rem 2rem",
          background: "rgba(232,185,138,0.9)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          borderBottom: "1px solid rgba(107,115,38,0.18)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            maxWidth: 900,
            margin: "0 auto",
          }}
        >
          <Link
            to="/cart"
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.62rem",
              letterSpacing: "0.28em",
              textTransform: "uppercase",
              color: "var(--color-gold)",
              opacity: 0.8,
            }}
            className="hover:opacity-100 transition-opacity"
          >
            ← Cart
          </Link>
          <Link to="/" aria-label="Home">
            <img
              src="/lattev_transparent.webp"
              alt="Lattév Jouel"
              width={44}
              height={44}
              style={{ height: 44, width: "auto" }}
            />
          </Link>
          <div
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.62rem",
              letterSpacing: "0.25em",
              textTransform: "uppercase",
              color: "var(--color-gold)",
              opacity: 0.55,
            }}
          >
            Secure Checkout
          </div>
        </div>
      </nav>

      {/* Body */}
      <main style={{ maxWidth: 900, margin: "0 auto", padding: "7rem 1.5rem 4rem" }}>
        <h1
          className="font-display"
          style={{
            fontSize: "clamp(2rem, 5vw, 3rem)",
            fontWeight: 300,
            color: "var(--color-umber)",
            marginBottom: "0.5rem",
          }}
        >
          Checkout
        </h1>
        <p
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "0.75rem",
            color: "var(--color-umber)",
            opacity: 0.45,
            marginBottom: "2.5rem",
            letterSpacing: "0.05em",
          }}
        >
          {MAGIC_CHECKOUT_ENABLED
            ? "Quick phone OTP login, saved addresses & coupons powered by Razorpay"
            : "Prepaid checkout · Flat ₹120 pan-India shipping · Secured by 256-bit SSL"}
        </p>

        <div
          style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: "2.5rem", alignItems: "start" }}
          className="checkout-grid"
        >
          {/* Left: Steps */}
          <div>
            <StepBar current={step} steps={steps} />

            {/* ── Step 1: Contact ── */}
            {step === "contact" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                <Field
                  id="checkout-name"
                  label="Full Name"
                  value={name}
                  onChange={setName}
                  placeholder="Your full name"
                  required
                />
                <Field
                  id="checkout-phone"
                  label="Phone"
                  value={phone}
                  onChange={setPhone}
                  type="tel"
                  placeholder="10-digit mobile number"
                  required
                  hint={
                    MAGIC_CHECKOUT_ENABLED
                      ? "Used to fetch your saved Razorpay addresses via OTP & track orders"
                      : "We'll send order updates on WhatsApp"
                  }
                />
                <Field
                  id="checkout-email"
                  label="Email"
                  value={email}
                  onChange={setEmail}
                  type="email"
                  placeholder="you@example.com"
                  hint="Optional — for order confirmation email"
                />
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "0.5rem" }}>
                  <button
                    onClick={nextStep}
                    disabled={!contactOk}
                    style={{
                      padding: "0.9rem 2rem",
                      background: contactOk
                        ? "linear-gradient(135deg,#4F5820,#6B7326)"
                        : "rgba(107,115,38,0.2)",
                      color: contactOk ? "#fff" : "var(--color-umber)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      fontWeight: 700,
                      border: "none",
                      borderRadius: 8,
                      cursor: contactOk ? "pointer" : "not-allowed",
                      opacity: contactOk ? 1 : 0.5,
                      transition: "all 0.2s",
                    }}
                  >
                    Continue →
                  </button>
                </div>
              </div>
            )}

            {/* ── Step 2 (Manual Fallback Only): Address ── */}
            {!MAGIC_CHECKOUT_ENABLED && step === "address" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                <Field
                  id="checkout-line1"
                  label="Address Line 1"
                  value={line1}
                  onChange={setLine1}
                  placeholder="Flat / House No, Building, Street"
                  required
                />
                <Field
                  id="checkout-line2"
                  label="Address Line 2"
                  value={line2}
                  onChange={setLine2}
                  placeholder="Area, Landmark (optional)"
                />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                  <Field
                    id="checkout-pincode"
                    label="Pincode"
                    value={pincode}
                    onChange={setPincode}
                    type="tel"
                    placeholder="400001"
                    required
                    hint="City & state auto-fill"
                  />
                  <Field
                    id="checkout-city"
                    label="City"
                    value={city}
                    onChange={setCity}
                    placeholder="Mumbai"
                    required
                  />
                </div>
                <Field
                  id="checkout-state"
                  label="State"
                  value={state}
                  onChange={setState}
                  placeholder="Maharashtra"
                  required
                />
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "0.5rem" }}>
                  <button
                    onClick={prevStep}
                    style={{
                      padding: "0.9rem 1.5rem",
                      background: "transparent",
                      color: "var(--color-umber)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.15em",
                      textTransform: "uppercase",
                      fontWeight: 600,
                      border: "1px solid rgba(107,115,38,0.25)",
                      borderRadius: 8,
                      cursor: "pointer",
                    }}
                  >
                    ← Back
                  </button>
                  <button
                    onClick={nextStep}
                    disabled={!addressOk}
                    style={{
                      padding: "0.9rem 2rem",
                      background: addressOk
                        ? "linear-gradient(135deg,#4F5820,#6B7326)"
                        : "rgba(107,115,38,0.2)",
                      color: addressOk ? "#fff" : "var(--color-umber)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      fontWeight: 700,
                      border: "none",
                      borderRadius: 8,
                      cursor: addressOk ? "pointer" : "not-allowed",
                      opacity: addressOk ? 1 : 0.5,
                      transition: "all 0.2s",
                    }}
                  >
                    Continue →
                  </button>
                </div>
              </div>
            )}

            {/* ── Step 3 (Manual Fallback Only): Review ── */}
            {!MAGIC_CHECKOUT_ENABLED && step === "review" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
                <ReviewBlock title="Contact" onEdit={() => setStep("contact")}>
                  <div
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.82rem",
                      color: "var(--color-umber)",
                      opacity: 0.75,
                      lineHeight: 1.8,
                    }}
                  >
                    {name} · {phone}
                    {email && ` · ${email}`}
                  </div>
                </ReviewBlock>
                <ReviewBlock title="Ship to" onEdit={() => setStep("address")}>
                  <div
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.82rem",
                      color: "var(--color-umber)",
                      opacity: 0.75,
                      lineHeight: 1.8,
                    }}
                  >
                    {line1}
                    {line2 ? `, ${line2}` : ""}
                    <br />
                    {city}, {state} — {pincode}
                    <br />
                    India
                  </div>
                </ReviewBlock>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "0.5rem" }}>
                  <button
                    onClick={prevStep}
                    style={{
                      padding: "0.9rem 1.5rem",
                      background: "transparent",
                      color: "var(--color-umber)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.15em",
                      textTransform: "uppercase",
                      fontWeight: 600,
                      border: "1px solid rgba(107,115,38,0.25)",
                      borderRadius: 8,
                      cursor: "pointer",
                    }}
                  >
                    ← Back
                  </button>
                  <button
                    onClick={nextStep}
                    style={{
                      padding: "0.9rem 2rem",
                      background: "linear-gradient(135deg,#4F5820,#6B7326)",
                      color: "#fff",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      fontWeight: 700,
                      border: "none",
                      borderRadius: 8,
                      cursor: "pointer",
                    }}
                  >
                    Choose Payment →
                  </button>
                </div>
              </div>
            )}

            {/* ── Final Step: Payment / Magic Checkout ── */}
            {step === "payment" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
                {MAGIC_CHECKOUT_ENABLED && (
                  <ReviewBlock title="Contact" onEdit={() => setStep("contact")}>
                    <div
                      style={{
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.82rem",
                        color: "var(--color-umber)",
                        opacity: 0.75,
                        lineHeight: 1.8,
                      }}
                    >
                      {name} · {normalizeIndianPhone(phone) || phone}
                      {email && ` · ${email}`}
                    </div>
                  </ReviewBlock>
                )}

                {/* Payment info */}
                <div
                  style={{
                    background: "rgba(107,115,38,0.07)",
                    border: "2px solid var(--color-gold)",
                    borderRadius: 10,
                    padding: "1.1rem 1.25rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <div
                        style={{
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: "0.88rem",
                          fontWeight: 700,
                          color: "var(--color-umber)",
                          marginBottom: "0.25rem",
                        }}
                      >
                        {MAGIC_CHECKOUT_ENABLED
                          ? "Razorpay Magic Checkout"
                          : "Pay Now"}
                      </div>
                      <div
                        style={{
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: "0.74rem",
                          color: "var(--color-umber)",
                          opacity: 0.65,
                          lineHeight: 1.5,
                        }}
                      >
                        {MAGIC_CHECKOUT_ENABLED
                          ? "Prepaid orders only · Verify with phone OTP to select your saved address, apply coupons, and pay via UPI, Cards, or Net Banking."
                          : "Prepaid orders only · UPI · Cards · Net Banking · Wallets"}
                      </div>
                    </div>
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        border: "2px solid var(--color-gold)",
                        background: "var(--color-gold)",
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#fff" }} />
                    </div>
                  </div>
                  <div
                    style={{
                      marginTop: "0.6rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.62rem",
                      color: "var(--color-gold)",
                      opacity: 0.75,
                    }}
                  >
                    🔒 Secured by Razorpay · Saved addresses & coupons supported
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.6rem" }}>
                    {["UPI", "VISA", "MC", "RuPay", "NetBanking"].map((b) => (
                      <span
                        key={b}
                        style={{
                          padding: "0.15rem 0.5rem",
                          borderRadius: 4,
                          border: "1px solid rgba(107,115,38,0.2)",
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: "0.55rem",
                          fontWeight: 700,
                          letterSpacing: "0.06em",
                          color: "var(--color-umber)",
                          opacity: 0.55,
                        }}
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                </div>

                {errorMsg && (
                  <div
                    style={{
                      background: "rgba(160,60,60,0.08)",
                      border: "1px solid rgba(160,60,60,0.2)",
                      borderRadius: 8,
                      padding: "0.75rem 1rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.78rem",
                      color: "#a03c3c",
                    }}
                  >
                    {errorMsg}
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", marginTop: "0.5rem" }}>
                  <button
                    onClick={prevStep}
                    disabled={processing}
                    style={{
                      padding: "0.9rem 1.5rem",
                      background: "transparent",
                      color: "var(--color-umber)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.15em",
                      textTransform: "uppercase",
                      fontWeight: 600,
                      border: "1px solid rgba(107,115,38,0.25)",
                      borderRadius: 8,
                      cursor: "pointer",
                    }}
                  >
                    ← Back
                  </button>
                  <button
                    onClick={handleRazorpay}
                    disabled={processing}
                    style={{
                      flex: 1,
                      padding: "0.9rem 1.5rem",
                      background: processing
                        ? "rgba(79,88,32,0.4)"
                        : "linear-gradient(135deg,#4F5820,#6B7326)",
                      color: "#fff",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      fontWeight: 700,
                      border: "none",
                      borderRadius: 8,
                      cursor: processing ? "not-allowed" : "pointer",
                      transition: "all 0.2s",
                    }}
                  >
                    {processing
                      ? "Opening Checkout…"
                      : MAGIC_CHECKOUT_ENABLED
                        ? "Select Address & Pay →"
                        : `Pay ₹${grandTotal.toLocaleString("en-IN")} →`}
                  </button>
                </div>

                <p
                  style={{
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.65rem",
                    color: "var(--color-umber)",
                    opacity: 0.38,
                    textAlign: "center",
                  }}
                >
                  By placing your order you agree to our{" "}
                  <Link
                    to="/policies/terms"
                    style={{ color: "var(--color-gold)", textDecoration: "underline" }}
                  >
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link
                    to="/policies/returns"
                    style={{ color: "var(--color-gold)", textDecoration: "underline" }}
                  >
                    Returns Policy
                  </Link>
                  .
                </p>
              </div>
            )}
          </div>

          {/* Right: Order sidebar */}
          <div className="checkout-sidebar">
            <OrderSidebar
              items={items}
              subtotal={total}
              shipping={shipping}
              appliedCoupon={appliedCoupon}
              couponInput={couponInput}
              onCouponInputChange={(v) => {
                setCouponInput(v);
                if (couponError) setCouponError("");
              }}
              onApplyCoupon={handleApplyCoupon}
              onRemoveCoupon={handleRemoveCoupon}
              couponLoading={couponLoading}
              couponError={couponError}
            />
          </div>
        </div>
      </main>

      <style>{`
        @media (max-width: 700px) {
          .checkout-grid { grid-template-columns: 1fr !important; }
          .checkout-sidebar { order: -1; }
        }
      `}</style>
    </div>
  );
}

// ── Helper components ─────────────────────────────────────────────────────────
function ReviewBlock({
  title,
  onEdit,
  children,
}: {
  title: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        background: "rgba(232,185,138,0.08)",
        border: "1px solid rgba(232,185,138,0.2)",
        borderRadius: 10,
        padding: "1rem 1.25rem",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "0.5rem",
        }}
      >
        <span
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "0.65rem",
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            color: "var(--color-gold)",
            opacity: 0.8,
          }}
        >
          {title}
        </span>
        <button
          onClick={onEdit}
          style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: "0.65rem",
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "var(--color-gold)",
            background: "none",
            border: "none",
            cursor: "pointer",
            opacity: 0.7,
          }}
        >
          Edit
        </button>
      </div>
      {children}
    </div>
  );
}

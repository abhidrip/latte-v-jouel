import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Package,
  Phone,
  ArrowRight,
  LogOut,
  RefreshCw,
  Search,
  Copy,
  Check,
  Truck,
} from "lucide-react";
import { usePhoneOTP } from "../hooks/usePhoneOTP";
import { useMyOrders } from "../hooks/useMyOrders";
import { supabase } from "../lib/supabase";
import { WHATSAPP } from "../lib/constants";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "../components/ui/input-otp";

export const Route = createFileRoute("/my-orders")({
  head: () => ({
    meta: [
      { title: "Track Your Order — Lattév Jouel" },
      {
        name: "description",
        content: "Track your Lattév Jouel order instantly using your Order ID and mobile number.",
      },
    ],
  }),
  component: MyOrdersPage,
});

type TrackedOrderItem = { name: string; price: number; quantity: number; img?: string };
type TrackedOrder = {
  id: string;
  status: string;
  customer_name: string;
  items: TrackedOrderItem[];
  subtotal: number;
  shipping_fee: number;
  discount_amount?: number;
  coupon_code?: string | null;
  total_amount: number;
  tracking_number?: string | null;
  shipping_city?: string | null;
  shipping_state?: string | null;
  shipping_pincode?: string | null;
  created_at: string;
  updated_at?: string;
};

const PROGRESS_STEPS = [
  { key: "paid", label: "Confirmed" },
  { key: "processing", label: "Packing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
] as const;

function getProgressIndex(status: string): number {
  const s = (status || "").toLowerCase();
  if (s === "delivered") return 3;
  if (s === "shipped") return 2;
  if (s === "processing") return 1;
  if (s === "paid" || s === "cod_pending" || s === "pending") return 0;
  return -1; // cancelled / refunded / failed
}

function OrderTimeline({ status }: { status: string }) {
  const currentIdx = getProgressIndex(status);
  const s = (status || "").toLowerCase();

  if (currentIdx === -1) {
    return (
      <div
        style={{
          background: "rgba(160,60,60,0.08)",
          border: "1px solid rgba(160,60,60,0.2)",
          borderRadius: 10,
          padding: "0.85rem 1rem",
          fontFamily: "'DM Sans', sans-serif",
          fontSize: "0.8rem",
          color: "#a03c3c",
          textAlign: "center",
          fontWeight: 600,
        }}
      >
        This order is currently marked as {s === "refunded" ? "Refunded" : s === "cancelled" ? "Cancelled" : status}.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 0, padding: "0.5rem 0" }}>
      {PROGRESS_STEPS.map((st, idx) => {
        const done = idx <= currentIdx;
        const active = idx === currentIdx;
        return (
          <div
            key={st.key}
            style={{
              display: "flex",
              alignItems: "center",
              flex: idx < PROGRESS_STEPS.length - 1 ? 1 : 0,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.4rem", minWidth: 56 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  background: done ? "var(--color-gold)" : "rgba(107,115,38,0.14)",
                  color: done ? "#fff" : "var(--color-umber)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  fontFamily: "'DM Sans', sans-serif",
                  boxShadow: active ? "0 0 0 4px rgba(107,115,38,0.18)" : "none",
                }}
              >
                {idx < currentIdx ? "✓" : idx + 1}
              </div>
              <span
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.62rem",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: done ? "var(--color-gold)" : "var(--color-umber)",
                  opacity: done ? 1 : 0.45,
                  fontWeight: active ? 700 : 500,
                  textAlign: "center",
                }}
              >
                {st.label}
              </span>
            </div>
            {idx < PROGRESS_STEPS.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 2,
                  background: idx < currentIdx ? "var(--color-gold)" : "rgba(107,115,38,0.15)",
                  marginTop: -18,
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function MyOrdersPage() {
  const [mode, setMode] = useState<"track" | "otp">("track");

  // ── Instant Track by Order ID + Phone (no SMS needed) ──
  const [orderRef, setOrderRef] = useState("");
  const [trackPhone, setTrackPhone] = useState("");
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState("");
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(null);
  const [copiedTracking, setCopiedTracking] = useState(false);

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRef = orderRef.replace(/[^a-zA-Z0-9-]/g, "").trim();
    const phoneDigits = trackPhone.replace(/\D/g, "");
    if (cleanedRef.length < 8) {
      setTrackError("Please enter your 8-character Order ID (or full Order ID).");
      return;
    }
    if (phoneDigits.length < 10) {
      setTrackError("Please enter the 10-digit mobile number used at checkout.");
      return;
    }

    setTrackLoading(true);
    setTrackError("");
    try {
      const { data, error } = await supabase.rpc("track_order", {
        p_order_ref: cleanedRef,
        p_phone: phoneDigits,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) {
        setTrackedOrder(null);
        setTrackError(
          "No matching order found. Please double-check your Order ID and mobile number."
        );
        return;
      }
      setTrackedOrder(row as TrackedOrder);
    } catch {
      setTrackError("Could not check your order right now. Please try again.");
    } finally {
      setTrackLoading(false);
    }
  };

  const handleCopyTracking = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedTracking(true);
    setTimeout(() => setCopiedTracking(false), 1800);
  };

  // ── Secondary Phone OTP flow (works if SMS provider is enabled in Supabase) ──
  const {
    step,
    phoneInput,
    setPhoneInput,
    normalizedPhone,
    session,
    loading: otpLoading,
    error: otpError,
    cooldown,
    sendOtp,
    verifyOtp,
    signOut,
    editPhone,
  } = usePhoneOTP();

  const [otpCode, setOtpCode] = useState("");
  const {
    data: orders = [],
    isLoading: ordersLoading,
    isError: ordersError,
    error: ordersErrObj,
    refetch,
    isFetching,
  } = useMyOrders(mode === "otp" && step === "verified" ? session?.access_token : undefined);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOtp();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyOtp(otpCode);
  };

  const canTrack =
    orderRef.replace(/[^a-zA-Z0-9-]/g, "").length >= 8 &&
    trackPhone.replace(/\D/g, "").length >= 10 &&
    !trackLoading;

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
            maxWidth: 820,
            margin: "0 auto",
          }}
        >
          <Link
            to="/shop"
            search={{ category: "all" }}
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
            ← Collection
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
          <Link
            to="/cart"
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.62rem",
              letterSpacing: "0.25em",
              textTransform: "uppercase",
              color: "var(--color-gold)",
              opacity: 0.75,
            }}
            className="hover:opacity-100 transition-opacity"
          >
            Cart
          </Link>
        </div>
      </nav>

      {/* Main */}
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "7.5rem 1.5rem 6rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <div
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.6rem",
              letterSpacing: "0.35em",
              textTransform: "uppercase",
              color: "var(--color-gold)",
              marginBottom: "0.6rem",
            }}
          >
            Order Tracking
          </div>
          <h1
            className="font-display"
            style={{
              fontSize: "clamp(2.2rem, 5vw, 3.3rem)",
              fontWeight: 300,
              color: "var(--color-umber)",
              lineHeight: 1.08,
            }}
          >
            Track Your Order
          </h1>
          <p
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.85rem",
              color: "var(--color-umber)",
              opacity: 0.6,
              marginTop: "0.55rem",
            }}
          >
            Enter your Order ID and mobile number to see live status & shipping updates.
          </p>
        </div>

        {/* ── Instant Order Tracker Mode (Default) ── */}
        {mode === "track" && (
          <>
            {!trackedOrder ? (
              <form
                onSubmit={handleTrackOrder}
                style={{
                  maxWidth: 460,
                  margin: "0 auto",
                  background: "rgba(232,185,138,0.14)",
                  border: "1px solid rgba(107,115,38,0.2)",
                  borderRadius: 14,
                  padding: "2rem 1.75rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.2rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: "rgba(107,115,38,0.12)",
                      color: "var(--color-gold)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Search size={16} />
                  </div>
                  <div>
                    <div
                      style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: "1.2rem",
                        color: "var(--color-umber)",
                      }}
                    >
                      Find Your Order
                    </div>
                    <div
                      style={{
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.72rem",
                        color: "var(--color-umber)",
                        opacity: 0.55,
                      }}
                    >
                      Instant lookup — no password or OTP needed
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  <label
                    htmlFor="track-order-id"
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.65rem",
                      letterSpacing: "0.16em",
                      textTransform: "uppercase",
                      color: "var(--color-umber)",
                      opacity: 0.65,
                    }}
                  >
                    Order ID *
                  </label>
                  <input
                    id="track-order-id"
                    type="text"
                    placeholder="e.g. A1B2C3D4"
                    value={orderRef}
                    onChange={(e) => {
                      setOrderRef(e.target.value.toUpperCase());
                      if (trackError) setTrackError("");
                    }}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: "0.75rem 1rem",
                      fontFamily: "monospace",
                      fontSize: "0.92rem",
                      letterSpacing: "0.08em",
                      color: "var(--color-umber)",
                      background: "rgba(255,248,228,0.6)",
                      border: "1.5px solid rgba(107,115,38,0.22)",
                      borderRadius: 8,
                      outline: "none",
                    }}
                  />
                  <span
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.65rem",
                      color: "var(--color-umber)",
                      opacity: 0.5,
                    }}
                  >
                    The 8-character code shown on your confirmation screen or email (with or without #)
                  </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  <label
                    htmlFor="track-order-phone"
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.65rem",
                      letterSpacing: "0.16em",
                      textTransform: "uppercase",
                      color: "var(--color-umber)",
                      opacity: 0.65,
                    }}
                  >
                    Mobile Number *
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <span
                      style={{
                        padding: "0.75rem 0.85rem",
                        borderRadius: 8,
                        border: "1.5px solid rgba(107,115,38,0.22)",
                        background: "rgba(255,248,228,0.35)",
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.88rem",
                        color: "var(--color-umber)",
                        fontWeight: 600,
                      }}
                    >
                      +91
                    </span>
                    <input
                      id="track-order-phone"
                      type="tel"
                      inputMode="numeric"
                      placeholder="98765 43210"
                      value={trackPhone}
                      onChange={(e) => {
                        setTrackPhone(e.target.value);
                        if (trackError) setTrackError("");
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: "0.75rem 1rem",
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.92rem",
                        color: "var(--color-umber)",
                        background: "rgba(255,248,228,0.6)",
                        border: "1.5px solid rgba(107,115,38,0.22)",
                        borderRadius: 8,
                        outline: "none",
                      }}
                    />
                  </div>
                </div>

                {trackError && (
                  <div
                    style={{
                      background: "rgba(160,60,60,0.08)",
                      border: "1px solid rgba(160,60,60,0.2)",
                      borderRadius: 8,
                      padding: "0.65rem 0.9rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.76rem",
                      color: "#a03c3c",
                    }}
                  >
                    {trackError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!canTrack}
                  style={{
                    width: "100%",
                    padding: "0.95rem 1.5rem",
                    background: canTrack
                      ? "linear-gradient(135deg,#4F5820,#6B7326)"
                      : "rgba(107,115,38,0.25)",
                    color: "#fff",
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.74rem",
                    letterSpacing: "0.18em",
                    textTransform: "uppercase",
                    fontWeight: 700,
                    border: "none",
                    borderRadius: 8,
                    cursor: canTrack ? "pointer" : "not-allowed",
                  }}
                >
                  {trackLoading ? "Finding Order…" : "Track Order →"}
                </button>
              </form>
            ) : (
              /* ── Tracked Order Result ── */
              <div
                style={{
                  background: "rgba(232,185,138,0.12)",
                  border: "1px solid rgba(107,115,38,0.22)",
                  borderRadius: 14,
                  padding: "1.75rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.5rem",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.6rem",
                        letterSpacing: "0.2em",
                        textTransform: "uppercase",
                        color: "var(--color-gold)",
                      }}
                    >
                      Order ID
                    </div>
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: "1.05rem",
                        fontWeight: 700,
                        color: "var(--color-umber)",
                      }}
                    >
                      #{trackedOrder.id.split("-")[0].toUpperCase()}
                    </div>
                    <div
                      style={{
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.72rem",
                        color: "var(--color-umber)",
                        opacity: 0.55,
                        marginTop: "0.15rem",
                      }}
                    >
                      Placed on{" "}
                      {new Date(trackedOrder.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </div>
                  </div>
                  <StatusPill status={trackedOrder.status} />
                </div>

                {/* Live Progress Bar */}
                <div
                  style={{
                    background: "rgba(255,248,228,0.45)",
                    border: "1px solid rgba(107,115,38,0.14)",
                    borderRadius: 10,
                    padding: "1.1rem 1rem 0.9rem",
                  }}
                >
                  <OrderTimeline status={trackedOrder.status} />
                </div>

                {/* Courier Tracking Number */}
                {trackedOrder.tracking_number && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.75rem",
                      background: "rgba(107,115,38,0.09)",
                      border: "1px solid rgba(107,115,38,0.22)",
                      borderRadius: 10,
                      padding: "0.9rem 1.1rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                      <Truck size={18} style={{ color: "var(--color-gold)" }} />
                      <div>
                        <div
                          style={{
                            fontFamily: "'DM Sans', sans-serif",
                            fontSize: "0.6rem",
                            letterSpacing: "0.16em",
                            textTransform: "uppercase",
                            color: "var(--color-gold)",
                          }}
                        >
                          Courier Tracking ID
                        </div>
                        <div
                          style={{
                            fontFamily: "monospace",
                            fontSize: "0.92rem",
                            fontWeight: 700,
                            color: "var(--color-umber)",
                          }}
                        >
                          {trackedOrder.tracking_number}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyTracking(trackedOrder.tracking_number!)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        padding: "0.45rem 0.85rem",
                        borderRadius: 7,
                        border: "1px solid rgba(107,115,38,0.3)",
                        background: "rgba(255,248,228,0.6)",
                        color: "var(--color-umber)",
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.68rem",
                        fontWeight: 600,
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        cursor: "pointer",
                      }}
                    >
                      {copiedTracking ? <Check size={13} /> : <Copy size={13} />}
                      {copiedTracking ? "Copied" : "Copy"}
                    </button>
                  </div>
                )}

                {/* Items */}
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  {(trackedOrder.items ?? []).map((item, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      {item.img && (
                        <img
                          src={item.img}
                          alt={item.name}
                          width={46}
                          height={46}
                          style={{
                            width: 46,
                            height: 46,
                            objectFit: "cover",
                            borderRadius: 6,
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontFamily: "'DM Sans', sans-serif",
                            fontSize: "0.82rem",
                            fontWeight: 600,
                            color: "var(--color-umber)",
                          }}
                        >
                          {item.name}
                        </div>
                        <div
                          style={{
                            fontFamily: "'DM Sans', sans-serif",
                            fontSize: "0.7rem",
                            color: "var(--color-umber)",
                            opacity: 0.55,
                          }}
                        >
                          Qty {item.quantity} × ₹{Number(item.price).toLocaleString("en-IN")}
                        </div>
                      </div>
                      <div
                        style={{
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: "0.82rem",
                          fontWeight: 600,
                          color: "var(--color-umber)",
                        }}
                      >
                        ₹{(Number(item.price) * Number(item.quantity)).toLocaleString("en-IN")}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Summary */}
                <div
                  style={{
                    borderTop: "1px solid rgba(107,115,38,0.16)",
                    paddingTop: "0.9rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.35rem",
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.76rem",
                    color: "var(--color-umber)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.65 }}>
                    <span>Subtotal</span>
                    <span>₹{Number(trackedOrder.subtotal).toLocaleString("en-IN")}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", opacity: 0.65 }}>
                    <span>Shipping</span>
                    <span>
                      {Number(trackedOrder.shipping_fee) === 0
                        ? "Free"
                        : `₹${Number(trackedOrder.shipping_fee).toLocaleString("en-IN")}`}
                    </span>
                  </div>
                  {Number(trackedOrder.discount_amount ?? 0) > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#2a7a1f", fontWeight: 600 }}>
                      <span>
                        Discount{trackedOrder.coupon_code ? ` (${trackedOrder.coupon_code})` : ""}
                      </span>
                      <span>−₹{Number(trackedOrder.discount_amount).toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      marginTop: "0.25rem",
                    }}
                  >
                    <span>Total Paid</span>
                    <span>₹{Number(trackedOrder.total_amount).toLocaleString("en-IN")}</span>
                  </div>
                  {(trackedOrder.shipping_city || trackedOrder.shipping_state || trackedOrder.shipping_pincode) && (
                    <div style={{ opacity: 0.55, marginTop: "0.4rem", fontSize: "0.72rem" }}>
                      Delivering to{" "}
                      {[trackedOrder.shipping_city, trackedOrder.shipping_state]
                        .filter(Boolean)
                        .join(", ")}
                      {trackedOrder.shipping_pincode ? ` — ${trackedOrder.shipping_pincode}` : ""}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
                  <Link
                    to="/order/$id"
                    params={{ id: trackedOrder.id }}
                    style={{
                      padding: "0.8rem 1.4rem",
                      borderRadius: 8,
                      background: "linear-gradient(135deg,#4F5820,#6B7326)",
                      color: "#fff",
                      textDecoration: "none",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.14em",
                      textTransform: "uppercase",
                      fontWeight: 700,
                    }}
                  >
                    View Full Receipt →
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackedOrder(null);
                      setTrackError("");
                    }}
                    style={{
                      padding: "0.8rem 1.25rem",
                      borderRadius: 8,
                      border: "1px solid rgba(107,115,38,0.28)",
                      background: "transparent",
                      color: "var(--color-umber)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.7rem",
                      letterSpacing: "0.12em",
                      textTransform: "uppercase",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Track Another Order
                  </button>
                  <a
                    href={`https://wa.me/${WHATSAPP.phone}?text=${encodeURIComponent(`Hi! I'm checking on my order #${trackedOrder.id.split("-")[0].toUpperCase()} on lattevjouel.com.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      marginLeft: "auto",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      color: "var(--color-gold)",
                      textDecoration: "underline",
                    }}
                  >
                    Need help? WhatsApp us
                  </a>
                </div>
              </div>
            )}

            {/* Helpful note + optional OTP fallback */}
            <div
              style={{
                textAlign: "center",
                marginTop: "1.75rem",
                fontFamily: "'DM Sans', sans-serif",
                fontSize: "0.76rem",
                color: "var(--color-umber)",
                opacity: 0.65,
                lineHeight: 1.8,
              }}
            >
              Lost your Order ID?{" "}
              <a
                href={`https://wa.me/${WHATSAPP.phone}?text=${encodeURIComponent("Hi! I lost my Order ID on lattevjouel.com — can you help me check my order?")}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--color-gold)", textDecoration: "underline" }}
              >
                Message us on WhatsApp
              </a>
              .
              <div style={{ marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setMode("otp")}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--color-umber)",
                    opacity: 0.55,
                    fontSize: "0.7rem",
                    textDecoration: "underline",
                    cursor: "pointer",
                  }}
                >
                  View all orders with Phone OTP instead
                </button>
              </div>
            </div>
          </>
        )}

        {/* ── Secondary SMS OTP Mode ── */}
        {mode === "otp" && (
          <>
            <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
              <button
                type="button"
                onClick={() => setMode("track")}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-gold)",
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.72rem",
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  textDecoration: "underline",
                  cursor: "pointer",
                }}
              >
                ← Back to instant Order ID lookup
              </button>
            </div>

            {step === "checking" && (
              <div
                style={{
                  textAlign: "center",
                  padding: "3rem 1rem",
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.78rem",
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                  opacity: 0.45,
                }}
              >
                Checking session…
              </div>
            )}

            {step === "phone" && (
              <form
                onSubmit={handleSendOtp}
                style={{
                  maxWidth: 440,
                  margin: "0 auto",
                  background: "rgba(232,185,138,0.14)",
                  border: "1px solid rgba(107,115,38,0.2)",
                  borderRadius: 14,
                  padding: "2rem 1.75rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.25rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: "rgba(107,115,38,0.12)",
                      color: "var(--color-gold)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Phone size={16} />
                  </div>
                  <div>
                    <div
                      style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: "1.2rem",
                        color: "var(--color-umber)",
                      }}
                    >
                      Sign in with Phone
                    </div>
                    <div
                      style={{
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.72rem",
                        color: "var(--color-umber)",
                        opacity: 0.55,
                      }}
                    >
                      We'll send a 6-digit OTP via SMS
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span
                    style={{
                      padding: "0.75rem 0.85rem",
                      borderRadius: 8,
                      border: "1.5px solid rgba(107,115,38,0.22)",
                      background: "rgba(255,248,228,0.35)",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.88rem",
                      color: "var(--color-umber)",
                      fontWeight: 600,
                    }}
                  >
                    +91
                  </span>
                  <input
                    id="my-orders-phone"
                    type="tel"
                    inputMode="numeric"
                    placeholder="98765 43210"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    style={{
                      flex: 1,
                      padding: "0.75rem 1rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.92rem",
                      color: "var(--color-umber)",
                      background: "rgba(255,248,228,0.6)",
                      border: "1.5px solid rgba(107,115,38,0.22)",
                      borderRadius: 8,
                      outline: "none",
                    }}
                  />
                </div>

                {otpError && (
                  <div
                    style={{
                      background: "rgba(160,60,60,0.08)",
                      border: "1px solid rgba(160,60,60,0.2)",
                      borderRadius: 8,
                      padding: "0.65rem 0.9rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.76rem",
                      color: "#a03c3c",
                    }}
                  >
                    {otpError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={otpLoading || phoneInput.replace(/\D/g, "").length < 10}
                  style={{
                    width: "100%",
                    padding: "0.95rem 1.5rem",
                    background:
                      phoneInput.replace(/\D/g, "").length >= 10 && !otpLoading
                        ? "linear-gradient(135deg,#4F5820,#6B7326)"
                        : "rgba(107,115,38,0.25)",
                    color: "#fff",
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.74rem",
                    letterSpacing: "0.18em",
                    textTransform: "uppercase",
                    fontWeight: 700,
                    border: "none",
                    borderRadius: 8,
                    cursor:
                      phoneInput.replace(/\D/g, "").length >= 10 && !otpLoading
                        ? "pointer"
                        : "not-allowed",
                  }}
                >
                  {otpLoading ? "Sending OTP…" : "Send OTP →"}
                </button>
              </form>
            )}

            {step === "otp" && (
              <form
                onSubmit={handleVerifyOtp}
                style={{
                  maxWidth: 440,
                  margin: "0 auto",
                  background: "rgba(232,185,138,0.14)",
                  border: "1px solid rgba(107,115,38,0.2)",
                  borderRadius: 14,
                  padding: "2rem 1.75rem",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "1.25rem",
                }}
              >
                <div style={{ textAlign: "center" }}>
                  <div
                    style={{
                      fontFamily: "'Cormorant Garamond', serif",
                      fontSize: "1.3rem",
                      color: "var(--color-umber)",
                    }}
                  >
                    Enter Verification Code
                  </div>
                  <div
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.78rem",
                      color: "var(--color-umber)",
                      opacity: 0.65,
                      marginTop: "0.3rem",
                    }}
                  >
                    Sent to <strong>{normalizedPhone}</strong>{" "}
                    <button
                      type="button"
                      onClick={editPhone}
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--color-gold)",
                        textDecoration: "underline",
                        cursor: "pointer",
                        fontSize: "0.75rem",
                      }}
                    >
                      Change
                    </button>
                  </div>
                </div>

                <InputOTP maxLength={6} value={otpCode} onChange={(val) => setOtpCode(val)}>
                  <InputOTPGroup>
                    {[0, 1, 2, 3, 4, 5].map((index) => (
                      <InputOTPSlot
                        key={index}
                        index={index}
                        className="h-11 w-10 border-[rgba(107,115,38,0.3)] bg-[rgba(255,248,228,0.65)] text-[var(--color-umber)] font-semibold"
                      />
                    ))}
                  </InputOTPGroup>
                </InputOTP>

                {otpError && (
                  <div
                    style={{
                      width: "100%",
                      background: "rgba(160,60,60,0.08)",
                      border: "1px solid rgba(160,60,60,0.2)",
                      borderRadius: 8,
                      padding: "0.65rem 0.9rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.76rem",
                      color: "#a03c3c",
                      textAlign: "center",
                    }}
                  >
                    {otpError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={otpLoading || otpCode.length !== 6}
                  style={{
                    width: "100%",
                    padding: "0.95rem 1.5rem",
                    background:
                      otpCode.length === 6 && !otpLoading
                        ? "linear-gradient(135deg,#4F5820,#6B7326)"
                        : "rgba(107,115,38,0.25)",
                    color: "#fff",
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.74rem",
                    letterSpacing: "0.18em",
                    textTransform: "uppercase",
                    fontWeight: 700,
                    border: "none",
                    borderRadius: 8,
                    cursor: otpCode.length === 6 && !otpLoading ? "pointer" : "not-allowed",
                  }}
                >
                  {otpLoading ? "Verifying…" : "Verify & View Orders →"}
                </button>

                <button
                  type="button"
                  disabled={cooldown > 0 || otpLoading}
                  onClick={() => sendOtp(normalizedPhone ?? undefined)}
                  style={{
                    background: "none",
                    border: "none",
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.74rem",
                    color: "var(--color-gold)",
                    opacity: cooldown > 0 ? 0.5 : 0.9,
                    cursor: cooldown > 0 ? "default" : "pointer",
                  }}
                >
                  {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
                </button>
              </form>
            )}

            {step === "verified" && (
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                    background: "rgba(107,115,38,0.08)",
                    border: "1px solid rgba(107,115,38,0.18)",
                    borderRadius: 10,
                    padding: "0.85rem 1.15rem",
                    marginBottom: "1.75rem",
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.78rem",
                      color: "var(--color-umber)",
                    }}
                  >
                    Signed in as <strong>{normalizedPhone}</strong>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.9rem" }}>
                    <button
                      type="button"
                      onClick={() => refetch()}
                      disabled={isFetching}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        background: "none",
                        border: "none",
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.7rem",
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        color: "var(--color-gold)",
                        cursor: "pointer",
                      }}
                    >
                      <RefreshCw size={13} />
                      {isFetching ? "Refreshing…" : "Refresh"}
                    </button>
                    <button
                      type="button"
                      onClick={signOut}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        background: "none",
                        border: "1px solid rgba(107,115,38,0.25)",
                        borderRadius: 6,
                        padding: "0.35rem 0.65rem",
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: "0.68rem",
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        color: "var(--color-umber)",
                        cursor: "pointer",
                      }}
                    >
                      <LogOut size={12} />
                      Switch Number
                    </button>
                  </div>
                </div>

                {ordersLoading ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "3.5rem 1rem",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.8rem",
                      letterSpacing: "0.18em",
                      textTransform: "uppercase",
                      opacity: 0.45,
                    }}
                  >
                    Loading your orders…
                  </div>
                ) : ordersError ? (
                  <div
                    style={{
                      background: "rgba(160,60,60,0.08)",
                      border: "1px solid rgba(160,60,60,0.2)",
                      borderRadius: 12,
                      padding: "1.5rem",
                      textAlign: "center",
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.84rem",
                      color: "#a03c3c",
                    }}
                  >
                    {ordersErrObj instanceof Error ? ordersErrObj.message : "Could not load orders."}
                  </div>
                ) : orders.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "3.5rem 1.5rem",
                      background: "rgba(232,185,138,0.1)",
                      border: "1px solid rgba(232,185,138,0.22)",
                      borderRadius: 14,
                    }}
                  >
                    <Package size={24} style={{ color: "var(--color-gold)", margin: "0 auto 1rem" }} />
                    <h2
                      style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: "1.5rem",
                        fontWeight: 400,
                        color: "var(--color-umber)",
                      }}
                    >
                      No orders found for this number
                    </h2>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    {orders.map((order) => {
                      const dateLabel = new Date(order.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      });
                      const itemCount = order.items.reduce((sum, i) => sum + (i.quantity || 1), 0);
                      return (
                        <Link
                          key={order.id}
                          to="/order/$id"
                          params={{ id: order.id }}
                          style={{
                            display: "block",
                            textDecoration: "none",
                            background: "rgba(232,185,138,0.1)",
                            border: "1px solid rgba(107,115,38,0.2)",
                            borderRadius: 12,
                            padding: "1.25rem",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: "0.5rem",
                              marginBottom: "0.75rem",
                            }}
                          >
                            <div>
                              <span
                                style={{
                                  fontFamily: "monospace",
                                  fontSize: "0.85rem",
                                  fontWeight: 700,
                                  color: "var(--color-umber)",
                                }}
                              >
                                #{order.id.split("-")[0].toUpperCase()}
                              </span>
                              <span
                                style={{
                                  fontFamily: "'DM Sans', sans-serif",
                                  fontSize: "0.74rem",
                                  color: "var(--color-umber)",
                                  opacity: 0.55,
                                  marginLeft: "0.65rem",
                                }}
                              >
                                {dateLabel}
                              </span>
                            </div>
                            <StatusPill status={order.status} />
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "0.75rem",
                            }}
                          >
                            <div
                              style={{
                                fontFamily: "'DM Sans', sans-serif",
                                fontSize: "0.8rem",
                                color: "var(--color-umber)",
                              }}
                            >
                              {itemCount} {itemCount === 1 ? "piece" : "pieces"} · ₹
                              {Number(order.total_amount).toLocaleString("en-IN")}
                              {order.tracking_number ? ` · Tracking: ${order.tracking_number}` : ""}
                            </div>
                            <div
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.3rem",
                                fontFamily: "'DM Sans', sans-serif",
                                fontSize: "0.72rem",
                                letterSpacing: "0.1em",
                                textTransform: "uppercase",
                                color: "var(--color-gold)",
                                fontWeight: 600,
                              }}
                            >
                              Details <ArrowRight size={13} />
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    paid: { label: "Confirmed", bg: "rgba(40,167,69,0.12)", color: "#2a7a1f" },
    cod_pending: { label: "COD Pending", bg: "rgba(185,120,40,0.12)", color: "#b97828" },
    pending: { label: "Pending", bg: "rgba(107,115,38,0.1)", color: "#4f5820" },
    processing: { label: "Packing", bg: "rgba(40,100,200,0.1)", color: "#2864c8" },
    shipped: { label: "Shipped", bg: "rgba(40,100,200,0.12)", color: "#2864c8" },
    delivered: { label: "Delivered", bg: "rgba(40,167,69,0.15)", color: "#2a7a1f" },
    cancelled: { label: "Cancelled", bg: "rgba(160,60,60,0.1)", color: "#a03c3c" },
    refunded: { label: "Refunded", bg: "rgba(160,60,60,0.1)", color: "#a03c3c" },
  };
  const s = map[status] ?? { label: status, bg: "rgba(107,115,38,0.1)", color: "#4f5820" };
  return (
    <span
      style={{
        display: "inline-block",
        padding: "0.2rem 0.65rem",
        borderRadius: 999,
        background: s.bg,
        color: s.color,
        fontFamily: "'DM Sans', sans-serif",
        fontSize: "0.65rem",
        fontWeight: 700,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
      }}
    >
      {s.label}
    </span>
  );
}

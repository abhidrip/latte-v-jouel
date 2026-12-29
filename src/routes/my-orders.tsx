import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Package, Phone, ArrowRight, LogOut, RefreshCw } from "lucide-react";
import { usePhoneOTP } from "../hooks/usePhoneOTP";
import { useMyOrders } from "../hooks/useMyOrders";
import { WHATSAPP } from "../lib/constants";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "../components/ui/input-otp";

export const Route = createFileRoute("/my-orders")({
  head: () => ({
    meta: [
      { title: "My Orders — Lattév Jouel" },
      {
        name: "description",
        content: "Sign in with your phone number to view and track your Lattév Jouel orders.",
      },
    ],
  }),
  component: MyOrdersPage,
});

function MyOrdersPage() {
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
  } = useMyOrders(step === "verified" ? session?.access_token : undefined);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOtp();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyOtp(otpCode);
  };

  return (
    <div
      style={{ background: "var(--background)", color: "var(--foreground)", minHeight: "100vh" }}
    >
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
        <div style={{ textAlign: "center", marginBottom: "2.5rem" }}>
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
            Customer Portal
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
            My Orders
          </h1>
          <p
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: "0.85rem",
              color: "var(--color-umber)",
              opacity: 0.58,
              marginTop: "0.55rem",
            }}
          >
            Verify your phone number to view and track your purchases.
          </p>
        </div>

        {/* Checking existing session */}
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

        {/* Step 1: Enter Phone */}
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

            <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
              <label
                htmlFor="my-orders-phone"
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: "0.65rem",
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: "var(--color-umber)",
                  opacity: 0.6,
                }}
              >
                Mobile Number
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

        {/* Step 2: Enter OTP */}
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

        {/* Step 3: Orders List */}
        {step === "verified" && (
          <div>
            {/* Signed-in bar */}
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
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: "50%",
                    border: "1px solid rgba(107,115,38,0.25)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--color-gold)",
                    marginBottom: "1rem",
                  }}
                >
                  <Package size={24} />
                </div>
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
                <p
                  style={{
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: "0.82rem",
                    color: "var(--color-umber)",
                    opacity: 0.55,
                    marginTop: "0.45rem",
                    marginBottom: "1.75rem",
                  }}
                >
                  Used a different phone number at checkout? Try switching numbers or reach out on
                  WhatsApp.
                </p>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: "1rem",
                    flexWrap: "wrap",
                  }}
                >
                  <Link to="/shop" search={{ category: "all" }} className="liquid-glass-btn">
                    Explore Collection
                  </Link>
                  <a
                    href={`https://wa.me/${WHATSAPP.phone}?text=${encodeURIComponent("Hi! I'm looking for an order I placed on lattevjouel.com.")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: "0.85rem 1.4rem",
                      border: "1px solid rgba(107,115,38,0.3)",
                      borderRadius: 999,
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: "0.72rem",
                      letterSpacing: "0.14em",
                      textTransform: "uppercase",
                      color: "var(--color-umber)",
                      textDecoration: "none",
                    }}
                  >
                    WhatsApp Support
                  </a>
                </div>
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
                        transition: "border-color 0.2s, transform 0.15s",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "0.5rem",
                          marginBottom: "0.9rem",
                        }}
                      >
                        <div>
                          <span
                            style={{
                              fontFamily: "monospace",
                              fontSize: "0.8rem",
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
                          alignItems: "center",
                          gap: "0.75rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", gap: "0.4rem" }}>
                          {order.items.slice(0, 3).map((item, idx) =>
                            item.img ? (
                              <img
                                key={idx}
                                src={item.img}
                                alt={item.name}
                                width={44}
                                height={44}
                                style={{
                                  width: 44,
                                  height: 44,
                                  objectFit: "cover",
                                  borderRadius: 6,
                                  border: "1px solid rgba(107,115,38,0.15)",
                                }}
                              />
                            ) : null,
                          )}
                        </div>
                        <div style={{ flex: 1, minWidth: 160 }}>
                          <div
                            style={{
                              fontFamily: "'DM Sans', sans-serif",
                              fontSize: "0.82rem",
                              fontWeight: 600,
                              color: "var(--color-umber)",
                            }}
                          >
                            {order.items[0]?.name}
                            {order.items.length > 1 ? ` + ${order.items.length - 1} more` : ""}
                          </div>
                          <div
                            style={{
                              fontFamily: "'DM Sans', sans-serif",
                              fontSize: "0.72rem",
                              color: "var(--color-umber)",
                              opacity: 0.55,
                            }}
                          >
                            {itemCount} {itemCount === 1 ? "piece" : "pieces"} · ₹
                            {Number(order.total_amount).toLocaleString("en-IN")}
                            {order.coupon_code ? ` · ${order.coupon_code}` : ""}
                          </div>
                          {order.tracking_number && (
                            <div
                              style={{
                                fontFamily: "'DM Sans', sans-serif",
                                fontSize: "0.7rem",
                                color: "var(--color-gold)",
                                marginTop: "0.2rem",
                                fontWeight: 600,
                              }}
                            >
                              Tracking: {order.tracking_number}
                            </div>
                          )}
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
      </main>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    paid: { label: "Paid", bg: "rgba(40,167,69,0.12)", color: "#2a7a1f" },
    cod_pending: { label: "COD Pending", bg: "rgba(185,120,40,0.12)", color: "#b97828" },
    pending: { label: "Pending", bg: "rgba(107,115,38,0.1)", color: "#4f5820" },
    processing: { label: "Processing", bg: "rgba(40,100,200,0.1)", color: "#2864c8" },
    shipped: { label: "Shipped", bg: "rgba(40,100,200,0.12)", color: "#2864c8" },
    delivered: { label: "Delivered", bg: "rgba(40,167,69,0.15)", color: "#2a7a1f" },
    cancelled: { label: "Cancelled", bg: "rgba(160,60,60,0.1)", color: "#a03c3c" },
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

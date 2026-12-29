/**
 * Razorpay orders are processed securely via Supabase Edge Functions:
 * - create-razorpay-order (order creation + signature verification + payment details)
 * - shipping-info (pincode serviceability + shipping fees for Magic Checkout)
 * - get-promotions (available coupons for Magic Checkout)
 * - apply-promotions (coupon validation & discount calculation for Magic Checkout)
 *
 * Secrets (RAZORPAY_KEY_SECRET) remain strictly in Supabase Vault / Edge Functions.
 */
export const RAZORPAY_CONFIG = {
  currency: "INR",
} as const;

export const MAGIC_CHECKOUT_ENABLED =
  (import.meta.env.VITE_MAGIC_CHECKOUT_ENABLED as string | undefined) === "true";

/**
 * Normalizes an Indian phone number into E.164 format (+91XXXXXXXXXX).
 * Returns null if fewer than 10 digits are present.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10) return null;
  return `+91${digits.slice(-10)}`;
}

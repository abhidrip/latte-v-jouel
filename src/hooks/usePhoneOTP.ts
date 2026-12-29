import { useState, useEffect, useCallback } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { normalizeIndianPhone } from "../lib/razorpay";

export type OtpStep = "checking" | "phone" | "otp" | "verified";

export function usePhoneOTP() {
  const [step, setStep] = useState<OtpStep>("checking");
  const [phoneInput, setPhoneInput] = useState("");
  const [normalizedPhone, setNormalizedPhone] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  // Restore existing verified phone session
  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const s = data.session;
        if (s?.user?.phone) {
          setSession(s);
          setNormalizedPhone(s.user.phone);
          setStep("verified");
        } else {
          setStep("phone");
        }
      })
      .catch(() => {
        if (mounted) setStep("phone");
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      if (nextSession?.user?.phone) {
        setSession(nextSession);
        setNormalizedPhone(nextSession.user.phone);
        setStep("verified");
      } else {
        setSession(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Resend countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const sendOtp = useCallback(
    async (overridePhone?: string) => {
      const target = normalizeIndianPhone(overridePhone ?? phoneInput);
      if (!target) {
        setError("Please enter a valid 10-digit Indian mobile number.");
        return false;
      }

      setLoading(true);
      setError("");
      try {
        const { error: otpErr } = await supabase.auth.signInWithOtp({ phone: target });
        if (otpErr) {
          throw otpErr;
        }
        setNormalizedPhone(target);
        setStep("otp");
        setCooldown(30);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not send OTP. Please try again.";
        setError(msg);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [phoneInput],
  );

  const verifyOtp = useCallback(
    async (code: string) => {
      const cleanCode = code.replace(/\D/g, "");
      if (!normalizedPhone || cleanCode.length !== 6) {
        setError("Please enter the 6-digit OTP.");
        return false;
      }

      setLoading(true);
      setError("");
      try {
        const { data, error: verifyErr } = await supabase.auth.verifyOtp({
          phone: normalizedPhone,
          token: cleanCode,
          type: "sms",
        });
        if (verifyErr) throw verifyErr;
        if (!data.session) throw new Error("Verification succeeded but no session was returned.");

        setSession(data.session);
        setStep("verified");
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Invalid or expired OTP. Please try again.";
        setError(msg);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [normalizedPhone],
  );

  const signOut = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await supabase.auth.signOut();
    } finally {
      setSession(null);
      setNormalizedPhone(null);
      setStep("phone");
      setLoading(false);
    }
  }, []);

  const editPhone = useCallback(() => {
    setError("");
    setStep("phone");
  }, []);

  return {
    step,
    phoneInput,
    setPhoneInput,
    normalizedPhone,
    session,
    loading,
    error,
    cooldown,
    sendOtp,
    verifyOtp,
    signOut,
    editPhone,
  };
}

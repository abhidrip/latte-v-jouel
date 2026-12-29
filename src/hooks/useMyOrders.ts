import { useQuery } from "@tanstack/react-query";
import type { Order } from "../routes/order.$id";

export function useMyOrders(accessToken: string | undefined) {
  return useQuery({
    queryKey: ["my-orders", accessToken],
    enabled: Boolean(accessToken),
    queryFn: async () => {
      const supabaseUrl =
        (import.meta.env.VITE_SUPABASE_URL as string) || "https://funbtudlvyvxweduqzrm.supabase.co";
      const supabaseKey =
        (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
        "sb_publishable_pFNBEndgp55azbQQ1Lkbyw_r8QcA1LE";

      const res = await fetch(`${supabaseUrl}/functions/v1/get-orders-by-phone`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not load your orders.");
      }

      return (data?.orders ?? []) as Order[];
    },
  });
}

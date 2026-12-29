import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";

// ─── Types ────────────────────────────────────────────────────────────────────

export type CartItem = {
  productId?: string;
  name: string;
  price: number;
  img?: string;
  href?: string;
  quantity: number;
  /** Internal only — never displayed as a number on the storefront */
  maxStock?: number | null;
};

type CartContextValue = {
  items: CartItem[];
  count: number;
  total: number;
  addItem: (item: Omit<CartItem, "quantity">) => void;
  removeItem: (name: string) => void;
  setQty: (name: string, qty: number) => void;
  clearCart: () => void;
};

// ─── Context ──────────────────────────────────────────────────────────────────

const CartCtx = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "lattev_cart_v1";

function exceedsStock(items: CartItem[], target: { productId?: string; name: string; maxStock?: number | null }, nextTotalForProduct: number): boolean {
  if (target.maxStock === null || target.maxStock === undefined) return false;
  return nextTotalForProduct > target.maxStock;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const navigate = useNavigate();

  // Load from localStorage after mount — SSR-safe (never runs on server)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setItems(JSON.parse(raw));
    } catch {
      /* ignore parse errors */
    }
    setLoaded(true);
  }, []);

  // Persist to localStorage whenever items change (after initial load)
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore quota errors */
    }
  }, [items, loaded]);

  // ── Actions ─────────────────────────────────────────────────

  const addItem = useCallback((item: Omit<CartItem, "quantity">) => {
    let blocked = false;

    setItems((prev) => {
      const sameProductTotal = item.productId
        ? prev.filter((i) => i.productId === item.productId).reduce((s, i) => s + i.quantity, 0)
        : prev.filter((i) => i.name === item.name).reduce((s, i) => s + i.quantity, 0);

      if (item.maxStock === 0 || exceedsStock(prev, item, sameProductTotal + 1)) {
        blocked = true;
        return prev;
      }

      const existing = prev.find((i) => i.name === item.name);
      if (existing) {
        return prev.map((i) =>
          i.name === item.name
            ? {
                ...i,
                productId: item.productId ?? i.productId,
                maxStock: item.maxStock !== undefined ? item.maxStock : i.maxStock,
                quantity: i.quantity + 1,
              }
            : i,
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });

    if (blocked) {
      toast.error("Unavailable", {
        description: "No more units of this piece are currently available.",
      });
      return;
    }

    toast("Added to Cart", {
      description: `${item.name} has been added to your cart.`,
      action: {
        label: "View Cart",
        onClick: () => navigate({ to: "/cart" }),
      },
    });
  }, [navigate]);

  const removeItem = useCallback((name: string) => {
    setItems((prev) => prev.filter((i) => i.name !== name));
  }, []);

  const setQty = useCallback((name: string, qty: number) => {
    let blocked = false;

    setItems((prev) => {
      if (qty < 1) return prev.filter((i) => i.name !== name);
      const target = prev.find((i) => i.name === name);
      if (!target) return prev;

      if (target.maxStock !== null && target.maxStock !== undefined && qty > target.quantity) {
        const otherSameProduct = target.productId
          ? prev
              .filter((i) => i.productId === target.productId && i.name !== name)
              .reduce((s, i) => s + i.quantity, 0)
          : 0;
        if (otherSameProduct + qty > target.maxStock) {
          blocked = true;
          return prev;
        }
      }

      return prev.map((i) => (i.name === name ? { ...i, quantity: qty } : i));
    });

    if (blocked) {
      toast.error("Unavailable", {
        description: "No more units of this piece are currently available.",
      });
    }
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  // ── Derived ─────────────────────────────────────────────────

  const count = items.reduce((s, i) => s + i.quantity, 0);
  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);

  return (
    <CartCtx.Provider
      value={{ items, count, total, addItem, removeItem, setQty, clearCart }}
    >
      {children}
    </CartCtx.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useCart(): CartContextValue {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error("useCart must be used within <CartProvider>");
  return ctx;
}

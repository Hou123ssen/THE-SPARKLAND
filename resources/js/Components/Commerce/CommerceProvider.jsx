import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { addCartItem, commerceErrorMessage, fetchCart, quoteCart, removeCartItem, updateCartItem } from "../../lib/commerceApi.js";

const CommerceContext = createContext(null);
const couponKey = "sparkland.appliedCoupon";
const readCoupon = () => typeof sessionStorage === "undefined" ? "" : sessionStorage.getItem(couponKey) || "";
const writeCoupon = (code) => { if (typeof sessionStorage === "undefined") return; code ? sessionStorage.setItem(couponKey, code) : sessionStorage.removeItem(couponKey); };
const uncertainMutationKinds = new Set(["timeout", "network", "aborted"]);

export function CommerceProvider({ children }) {
  const [cart, setCart] = useState(null);
  const [quote, setQuote] = useState(null);
  const [appliedCoupon, setAppliedCoupon] = useState(readCoupon);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [bagOpen, setBagOpen] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const couponRef = useRef(appliedCoupon);
  const initialRefreshStarted = useRef(false);

  const refresh = useCallback(async (coupon = couponRef.current) => {
    // A previous quote is never presented as current while its replacement is pending.
    setQuote(null);
    try {
      const result = await fetchCart();
      setCart(result.cart);

      if (result.cart.items.length && result.cart.items.every((item) => item.can_purchase)) {
        try {
          const resultQuote = await quoteCart({ country_code: "MA", ...(coupon ? { coupon_code: coupon } : {}) });
          setQuote(resultQuote.quote);
        } catch (quoteError) {
          const rejectedAppliedCoupon = coupon && quoteError.kind === "validation" && quoteError.errors?.coupon_code;
          if (!rejectedAppliedCoupon) throw quoteError;

          couponRef.current = "";
          writeCoupon("");
          setAppliedCoupon("");
          const fallback = await quoteCart({ country_code: "MA" });
          setQuote(fallback.quote);
        }
      }

      setError("");
      setInitialized(true);
      return result.cart;
    } catch (requestError) {
      setQuote(null);
      setError(commerceErrorMessage(requestError));
      setInitialized(true);
      throw requestError;
    }
  }, []);

  const retryRefresh = useCallback(async () => {
    setLoading(true);
    try {
      return await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  useEffect(() => {
    if (initialRefreshStarted.current) return;
    initialRefreshStarted.current = true;
    refresh().catch(() => {});
  }, [refresh]);

  const run = useCallback(async (action) => {
    setLoading(true);
    setError("");
    try {
      let result;
      try {
        result = await action();
      } catch (requestError) {
        if (uncertainMutationKinds.has(requestError.kind)) {
          // Never retry a mutation. The blocked Cart read waits for the same-session
          // mutation to finish, then reconciles the server-authoritative Cart state.
          try {
            await refresh();
            setError("Le panier a été vérifié après une réponse tardive. Contrôlez son contenu avant de continuer.");
          } catch {
            setQuote(null);
            setError("La mise à jour n’a pas pu être confirmée. Vérifiez le panier avant de réessayer.");
          }
        } else {
          setError(commerceErrorMessage(requestError));
        }
        throw requestError;
      }

      setCart(result.cart);
      await refresh();
      return result.cart;
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const applyCoupon = useCallback(async (draft) => {
    setLoading(true);
    setError("");
    setQuote(null);
    const code = draft.trim().toUpperCase();
    try {
      const result = await quoteCart({ country_code: "MA", coupon_code: code });
      setQuote(result.quote);
      couponRef.current = code;
      setAppliedCoupon(code);
      writeCoupon(code);
      return result.quote;
    } catch (requestError) {
      setError(commerceErrorMessage(requestError));
      throw requestError;
    } finally {
      setLoading(false);
    }
  }, []);

  const clearCoupon = useCallback(async () => {
    couponRef.current = "";
    writeCoupon("");
    setAppliedCoupon("");
    try {
      return await refresh("");
    } catch (requestError) {
      setQuote(null);
      throw requestError;
    }
  }, [refresh]);

  const resetAfterOrder = useCallback(() => {
    couponRef.current = "";
    writeCoupon("");
    setAppliedCoupon("");
    setCart({ item_count: 0, merchandise_subtotal: null, items: [] });
    setQuote(null);
    setBagOpen(false);
    setInitialized(true);
  }, []);

  const value = useMemo(() => ({
    cart,
    quote,
    appliedCoupon,
    initialized,
    loading,
    error,
    bagOpen,
    setBagOpen,
    refresh,
    retryRefresh,
    clearError: () => setError(""),
    addItem: (sku, qty) => run(() => addCartItem(sku, qty)),
    updateItem: (id, qty) => run(() => updateCartItem(id, qty)),
    removeItem: (id) => run(() => removeCartItem(id)),
    applyCoupon,
    clearCoupon,
    resetAfterOrder,
  }), [cart, quote, appliedCoupon, initialized, loading, error, bagOpen, refresh, retryRefresh, run, applyCoupon, clearCoupon, resetAfterOrder]);

  return <CommerceContext.Provider value={value}>{children}</CommerceContext.Provider>;
}

export function useCommerce() {
  const value = useContext(CommerceContext);
  if (!value) throw new Error("useCommerce must be used inside CommerceProvider");
  return value;
}

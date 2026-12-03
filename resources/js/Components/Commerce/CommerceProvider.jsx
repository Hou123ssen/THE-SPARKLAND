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
  const stateGeneration = useRef(0);
  const activeLoadingOperations = useRef(0);

  const beginLoading = useCallback(() => {
    activeLoadingOperations.current += 1;
    setLoading(true);
  }, []);

  const endLoading = useCallback(() => {
    activeLoadingOperations.current = Math.max(0, activeLoadingOperations.current - 1);
    setLoading(activeLoadingOperations.current > 0);
  }, []);

  const quoteForCart = useCallback(async (currentCart, coupon, generation) => {
    if (!currentCart.items.length || !currentCart.items.every((item) => item.can_purchase)) return null;

    try {
      const result = await quoteCart({ country_code: "MA", ...(coupon ? { coupon_code: coupon } : {}) });
      return result.quote;
    } catch (quoteError) {
      if (stateGeneration.current !== generation) return null;
      const rejectedAppliedCoupon = coupon && quoteError.kind === "validation" && quoteError.errors?.coupon_code;
      if (!rejectedAppliedCoupon) throw quoteError;

      couponRef.current = "";
      writeCoupon("");
      setAppliedCoupon("");
      const fallback = await quoteCart({ country_code: "MA" });
      return fallback.quote;
    }
  }, []);

  const refreshFromCart = useCallback(async (currentCart, coupon, generation) => {
    if (stateGeneration.current !== generation) return currentCart;

    // A previous quote is never presented as current while its replacement is pending.
    setQuote(null);
    setCart(currentCart);

    try {
      const currentQuote = await quoteForCart(currentCart, coupon, generation);
      if (stateGeneration.current !== generation) return currentCart;
      setQuote(currentQuote);
      setError("");
      setInitialized(true);
      return currentCart;
    } catch (requestError) {
      if (stateGeneration.current !== generation) return currentCart;
      setQuote(null);
      setError(commerceErrorMessage(requestError));
      setInitialized(true);
      throw requestError;
    }
  }, [quoteForCart]);

  const refreshForGeneration = useCallback(async (coupon, generation) => {
    if (stateGeneration.current !== generation) return null;
    setQuote(null);
    let result;
    try {
      result = await fetchCart();
    } catch (requestError) {
      if (stateGeneration.current !== generation) return null;
      setQuote(null);
      setError(commerceErrorMessage(requestError));
      setInitialized(true);
      throw requestError;
    }
    if (stateGeneration.current !== generation) return result.cart;
    return refreshFromCart(result.cart, coupon, generation);
  }, [refreshFromCart]);

  const refresh = useCallback((coupon = couponRef.current) => {
    const generation = ++stateGeneration.current;
    return refreshForGeneration(coupon, generation);
  }, [refreshForGeneration]);

  const retryRefresh = useCallback(async () => {
    beginLoading();
    try {
      return await refresh();
    } finally {
      endLoading();
    }
  }, [beginLoading, endLoading, refresh]);

  useEffect(() => {
    if (initialRefreshStarted.current) return;
    initialRefreshStarted.current = true;
    refresh().catch(() => {});
  }, [refresh]);

  const run = useCallback(async (action) => {
    // A pending mutation does not invalidate hydration yet: if it is rejected,
    // the existing authoritative Cart read is still needed to initialize the UI.
    const mutationGeneration = stateGeneration.current;
    beginLoading();
    setError("");
    try {
      let result;
      try {
        result = await action();
      } catch (requestError) {
        if (uncertainMutationKinds.has(requestError.kind)) {
          // Never retry a mutation. The blocked Cart read waits for the same-session
          // mutation to finish, then reconciles the server-authoritative Cart state.
          const reconciliationGeneration = ++stateGeneration.current;
          try {
            await refreshForGeneration(couponRef.current, reconciliationGeneration);
            if (stateGeneration.current === reconciliationGeneration) {
              setError("Le panier a été vérifié après une réponse tardive. Contrôlez son contenu avant de continuer.");
            }
          } catch {
            if (stateGeneration.current === reconciliationGeneration) {
              setQuote(null);
              setError("La mise à jour n’a pas pu être confirmée. Vérifiez le panier avant de réessayer.");
            }
          }
        } else if (stateGeneration.current === mutationGeneration) {
          setError(commerceErrorMessage(requestError));
        }
        throw requestError;
      }

      // A committed mutation supersedes any hydration or refresh that began while it ran.
      const committedGeneration = ++stateGeneration.current;
      try {
        await refreshFromCart(result.cart, couponRef.current, committedGeneration);
      } catch {
        // The mutation is confirmed even if its follow-up Quote failed. Keep the
        // returned Cart visible and let the shared error state explain the missing Quote.
      }
      return result.cart;
    } finally {
      endLoading();
    }
  }, [beginLoading, endLoading, refreshForGeneration, refreshFromCart]);

  const applyCoupon = useCallback(async (draft) => {
    const generation = ++stateGeneration.current;
    beginLoading();
    setError("");
    setQuote(null);
    const code = draft.trim().toUpperCase();
    try {
      const result = await quoteCart({ country_code: "MA", coupon_code: code });
      if (stateGeneration.current === generation) {
        setQuote(result.quote);
        couponRef.current = code;
        setAppliedCoupon(code);
        writeCoupon(code);
      }
      return result.quote;
    } catch (requestError) {
      if (stateGeneration.current === generation) setError(commerceErrorMessage(requestError));
      throw requestError;
    } finally {
      endLoading();
    }
  }, [beginLoading, endLoading]);

  const clearCoupon = useCallback(async () => {
    couponRef.current = "";
    writeCoupon("");
    setAppliedCoupon("");
    return refresh("");
  }, [refresh]);

  const resetAfterOrder = useCallback(() => {
    stateGeneration.current += 1;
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

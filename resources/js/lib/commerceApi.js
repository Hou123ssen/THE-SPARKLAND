const csrf = () => typeof document === "undefined" ? "" : document.querySelector('meta[name="csrf-token"]')?.content ?? "";

// Conservative ceilings: keep ordinary slow connections usable while bounding a
// stalled read, quote, cart mutation, or Order submission. Order reconciliation
// resolves the uncertain outcome before the UI offers another submission.
export const COMMERCE_REQUEST_TIMEOUTS = Object.freeze({
  cartRead: 20_000,
  quote: 25_000,
  cartMutation: 30_000,
  placeOrder: 20_000,
  reconcileOrder: 8_000,
});

export class CommerceRequestError extends Error {
  constructor(message, kind, details = {}) {
    super(message);
    this.name = "CommerceRequestError";
    this.kind = kind;
    Object.assign(this, details);
  }
}

export function commerceErrorMessage(error) {
  if (error?.kind === "timeout") return "La demande prend plus de temps que prévu. Réessayez.";
  if (error?.kind === "network") return "Connexion impossible. Vérifiez votre connexion puis réessayez.";
  if (error?.kind === "aborted") return "La demande a été interrompue.";
  return error?.message || "Impossible de mettre à jour votre panier.";
}

export async function commerceRequest(path, { method = "GET", body, signal, timeoutMs = null, headers = {} } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  let timeoutId;
  const onCallerAbort = () => controller.abort(signal.reason);

  if (signal?.aborted) {
    throw new CommerceRequestError("The request was cancelled.", "aborted", { path, method });
  }
  if (signal) signal.addEventListener("abort", onCallerAbort, { once: true });
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    let response;
    try {
      response = await fetch(path, {
        method,
        credentials: "same-origin",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
          ...(method !== "GET" ? { "X-CSRF-TOKEN": csrf() } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (timedOut) {
        throw new CommerceRequestError("The commerce request timed out.", "timeout", { path, method, timeoutMs });
      }
      if (signal?.aborted || error?.name === "AbortError") {
        throw new CommerceRequestError("The request was cancelled.", "aborted", { path, method, cause: error });
      }
      throw new CommerceRequestError("The network request failed.", "network", { path, method, cause: error });
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (timedOut) throw new CommerceRequestError("The commerce request timed out.", "timeout", { path, method, timeoutMs });
      if (signal?.aborted || error?.name === "AbortError") {
        throw new CommerceRequestError("The request was cancelled.", "aborted", { path, method, cause: error });
      }
      if (response.ok) throw new CommerceRequestError("The response could not be read.", "network", { path, method, cause: error });
      data = {};
    }
    if (!response.ok) {
      throw new CommerceRequestError(data.message || "Unable to complete the request.", response.status === 422 ? "validation" : "http", {
        path,
        method,
        status: response.status,
        errors: data.errors ?? {},
        data,
      });
    }
    return data;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    if (signal) signal.removeEventListener("abort", onCallerAbort);
  }
}

export const fetchCart = ({ signal } = {}) => commerceRequest("/cart", {
  method: "GET",
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.cartRead,
});

export const addCartItem = (sku_id, quantity, { signal } = {}) => commerceRequest("/cart/items", {
  method: "POST",
  body: { sku_id, quantity },
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.cartMutation,
});

export const updateCartItem = (id, quantity, { signal } = {}) => commerceRequest(`/cart/items/${id}`, {
  method: "PATCH",
  body: { quantity },
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.cartMutation,
});

export const removeCartItem = (id, { signal } = {}) => commerceRequest(`/cart/items/${id}`, {
  method: "DELETE",
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.cartMutation,
});

export const quoteCart = (body = {}, { signal } = {}) => commerceRequest("/cart/quote", {
  method: "POST",
  body,
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.quote,
});

// The server durably records this key before Order work; a timeout is followed
// by a status read and never by a fresh logical submission.
export const placeOrder = (body, key, { signal } = {}) => commerceRequest("/checkout/orders", {
  method: "POST",
  body,
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.placeOrder,
  headers: { "Idempotency-Key": key },
});

export const reconcileOrder = (key, { signal } = {}) => commerceRequest(`/checkout/orders/attempts/${encodeURIComponent(key)}`, {
  method: "GET",
  signal,
  timeoutMs: COMMERCE_REQUEST_TIMEOUTS.reconcileOrder,
});

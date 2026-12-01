import { Head, router } from "@inertiajs/react";
import { useEffect, useRef, useState } from "react";
import Navbar from "../Components/Navbar.jsx";
import MotionLink from "../Components/MotionLink.jsx";
import CommerceMoney from "../Components/Commerce/CommerceMoney.jsx";
import SparklandActivityLoader from "../Components/Commerce/SparklandActivityLoader.jsx";
import OrderSummary from "../Components/Commerce/OrderSummary.jsx";
import CheckoutStepper from "../Components/Commerce/CheckoutStepper.jsx";
import OrderReviewLine from "../Components/Commerce/OrderReviewLine.jsx";
import OrderSuccess from "../Components/Commerce/OrderSuccess.jsx";
import PhoneCountrySelector from "../Components/Commerce/PhoneCountrySelector.jsx";
import { useCommerce } from "../Components/Commerce/CommerceProvider.jsx";
import { commerceErrorMessage, placeOrder, reconcileOrder } from "../lib/commerceApi.js";
import { reducedMotion } from "../Components/StorefrontMotion.js";

const fields = [["customer_name", "Nom complet", true], ["address_line1", "Adresse", true], ["address_line2", "Appartement / suite", false], ["city", "Ville", true], ["customer_phone", "Téléphone", true], ["customer_email", "Email", false]];
const orderAttemptStorageKey = "sparkland.checkoutAttemptKey";
const readOrderAttemptKey = () => { try { return sessionStorage.getItem(orderAttemptStorageKey) || ""; } catch { return ""; } };
const writeOrderAttemptKey = (key) => { try { key ? sessionStorage.setItem(orderAttemptStorageKey, key) : sessionStorage.removeItem(orderAttemptStorageKey); } catch { /* The page still works in storage-restricted contexts; timeout recovery remains available in memory. */ } };
const createOrderAttemptKey = () => { if (!globalThis.crypto?.randomUUID) throw new Error("Secure checkout requests are unavailable in this browser."); return globalThis.crypto.randomUUID(); };
function Recap({ cart, quote }) { return <section className="border-t border-[#111111]/12 pt-4"><h2 className="text-[.62rem] font-bold uppercase tracking-[.16em]">Récapitulatif</h2><div className="mt-2">{cart.items.map((item) => <OrderReviewLine key={item.id} item={item} />)}</div><dl className="mt-3 space-y-2 text-xs"><div className="flex justify-between"><dt>Sous-total</dt><dd><CommerceMoney amount={quote?.merchandise_subtotal?.amount_minor} currency={quote?.currency} /></dd></div><div className="flex justify-between"><dt>Livraison (Maroc)</dt><dd><CommerceMoney amount={quote?.shipping?.amount_minor} currency={quote?.currency} /></dd></div><div className="flex justify-between border-t border-[#111111]/12 pt-3 text-sm font-bold"><dt>Total</dt><dd><CommerceMoney amount={quote?.total?.amount_minor} currency={quote?.currency} /></dd></div></dl></section>; }

export default function Checkout() {
  const { cart, quote, initialized, loading, error: commerceError, appliedCoupon, clearCoupon, resetAfterOrder, refresh, retryRefresh } = useCommerce();
  const [attemptKey, setAttemptKey] = useState(readOrderAttemptKey);
  const orderAttemptLock = useRef(Boolean(attemptKey));
  const [attemptState, setAttemptState] = useState(attemptKey ? "checking" : "idle");
  const [step, setStep] = useState(1), [direction, setDirection] = useState(1), [error, setError] = useState(""), [success, setSuccess] = useState(null), [fieldErrors, setFieldErrors] = useState({}), [submittingOrder, setSubmittingOrder] = useState(false), [orderResultUncertain, setOrderResultUncertain] = useState(Boolean(attemptKey)), [form, setForm] = useState({ customer_name: "", customer_phone: "", customer_email: "", address_line1: "", address_line2: "", city: "" });
  const change = (key) => (event) => { setForm((current) => ({ ...current, [key]: event.target.value })); setFieldErrors((current) => ({ ...current, [key]: undefined })); };
  const goToStep = (nextStep) => { setDirection(nextStep > step ? 1 : -1); setStep(nextStep); };
  const next = () => { setError(""); const missing = fields.filter(([key, , required]) => required && !form[key].trim()).map(([key]) => key); if (step === 1 && missing.length) { setFieldErrors(Object.fromEntries(missing.map((key) => [key, "Ce champ est requis."]))); return; } goToStep(Math.min(3, step + 1)); };
  const composePhone = () => form.customer_phone;
  const acceptCompletedOrder = (order) => { resetAfterOrder(); orderAttemptLock.current = true; setAttemptState("completed"); setOrderResultUncertain(false); setSuccess(order); window.scrollTo({ top: 0, left: 0, behavior: "auto" }); };
  const checkOrderStatus = async (key, poll = false) => {
    setAttemptState("checking"); setOrderResultUncertain(true); orderAttemptLock.current = true;
    const attempts = poll ? 5 : 1;
    for (let index = 0; index < attempts; index += 1) {
      let result;
      try { result = await reconcileOrder(key); }
      catch (requestError) {
        if (requestError.kind === "http" && requestError.status === 404) result = { status: "not_found" };
        else { setAttemptState("uncertain"); setError("Nous ne pouvons pas vérifier la commande pour le moment. Réessayez de consulter son état."); return; }
      }
      if (result.status === "completed" && result.order) { acceptCompletedOrder(result.order); return; }
      if (result.status === "retryable" || result.status === "not_found") {
        setAttemptState("retryable"); setOrderResultUncertain(false); orderAttemptLock.current = false;
        setError(result.status === "not_found" ? "Aucune tentative n’est enregistrée. Vous pouvez reprendre avec la même clé sécurisée." : "Aucune commande n’a été créée. Vous pouvez réessayer avec la même clé.");
        return;
      }
      if (result.status === "rejected") {
        writeOrderAttemptKey(""); setAttemptKey(""); setAttemptState("idle"); setOrderResultUncertain(false); orderAttemptLock.current = false;
        setError("Cette tentative a été rejetée et aucune commande n’a été créée. Vérifiez les informations avant de réessayer.");
        return;
      }
      setAttemptState("processing"); setOrderResultUncertain(true); orderAttemptLock.current = true;
      setError("Nous vérifions votre commande. Ne la soumettez pas à nouveau.");
      if (index + 1 < attempts) await new Promise((resolve) => window.setTimeout(resolve, 1500));
    }
  };
  useEffect(() => {
    if (attemptKey) checkOrderStatus(attemptKey, true);
    // The initial persisted key is intentionally reconciled once on document load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!success) return undefined;
    return router.on("navigate", () => writeOrderAttemptKey(""));
  }, [success]);
  const startFreshAttempt = () => {
    if (attemptState !== "retryable") return;
    writeOrderAttemptKey(""); setAttemptKey(""); setAttemptState("idle"); setOrderResultUncertain(false); orderAttemptLock.current = false; setError("");
  };
  const submit = async () => {
    if (orderAttemptLock.current || (orderResultUncertain && attemptState !== "retryable")) return;
    let key = attemptKey;
    if (!key) {
      try { key = createOrderAttemptKey(); }
      catch (keyError) { setError(keyError.message); return; }
      setAttemptKey(key); writeOrderAttemptKey(key);
    }
    orderAttemptLock.current = true; setAttemptState("submitting"); setSubmittingOrder(true); setOrderResultUncertain(false); setError(""); setFieldErrors({});
    try {
      const result = await placeOrder({ ...form, customer_phone: composePhone(), country_code: "MA", payment_method: "cash_on_delivery", ...(appliedCoupon ? { coupon_code: appliedCoupon } : {}) }, key);
      if (result.status === "completed" && result.order) { acceptCompletedOrder(result.order); return; }
      if (result.status === "processing") { await checkOrderStatus(key, true); return; }
      if (result.status === "retryable") { setAttemptState("retryable"); orderAttemptLock.current = false; setError("Aucune commande n’a été créée. Vous pouvez réessayer avec la même clé."); return; }
      if (result.status === "rejected") { writeOrderAttemptKey(""); setAttemptKey(""); setAttemptState("idle"); orderAttemptLock.current = false; setError("Cette tentative a été rejetée. Vérifiez les informations avant de réessayer."); return; }
    } catch (requestError) {
      if (requestError.kind === "validation" && requestError.errors) {
        writeOrderAttemptKey(""); setAttemptKey(""); setAttemptState("idle"); setOrderResultUncertain(false); orderAttemptLock.current = false;
        const known = new Set(fields.map(([field]) => field));
        const nextFields = Object.fromEntries(Object.entries(requestError.errors).filter(([field]) => known.has(field)));
        const commerce = Object.entries(requestError.errors).filter(([field]) => !known.has(field) && field !== "coupon_code");
        setFieldErrors(nextFields);
        if (requestError.errors.coupon_code) { setError(Array.isArray(requestError.errors.coupon_code) ? requestError.errors.coupon_code[0] : requestError.errors.coupon_code); await clearCoupon().catch(() => {}); }
        if (commerce.length) { setError("Votre panier ou votre livraison a changé. Vérifiez le récapitulatif."); await refresh().catch(() => {}); }
      } else if (requestError.kind === "timeout" || requestError.kind === "network" || requestError.kind === "aborted" || requestError.kind === "http") {
        setAttemptState("checking"); setOrderResultUncertain(true); orderAttemptLock.current = true;
        setError("Nous vérifions si votre commande a été enregistrée. Ne la soumettez pas à nouveau.");
        await checkOrderStatus(key, true);
      } else {
        setAttemptState("uncertain"); setOrderResultUncertain(true); orderAttemptLock.current = true; setError(commerceErrorMessage(requestError));
      }
    } finally { setSubmittingOrder(false); }
  };
  if (success) return <><Head title="Commande confirmée | The Sparkland" /><Navbar /><OrderSuccess order={success} form={form} onContinue={() => writeOrderAttemptKey("")} /></>;
  if (!initialized) return <><Head title="Checkout | The Sparkland" /><Navbar /><main className="min-h-screen px-5 pt-[106px]"><div className="mx-auto flex min-h-[calc(100svh_-_10rem)] w-full max-w-xl items-center justify-center"><SparklandActivityLoader size="md" label="Chargement du panier" /></div></main></>;
  if (!cart?.items?.length) return <><Head title="Checkout | The Sparkland" /><Navbar /><main className="min-h-screen px-5 pt-[106px]"><div className="mx-auto max-w-xl border-y border-[#111111]/12 py-10">{commerceError ? <div role="alert"><p className="text-sm text-[#9e3030]">{commerceError}</p><button type="button" onClick={() => retryRefresh().catch(() => {})} disabled={loading} className="mt-4 min-h-11 border border-[#0057c8] px-4 text-[.62rem] font-bold uppercase tracking-[.14em] text-[#0057c8] disabled:opacity-50">{loading ? "Vérification…" : "Réessayer"}</button></div> : <><p className="text-sm">Votre panier est vide.</p><MotionLink href="/bag" className="mt-5 inline-flex min-h-11 items-center border border-[#0057c8] px-4 text-[.62rem] font-bold uppercase tracking-[.14em] text-[#0057c8]">Retour au panier -&gt;</MotionLink></>}</div></main></>;
  const fieldsUi = fields.map(([key, label, required]) => <label key={key} className="block text-[.6rem] font-bold uppercase tracking-[.1em]">{label}{required ? " *" : ""}<div className="mt-1">{key === "customer_phone" ? <PhoneCountrySelector value={form.customer_phone} onChange={(value) => setForm((current) => ({ ...current, customer_phone: value }))} /> : <input id={key} value={form[key]} onChange={change(key)} aria-invalid={fieldErrors[key] ? "true" : undefined} aria-describedby={fieldErrors[key] ? `${key}-error` : undefined} className="min-h-11 min-w-0 w-full border border-[#111111]/22 px-3 text-sm font-normal normal-case tracking-normal focus:border-[#0057c8] focus:outline-none focus:ring-2 focus:ring-[#0057c8]/20" />}</div>{fieldErrors[key] ? <span id={`${key}-error`} className="mt-1 block text-[.68rem] font-normal normal-case tracking-normal text-[#9e3030]">{Array.isArray(fieldErrors[key]) ? fieldErrors[key][0] : fieldErrors[key]}</span> : null}</label>);
  const transition = reducedMotion() ? "" : direction > 0 ? "animate-[checkout-forward_320ms_ease-out]" : "animate-[checkout-back_320ms_ease-out]";
  return <><Head title="Checkout | The Sparkland" /><Navbar /><main className="min-h-screen bg-white px-4 pb-16 pt-[94px] text-[#111111] sm:px-6 lg:px-12 lg:pt-[106px]"><div className="mx-auto max-w-[1180px]"><div className="flex items-center justify-between"><p className="text-[.6rem] font-bold uppercase tracking-[.16em] text-[#0057c8]">Checkout</p><span className="text-[.6rem] uppercase tracking-[.14em] text-[#111111]/45">{step}/3</span></div><div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"><section><CheckoutStepper step={step} /><div key={step} className={transition}>{commerceError || error ? <div role="alert" className="mt-4 text-xs text-[#9e3030]"><p>{commerceError || error}</p>{commerceError ? <button type="button" onClick={() => retryRefresh().catch(() => {})} disabled={loading} className="mt-2 min-h-11 border border-[#0057c8] px-4 text-[.6rem] font-bold uppercase tracking-[.12em] text-[#0057c8] disabled:opacity-50">{loading ? "Vérification…" : "Réessayer"}</button> : null}</div> : null}{step === 1 ? <><fieldset className="mt-5 space-y-3"><legend className="text-lg font-bold">Informations de Livraison</legend>{fieldsUi}</fieldset><div className="mt-4 flex items-center justify-between border border-[#111111]/12 bg-[#f1f2ee] px-3 py-2.5"><span className="text-[.58rem] font-bold uppercase tracking-[.12em] text-[#111111]/55">Zone de livraison</span><strong className="text-sm">Maroc</strong></div><div className="mt-5 lg:hidden"><Recap cart={cart} quote={quote} /></div><button type="button" onClick={next} className="mt-5 min-h-12 w-full bg-[#0057c8] px-4 text-left text-[.62rem] font-bold uppercase tracking-[.14em] text-white">Continuer <span className="float-right">-&gt;</span></button></> : null}{step === 2 ? <section className="mt-5"><h2 className="text-lg font-bold">Mode de paiement</h2><div className="mt-4 border border-[#0057c8] p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-bold">Paiement à la livraison</p><p className="mt-1 text-xs text-[#111111]/55">Cash on Delivery</p></div><span className="bg-[#0057c8] px-2 py-1 text-[.5rem] font-bold uppercase text-white">Moyen unique</span></div><p className="mt-4 border-t border-[#111111]/12 pt-3 text-xs leading-5 text-[#111111]/65">Réglez votre commande lors de sa livraison au Maroc.</p></div><div className="mt-5 lg:hidden"><Recap cart={cart} quote={quote} /></div><button type="button" onClick={() => goToStep(1)} className="mt-4 min-h-11 text-[.6rem] font-bold uppercase tracking-[.12em] text-[#0057c8]">Retour à la livraison</button><button type="button" onClick={next} className="mt-2 min-h-12 w-full bg-[#0057c8] text-[.62rem] font-bold uppercase tracking-[.14em] text-white">Continuer <span className="float-right">-&gt;</span></button></section> : null}{step === 3 ? <section className="mt-5"><h2 className="text-lg font-bold">Validation</h2><div className="mt-4 border border-[#111111]/12 p-4"><h3 className="text-[.6rem] font-bold uppercase tracking-[.12em]">Adresse de livraison</h3><p className="mt-2 text-sm leading-5">{form.customer_name}<br />{form.address_line1}{form.address_line2 ? `, ${form.address_line2}` : ""}<br />{form.city}, Maroc<br />{composePhone()}</p><button type="button" onClick={() => goToStep(1)} disabled={orderResultUncertain || submittingOrder} className="mt-3 min-h-10 text-[.6rem] font-bold uppercase tracking-[.12em] text-[#0057c8] disabled:opacity-50">Modifier</button></div><div className="mt-3 border border-[#111111]/12 p-4"><h3 className="text-[.6rem] font-bold uppercase tracking-[.12em]">Mode de paiement</h3><p className="mt-2 text-sm">Paiement à la livraison (COD)</p><button type="button" onClick={() => goToStep(2)} disabled={orderResultUncertain || submittingOrder} className="mt-2 min-h-10 text-[.6rem] font-bold uppercase tracking-[.12em] text-[#0057c8] disabled:opacity-50">Modifier</button></div><div className="mt-3 border border-[#111111]/12 p-4"><h3 className="text-[.6rem] font-bold uppercase tracking-[.12em]">Votre commande</h3>{cart.items.map((item) => <OrderReviewLine key={item.id} item={item} />)}<dl className="mt-4 space-y-2 border-t border-[#111111]/12 pt-3 text-xs"><div className="flex justify-between"><dt>Sous-total</dt><dd><CommerceMoney amount={quote?.merchandise_subtotal?.amount_minor} currency={quote?.currency} /></dd></div><div className="flex justify-between"><dt>Livraison (Maroc)</dt><dd><CommerceMoney amount={quote?.shipping?.amount_minor} currency={quote?.currency} /></dd></div><div className="flex justify-between border-t border-[#111111]/12 pt-3 text-sm font-bold"><dt>Total</dt><dd><CommerceMoney amount={quote?.total?.amount_minor} currency={quote?.currency} /></dd></div></dl></div><button type="button" onClick={submit} disabled={loading || submittingOrder || orderResultUncertain || (Boolean(attemptKey) && attemptState !== "retryable") || !quote || cart.items.some((item) => !item.can_purchase)} className="relative mt-4 min-h-12 w-full overflow-hidden bg-[#0057c8] px-4 text-left text-[.62rem] font-bold uppercase tracking-[.14em] text-white disabled:bg-[#d6d6d3]"><span aria-hidden="true" className={`absolute inset-y-0 left-0 bg-white/15 transition-[width] duration-300 ${submittingOrder ? "w-full animate-pulse" : "w-0"}`} /><span className="relative">{submittingOrder ? "Traitement de la commande" : attemptState === "retryable" ? "Réessayer la commande" : orderResultUncertain ? "Commande à vérifier" : "Passer la commande"}</span> <span className="float-right">{quote ? <CommerceMoney amount={quote.total?.amount_minor} currency={quote.currency} /> : ""}</span></button>{orderResultUncertain && attemptKey ? <button type="button" onClick={() => checkOrderStatus(attemptKey, true)} disabled={attemptState === "checking" || submittingOrder} className="mt-3 min-h-11 w-full border border-[#0057c8] text-[.6rem] font-bold uppercase tracking-[.12em] text-[#0057c8] disabled:opacity-50">{attemptState === "checking" ? "Vérification en cours…" : "Vérifier l’état de la commande"}</button> : null}{attemptState === "retryable" && attemptKey ? <button type="button" onClick={startFreshAttempt} className="mt-2 min-h-11 w-full text-[.6rem] font-bold uppercase tracking-[.12em] text-[#0057c8]">Recommencer avec les informations modifiées</button> : null}</section> : null}</div></section><aside className="hidden lg:block"><Recap cart={cart} quote={quote} /></aside></div></div></main></>;
}

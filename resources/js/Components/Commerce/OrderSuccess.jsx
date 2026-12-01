import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import MotionLink from "../MotionLink.jsx";
import CommerceMoney from "./CommerceMoney.jsx";
import { reducedMotion } from "../StorefrontMotion.js";

function DetailCard({ label, children, icon }) {
  return <section className="border border-[#111111]/12 bg-white p-4"><div className="flex items-center gap-2 text-[.6rem] font-bold uppercase tracking-[.14em] text-[#111111]/55"><span aria-hidden="true" className="text-[#0057c8]">{icon}</span>{label}</div><div className="mt-2 text-sm">{children}</div></section>;
}

function OrderConfirmationMotion() {
  const sceneRef = useRef(null);
  const receiptRef = useRef(null);
  const checkRef = useRef(null);
  const accentsRef = useRef(null);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    const context = gsap.context(() => {
      const content = sceneRef.current?.closest("main")?.querySelectorAll("[data-success-content]");
      const reduced = reducedMotion();
      if (reduced) {
        gsap.set(sceneRef.current, { autoAlpha: 1 });
        gsap.set(receiptRef.current, { strokeDashoffset: 0, scale: 1 });
        gsap.set(checkRef.current, { strokeDashoffset: 0 });
        gsap.set(accentsRef.current?.children, { autoAlpha: 1, scale: 1 });
        gsap.set(content, { autoAlpha: 1, y: 0 });
        return;
      }
      gsap.set(sceneRef.current, { autoAlpha: 0, y: 10 });
      gsap.set(receiptRef.current, { strokeDasharray: 260, strokeDashoffset: 260, scale: 0.92, transformOrigin: "center" });
      gsap.set(checkRef.current, { strokeDasharray: 70, strokeDashoffset: 70 });
      gsap.set(accentsRef.current?.children, { autoAlpha: 0, scale: 0, transformOrigin: "center" });
      gsap.set(content, { autoAlpha: 0, y: 8 });
      gsap.timeline({ defaults: { ease: "power2.inOut" } })
        .to(sceneRef.current, { autoAlpha: 1, y: 0, duration: 0.26 })
        .to(receiptRef.current, { strokeDashoffset: 0, scale: 1, duration: 0.32, ease: "power2.out" }, 0.12)
        .to(checkRef.current, { strokeDashoffset: 0, duration: 0.4, ease: "power2.out" }, 0.48)
        .to(accentsRef.current?.children, { autoAlpha: 1, scale: 1, duration: 0.2, stagger: 0.04 }, 0.82)
        .to(accentsRef.current?.children, { autoAlpha: 0, duration: 0.18, stagger: 0.03 }, 1.08)
        .to(content, { autoAlpha: 1, y: 0, duration: 0.24, stagger: 0.06 }, 0.94);
    }, sceneRef);
    return () => context.revert();
  }, []);

  return <div ref={sceneRef} className="relative mx-auto h-[116px] w-[128px]" aria-label="Commande vérifiée"><svg viewBox="0 0 128 116" className="h-full w-full text-[#0057c8]" fill="none" aria-hidden="true"><path ref={receiptRef} d="M38 13h52a6 6 0 0 1 6 6v72l-8 11-8-7-8 7-8-7-8 7-8-7-8 7-8-11V19a6 6 0 0 1 6-6Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" /><path d="M51 35h26M51 47h26M51 59h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".35" /><path ref={checkRef} d="M45 76 55 86 79 62" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg><span ref={accentsRef} aria-hidden="true" className="absolute inset-0">{["left-1 top-1/2", "right-1 top-1/2"].map((position) => <i key={position} className={`absolute ${position} block h-1 w-7 rounded-full bg-[#0057c8]`} />)}</span></div>;
}

export default function OrderSuccess({ order, form, onContinue }) {
  const [copied, setCopied] = useState(false);
  const orderNumber = order?.order_number || "";
  const total = order?.total;
  const paymentLabel = order?.payment_method === "cash_on_delivery" ? "Paiement à la livraison (COD)" : "Paiement confirmé";
  const name = order?.customer_name || form?.customer_name;
  const address = order?.address_line1 || form?.address_line1;
  const apartment = order?.address_line2 || form?.address_line2;
  const city = order?.city || form?.city;
  const phone = order?.customer_phone || form?.customer_phone;
  const copyOrderNumber = async () => { try { await navigator.clipboard.writeText(orderNumber); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { setCopied(false); } };

  return <main className="min-h-screen bg-white px-4 pb-16 pt-[94px] text-[#111111] sm:px-6 lg:px-12 lg:pt-[106px]"><div className="mx-auto w-full max-w-[680px]"><div className="text-center"><OrderConfirmationMotion /><div data-success-content="true"><p className="mt-2 text-[.6rem] font-bold uppercase tracking-[.16em] text-[#0057c8]">The Sparkland / Confirmation</p><h1 className="mt-2 text-2xl font-bold tracking-[-.02em] sm:text-3xl">Commande confirmée !</h1><p className="mx-auto mt-2 max-w-sm text-sm leading-5 text-[#111111]/65">Merci pour votre commande chez The Sparkland.</p></div></div><div className="mt-7 space-y-3"><div data-success-content="true"><DetailCard label="N° de commande" icon="#"><div className="flex items-center justify-between gap-3"><strong className="min-w-0 break-all text-sm tracking-[.04em]">{orderNumber}</strong><button type="button" onClick={copyOrderNumber} className="min-h-10 shrink-0 border border-[#0057c8] px-3 text-[.58rem] font-bold uppercase tracking-[.1em] text-[#0057c8]">{copied ? "Copié" : "Copier"}</button></div></DetailCard></div><div data-success-content="true"><DetailCard label="Paiement" icon="◉">{paymentLabel}</DetailCard></div><div data-success-content="true"><DetailCard label="Adresse de livraison" icon="⌖"><p className="leading-5">{name}<br />{address}{apartment ? `, ${apartment}` : ""}<br />{city}, Maroc{phone ? <><br />{phone}</> : null}</p></DetailCard></div><div data-success-content="true" className="flex items-center justify-between border-y border-[#111111]/12 py-4"><span className="text-sm font-bold">Total</span><CommerceMoney amount={total?.amount_minor} currency={order?.currency || total?.currency} /></div><div data-success-content="true" className="border border-[#0057c8]/20 bg-[#eef5ff] p-4"><h2 className="text-sm font-bold">Que se passe-t-il maintenant ?</h2><p className="mt-1 text-sm leading-5 text-[#111111]/65">Votre commande est confirmée et sera préparée pour la livraison.</p></div><div data-success-content="true"><MotionLink href="/shop" onClick={onContinue} className="mt-2 inline-flex min-h-12 w-full items-center justify-between bg-[#0057c8] px-4 text-[.62rem] font-bold uppercase tracking-[.14em] text-white">Continuer mes achats <span aria-hidden="true">-&gt;</span></MotionLink></div></div></div></main>;
}

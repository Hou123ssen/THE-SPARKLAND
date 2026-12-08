import { useEffect, useRef } from "react";
import gsap from "gsap";
import { reducedMotion } from "../StorefrontMotion.js";

const STEPS = ["Livraison", "Paiement", "Validation"];
const STEP_DURATION = 0.62;

function CheckIcon() {
  return <svg viewBox="0 0 20 20" aria-hidden="true" className="h-5 w-5"><path d="M4 10.5 8 14.5 16 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function CheckoutStepper({ step, onTransitionComplete }) {
  const fillRef = useRef(null);
  const headRef = useRef(null);
  const previousStep = useRef(step);

  useEffect(() => {
    if (step === previousStep.current) return undefined;
    const from = (previousStep.current - 1) / 2;
    const to = (step - 1) / 2;
    previousStep.current = step;
    const finish = () => onTransitionComplete?.();
    if (reducedMotion()) {
      gsap.set(fillRef.current, { scaleX: to });
      gsap.set(headRef.current, { left: `${to * 100}%`, opacity: 0 });
      finish();
      return undefined;
    }
    const context = gsap.context(() => {
      gsap.set(fillRef.current, { transformOrigin: "left center", scaleX: from });
      gsap.set(headRef.current, { left: `${from * 100}%`, opacity: 1, scale: 1 });
      gsap.timeline({ onComplete: finish, defaults: { ease: "power2.inOut" } })
        .to(fillRef.current, { scaleX: to, duration: STEP_DURATION }, 0)
        .to(headRef.current, { left: `${to * 100}%`, duration: STEP_DURATION }, 0)
        .to(headRef.current, { scale: 1.45, duration: 0.12, ease: "power2.out" }, STEP_DURATION - 0.12)
        .to(headRef.current, { scale: 1, opacity: 0, duration: 0.16, ease: "power2.in" }, STEP_DURATION - 0.02);
    });
    return () => context.revert();
  }, [step, onTransitionComplete]);

  return <div aria-label="Progression du checkout" className="relative pb-3">
    <div aria-hidden="true" className="pointer-events-none absolute left-[16.666%] right-[16.666%] top-[21px] z-0 h-[6px] overflow-hidden rounded-full bg-[#111111]/12">
      <span ref={fillRef} className="absolute inset-y-0 left-0 block w-full origin-left scale-x-0 rounded-full bg-[#0057c8]" />
      <span ref={headRef} className="absolute left-0 top-1/2 block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 scale-100 rounded-full bg-[#0057c8] opacity-0 shadow-[0_0_0_5px_rgba(0,87,200,.2)]" />
    </div>
    <ol className="relative z-10 grid grid-cols-3 gap-1 text-[.62rem] font-bold uppercase tracking-[.08em] text-[#111111]/45">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const complete = step > number;
        const current = step === number;
        const status = complete ? "terminé" : current ? "étape actuelle" : "à venir";
        return <li key={label} className={`flex min-w-0 flex-col items-center gap-2 text-center ${current || complete ? "text-[#0057c8]" : ""}`} aria-current={current ? "step" : undefined} aria-label={`${label} — ${status}`}>
          <span className={`inline-flex h-11 w-11 items-center justify-center rounded-full border-2 transition-[background-color,border-color,transform] duration-200 ${current ? "scale-[1.04] border-[#0057c8] bg-white text-[#0057c8]" : complete ? "border-[#0057c8] bg-[#0057c8] text-white" : "border-[#111111]/25 bg-white text-[#111111]/55"}`}>
            {complete ? <CheckIcon /> : number}
          </span>
          <span className="whitespace-nowrap leading-none">{label}</span>
        </li>;
      })}
    </ol>
    <span className="sr-only">Étape {step} sur 3</span>
  </div>;
}

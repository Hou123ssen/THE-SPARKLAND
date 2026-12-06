import gsap from "gsap";
import { useEffect, useRef, useState } from "react";

const LOGO_SRC = "/images/sparkland-logo.png";
const HERO_FRAME = "/images/hero-sequence/ezgif-frame-001.png";
const ASPECT = 941 / 449;
const STAGES = [16, 40, 100, 941];
const BRAND_SEQUENCE_MS = 1450;
const INTRO_SESSION_KEY = "sparkland.brandIntro.played";
const DOCUMENT_INTRO_KEY = "__sparklandBrandIntroDocument";

const documentIntroState = (() => {
  if (typeof window === "undefined") return { shouldPlay: false, started: false };
  if (window[DOCUMENT_INTRO_KEY]) return window[DOCUMENT_INTRO_KEY];

  const navigationType = performance.getEntriesByType("navigation")[0]?.type;
  let alreadyPlayed = false;
  try {
    alreadyPlayed = window.sessionStorage.getItem(INTRO_SESSION_KEY) === "1";
  } catch {
    // Keep the intro available on the first entry when storage is restricted.
  }

  const shouldPlay = navigationType === "reload" || !alreadyPlayed;
  if (shouldPlay) {
    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, "1");
    } catch {
      // The per-document guard below still prevents a React remount replay.
    }
  }

  const state = { shouldPlay, started: false };
  window[DOCUMENT_INTRO_KEY] = state;
  return state;
})();

const readinessImage = (src) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(true);
  image.onerror = () => resolve(false);
  image.src = src;
});

const initialPageUsesHomeScene = () => {
  const serializedPage = document.querySelector('script[data-page="app"]')?.textContent;
  if (serializedPage) {
    try {
      return JSON.parse(serializedPage)?.component === "Home";
    } catch {
      // Fall back to the canonical root path if the initial page metadata is unavailable.
    }
  }

  return window.location.pathname.replace(/\/+$/, "") === "";
};

export default function InitialLoader() {
  const reducedMotion = typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [visible, setVisible] = useState(() => documentIntroState.shouldPlay && !documentIntroState.started);
  const [imageHandoff, setImageHandoff] = useState(false);
  const [resolved, setResolved] = useState(false);
  const [exiting, setExiting] = useState(false);
  const wrapRef = useRef(null);
  const displayRef = useRef(null);
  const canvasRef = useRef(null);
  const finalRef = useRef(null);
  const logoRef = useRef(null);
  const stageIndex = useRef(0);
  const loadedLogo = useRef(null);

  useEffect(() => {
    if (!visible) return undefined;
    documentIntroState.started = true;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const appShell = document.getElementById("sparkland-app-shell");
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    const image = logoRef.current;
    let stopped = false;
    let exit;
    let lockTween;
    const stageTimers = [];
    let fallbackTimer;
    let revealTimer;
    let holdTimer;
    let brandSequenceFinished = false;
    let readinessFinished = false;
    let sequenceStarted = false;

    let finishBrandSequence;
    const brandSequence = new Promise((resolve) => { finishBrandSequence = resolve; });

    document.body.style.overflow = "hidden";
    appShell?.setAttribute("inert", "");

    const draw = () => {
      if (!canvas || !ctx || !loadedLogo.current) return;
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;

      const dpr = Math.min(devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(box.width * dpr));
      const height = Math.max(1, Math.round(box.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      if (reduced) return;

      const logicalWidth = STAGES[stageIndex.current];
      const logicalHeight = Math.max(1, Math.round(logicalWidth / ASPECT));
      const tiny = document.createElement("canvas");
      tiny.width = logicalWidth;
      tiny.height = logicalHeight;
      const tinyContext = tiny.getContext("2d");
      tinyContext.imageSmoothingEnabled = true;
      tinyContext.drawImage(loadedLogo.current, 0, 0, logicalWidth, logicalHeight);

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tiny, 0, 0, logicalWidth, logicalHeight, 0, 0, width, height);
    };

    const setStage = (index) => {
      stageIndex.current = index;
      draw();
    };

    const maybeReveal = () => {
      if (stopped || !readinessFinished || !brandSequenceFinished || revealTimer) return;
      setResolved(true);
      revealTimer = setTimeout(() => {
        if (stopped) return;
        document.body.style.overflow = "";
        appShell?.removeAttribute("inert");
        setExiting(true);
        exit = gsap.to(wrapRef.current, {
          clipPath: "circle(0% at 50% 50%)",
          duration: reduced ? 0.12 : 0.42,
          ease: "power2.inOut",
          onComplete: () => setVisible(false),
        });
      }, reduced ? 20 : 0);
    };

    const onLogoLoad = () => {
      if (stopped || sequenceStarted || !image?.complete || image.naturalWidth <= 0) return;
      sequenceStarted = true;
      loadedLogo.current = image;
      draw();

      if (reduced) {
        stageIndex.current = STAGES.length - 1;
        draw();
        setImageHandoff(true);
        brandSequenceFinished = true;
        finishBrandSequence();
        return;
      }

      setStage(0);
      const enterStage = (index, holdMs, next) => {
        stageTimers.push(setTimeout(() => {
          if (stopped) return;
          setStage(index);
          next?.();
        }, holdMs));
      };

      // Chain each plateau from the prior visible stage; a busy frame can lengthen,
      // but cannot collapse, a resolution state.
      enterStage(1, 200, () => enterStage(2, 250, () => enterStage(3, 270)));
      stageTimers.push(setTimeout(() => {
        if (stopped) return;
        setImageHandoff(true);
        lockTween = gsap.fromTo(finalRef.current, { scale: 1.018 }, { scale: 1, duration: 0.2, ease: "power3.out" });
        holdTimer = setTimeout(() => {
          if (stopped) return;
          brandSequenceFinished = true;
          finishBrandSequence();
        }, BRAND_SEQUENCE_MS - 950);
      }, 950));
    };

    const onLogoError = () => {
      if (stopped || sequenceStarted) return;
      sequenceStarted = true;
      // A missing logo must never trap the storefront behind the loader.
      brandSequenceFinished = true;
      finishBrandSequence();
    };

    image?.addEventListener("load", onLogoLoad);
    image?.addEventListener("error", onLogoError);
    if (image?.complete && image.naturalWidth > 0) onLogoLoad();

    const resize = new ResizeObserver(draw);
    if (displayRef.current) resize.observe(displayRef.current);

    const appReady = Promise.all([
      // Only Home needs the first cinematic frame before the document-entry
      // overlay exits. Shop, Collections, and commerce pages do not use it.
      ...(initialPageUsesHomeScene() ? [readinessImage(HERO_FRAME)] : []),
      document.fonts?.ready?.catch?.(() => undefined) ?? Promise.resolve(),
    ]);
    const readinessFallback = new Promise((resolve) => {
      fallbackTimer = setTimeout(() => resolve("bounded-fallback"), 3000);
    });

    Promise.race([appReady, readinessFallback]).then(() => {
      readinessFinished = true;
      maybeReveal();
    });
    brandSequence.then(() => {
      maybeReveal();
    });

    return () => {
      stopped = true;
      clearTimeout(fallbackTimer);
      clearTimeout(revealTimer);
      clearTimeout(holdTimer);
      lockTween?.kill();
      exit?.kill();
      stageTimers.forEach(clearTimeout);
      resize.disconnect();
      image?.removeEventListener("load", onLogoLoad);
      image?.removeEventListener("error", onLogoError);
      document.body.style.overflow = "";
      appShell?.removeAttribute("inert");
    };
  }, []);

  if (!visible) return null;
  const artworkOffset = reducedMotion ? "none" : "translateY(-16.25%)";

  return <div ref={wrapRef} data-sparkland-initial-loader data-loader-state={exiting ? "exiting" : resolved ? "resolved" : "active"} role="status" aria-label="The Sparkland storefront is preparing" className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#f8f8f6]" style={{ clipPath: "circle(150% at 50% 50%)" }}>
    <div
      ref={finalRef}
      className="relative shrink-0"
      style={{
        width: "min(64vw, 36rem)",
        maxWidth: "calc(100vw - 2rem)",
        aspectRatio: "941 / 449",
        transformOrigin: "center",
      }}
      aria-hidden="true"
    >
      <div ref={displayRef} className="absolute inset-0" style={{ aspectRatio: "941 / 449" }}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{ transform: artworkOffset, opacity: imageHandoff ? 0 : 1, transition: reducedMotion ? "none" : "opacity 100ms linear" }}
        />
        <img
          ref={logoRef}
          src={LOGO_SRC}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          style={{ transform: artworkOffset, opacity: imageHandoff ? 1 : 0, transition: reducedMotion ? "none" : "opacity 100ms linear" }}
        />
      </div>
    </div>
  </div>;
}

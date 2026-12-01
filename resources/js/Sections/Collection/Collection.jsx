import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { createCinematicFrameBuffer } from "../../Components/CinematicFrameBuffer.js";

gsap.registerPlugin(ScrollTrigger);

const framePaths = Array.from(
  { length: 80 },
  (_, index) => index === 79
    ? "/images/collection-sequence/frame-080.png.png"
    : `/images/collection-sequence/frame-${String(index + 1).padStart(3, "0")}.png`,
);

function Collection() {
  const sectionRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const titleRef = useRef(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const title = titleRef.current;
    const context = canvas.getContext("2d");
    const sequence = { frame: 0 };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let disposed = false;
    let drawQueued = false;
    let lastRequestedFrame = -1;
    let sequenceDirection = 1;

    const drawFrame = () => {
      drawQueued = false;
      if (disposed) return;

      const requested = Math.max(0, Math.min(framePaths.length - 1, Math.round(sequence.frame)));
      const resolved = frameBuffer.getFrame(requested, sequenceDirection);
      if (!resolved) return;
      const { image } = resolved;

      const bounds = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(bounds.width * dpr));
      const height = Math.max(1, Math.round(bounds.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, bounds.width, bounds.height);
      const scale = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
      const drawWidth = image.naturalWidth * scale;
      const drawHeight = image.naturalHeight * scale;
      context.drawImage(
        image,
        (bounds.width - drawWidth) / 2,
        (bounds.height - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
    };

    const requestDraw = () => {
      if (drawQueued) return;
      drawQueued = true;
      requestAnimationFrame(drawFrame);
    };

    const frameBuffer = createCinematicFrameBuffer(framePaths, {
      onFrameReady: (index) => {
        requestDraw();
        if (index === 0) ScrollTrigger.refresh();
      },
    });
    const requestSequenceWindow = () => {
      if (reducedMotion) return;
      const frame = Math.max(0, Math.min(framePaths.length - 1, Math.round(sequence.frame)));
      if (lastRequestedFrame < 0 && frame === 0) return;
      if (frame === lastRequestedFrame) return;
      if (lastRequestedFrame >= 0 && frame !== lastRequestedFrame) sequenceDirection = Math.sign(frame - lastRequestedFrame) || sequenceDirection;
      lastRequestedFrame = frame;
      frameBuffer.requestWindow(frame, { behind: 6, ahead: 14 });
    };

    // Only start the Collection sequence when the scene is within a measured
    // approach window. The 1,400px margin is enough for a gradual approach but
    // does not request Collection media on an idle Home entry.
    const proximityObserver = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      proximityObserver.disconnect();
      frameBuffer.requestWindow(0, { ahead: reducedMotion ? 0 : 7 });
    }, { rootMargin: "1400px 0px" });
    proximityObserver.observe(section);

    const resizeObserver = new ResizeObserver(requestDraw);
    resizeObserver.observe(canvas);

    const timeline = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: section,
        start: "top top",
        end: "bottom bottom",
        scrub: 1,
        invalidateOnRefresh: true,
      },
    });

    timeline
      .to(sequence, {
        frame: framePaths.length - 1,
        duration: 100,
        onUpdate: () => { requestDraw(); requestSequenceWindow(); },
      }, 0)
      .fromTo(
        title,
        { y: 100, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 100 },
        0,
      );

    ScrollTrigger.refresh();

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      proximityObserver.disconnect();
      frameBuffer.dispose();
      timeline.scrollTrigger?.kill();
      timeline.kill();
    };
  }, []);

  return (
    <section ref={sectionRef} className="relative h-[280svh] bg-white">
      <div
        ref={stageRef}
        className="sticky top-[76px] isolate h-[calc(100svh-76px)] overflow-hidden bg-white text-[#111111]"
      >
        <div
          ref={titleRef}
          className="pointer-events-none absolute left-1/2 top-[calc(50%-170px)] z-[1] w-full -translate-x-1/2 -translate-y-1/2 bg-clip-text text-center font-headline text-[clamp(5.5rem,14vw,14rem)] font-black uppercase leading-[0.8] tracking-[-0.055em] text-transparent sm:top-[calc(50%-190px)] md:top-[calc(50%-250px)] lg:top-[20px] xl:top-[20px]"
          style={{ backgroundImage: "linear-gradient(to bottom, rgb(0 87 200 / 1) 0%, rgb(0 87 200 / 0.92) 45%, rgb(0 87 200 / 0.45) 100%)" }}
          aria-hidden="true"
        >
          Collection
        </div>

        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 z-10 h-full w-full"
          aria-label="The Sparkland collection unfolding sequence"
          role="img"
        />
      </div>
    </section>
  );
}

export default Collection;

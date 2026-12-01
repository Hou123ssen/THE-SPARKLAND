/**
 * Demand-driven loader for scroll-controlled canvas sequences. It keeps one
 * decoded Image per requested frame, limits concurrent decode/network work, and
 * reprioritizes queued frames around the latest scroll position.
 */
export function createCinematicFrameBuffer(paths, { onFrameReady = () => {}, onFrameError = () => {}, concurrency = 4 } = {}) {
  const images = Array(paths.length).fill(null);
  const states = Array(paths.length).fill("idle");
  const activeImages = new Set();
  let queue = [];
  let active = 0;
  let center = 0;
  let previousCenter = 0;
  let disposed = false;

  const pump = () => {
    while (!disposed && active < concurrency && queue.length) {
      queue.sort((a, b) => {
        const distance = Math.abs(a - center) - Math.abs(b - center);
        if (distance) return distance;
        return center >= previousCenter ? b - a : a - b;
      });
      const index = queue.shift();
      if (states[index] !== "queued") continue;
      states[index] = "loading";
      active += 1;
      const image = new Image();
      activeImages.add(image);
      image.decoding = "async";
      image.fetchPriority = index === center ? "high" : "low";
      image.onload = async () => {
        try {
          if (typeof image.decode === "function") await image.decode();
        } catch {
          // Some browsers reject decode() after already firing load. naturalWidth
          // is the safe decoded-image readiness check in that case.
        }
        active -= 1;
        activeImages.delete(image);
        if (disposed) return;
        image.onload = null;
        image.onerror = null;
        if (!image.complete || image.naturalWidth <= 0) {
          states[index] = "failed";
          onFrameError(index);
        } else {
          images[index] = image;
          states[index] = "ready";
          onFrameReady(index, image);
        }
        pump();
      };
      image.onerror = () => {
        active -= 1;
        activeImages.delete(image);
        if (disposed) return;
        image.onload = null;
        image.onerror = null;
        states[index] = "failed";
        onFrameError(index);
        pump();
      };
      image.src = paths[index];
    }
  };

  const requestWindow = (frame, { behind = 0, ahead = 5 } = {}) => {
    if (disposed || !paths.length) return;
    previousCenter = center;
    center = Math.max(0, Math.min(paths.length - 1, Math.round(frame)));
    const start = Math.max(0, center - behind);
    const end = Math.min(paths.length - 1, center + ahead);
    const wanted = new Set();
    for (let index = start; index <= end; index += 1) wanted.add(index);

    // Drop obsolete, not-yet-started work after a rapid scroll jump.
    queue = queue.filter((index) => {
      if (wanted.has(index)) return true;
      states[index] = "idle";
      return false;
    });
    for (let index = start; index <= end; index += 1) {
      if (states[index] !== "idle") continue;
      states[index] = "queued";
      queue.push(index);
    }
    pump();
  };

  const getFrame = (frame, preferredDirection = 0) => {
    const target = Math.max(0, Math.min(paths.length - 1, Math.round(frame)));
    if (images[target]) return { index: target, image: images[target] };
    // At the first frame, never briefly show a future frame and then jump back
    // when frame zero finishes decoding.
    if (target === 0) return null;
    for (let distance = 1; distance < paths.length; distance += 1) {
      const before = target - distance;
      const after = target + distance;
      const first = preferredDirection < 0 ? after : before;
      const second = preferredDirection < 0 ? before : after;
      if (first >= 0 && first < paths.length && images[first]) return { index: first, image: images[first] };
      if (second >= 0 && second < paths.length && images[second]) return { index: second, image: images[second] };
    }
    return null;
  };

  const dispose = () => {
    disposed = true;
    queue = [];
    activeImages.forEach((image) => {
      image.onload = null;
      image.onerror = null;
      image.src = "";
    });
    activeImages.clear();
    images.forEach((image) => {
      if (!image) return;
      image.onload = null;
      image.onerror = null;
      // Keep completed image sources in the browser cache; only release our
      // component references at unmount.
    });
  };

  return { requestWindow, getFrame, dispose, getState: (index) => states[index] };
}

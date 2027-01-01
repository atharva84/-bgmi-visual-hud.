(() => {
  const BARS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  const DRAWABLE_CLASS = "CAMetalLayerDrawable";

  function nowMs() {
    return (typeof performance !== "undefined" && typeof performance.now === "function")
      ? performance.now()
      : Date.now();
  }

  function readBool(key, fallback) {
    const v = pref(key);
    if (v === undefined || v === null || v === "") return fallback;
    return v === true || v === 1 || v === "true" || v === "1";
  }

  function readNum(key, fallback) {
    const n = Number(pref(key));
    return (Number.isFinite(n) && n > 0) ? n : fallback;
  }

  function buildGraph(samples, maxScale) {
    let out = "";
    for (let i = 0; i < samples.length; i++) {
      const ratio = Math.max(0, Math.min(1, samples[i] / maxScale));
      const idx = Math.min(BARS.length - 1, Math.floor(ratio * (BARS.length - 1)));
      out += BARS[idx];
    }
    return out;
  }

  if (!readBool("enabled", true)) {
    log("[BGMI-FPS] Disabled.");
    return;
  }

  let windowStart = 0;
  let lastFrameTs = 0;
  let frameCount = 0;
  let worstDeltaMs = 0;
  const history = [];

  function onFramePresented() {
    if (!readBool("enabled", true)) return;

    const ts = nowMs();

    // First frame sets the baseline without skewing the reading
    if (windowStart === 0) {
      windowStart = ts;
      lastFrameTs = ts;
      frameCount = 0;
      worstDeltaMs = 0;
      return;
    }

    const deltaMs = ts - lastFrameTs;
    lastFrameTs = ts;

    if (deltaMs > 0) {
      frameCount += 1;
      if (deltaMs > worstDeltaMs) worstDeltaMs = deltaMs;
    }

    const windowMs = Math.max(250, readNum("windowMs", 500));
    const elapsed = ts - windowStart;

    if (elapsed >= windowMs) {
      const fps = (frameCount * 1000) / elapsed;
      const avgMs = frameCount > 0 ? elapsed / frameCount : 0;
      const lowFps = worstDeltaMs > 0 ? Math.min(fps, 1000 / worstDeltaMs) : 0;
      const graphWidth = Math.max(10, Math.round(readNum("graphWidth", 24)));
      const maxScale = Math.max(30, readNum("maxScale", 120));

      history.push(fps);
      while (history.length > graphWidth) history.shift();

      const stats =
        `[BGMI-FPS] ${fps.toFixed(1)} fps | ` +
        `avg ${avgMs.toFixed(1)} ms | ` +
        `low ${lowFps.toFixed(1)} fps | ` +
        `frames ${frameCount}`;

      if (readBool("logGraph", true)) {
        log(`${stats} | ${buildGraph(history, maxScale)} (${maxScale})`);
      } else {
        log(stats);
      }

      windowStart = ts;
      frameCount = 0;
      worstDeltaMs = 0;
    }
  }

  function safeHook(cls, sel, fn) {
    try {
      hook(cls, sel, fn);
      return true;
    } catch (e) {
      log(`[BGMI-FPS] Failed to hook ${cls}.${sel}: ${e}`);
      return false;
    }
  }

  let hooked = 0;

  if (safeHook(DRAWABLE_CLASS, "present", (self, orig) => {
    const res = orig();
    onFramePresented();
    return res;
  })) hooked++;

  if (safeHook(DRAWABLE_CLASS, "presentAfterMinimumDuration:", (self, orig, duration) => {
    const res = orig(duration);
    onFramePresented();
    return res;
  })) hooked++;

  if (safeHook(DRAWABLE_CLASS, "presentAtTime:", (self, orig, time) => {
    const res = orig(time);
    onFramePresented();
    return res;
  })) hooked++;

  // Report genuine 0 FPS during render stalls
  if (typeof setInterval === "function") {
    setInterval(() => {
      if (!readBool("enabled", true) || lastFrameTs === 0) return;
      const windowMs = Math.max(250, readNum("windowMs", 500));
      if (nowMs() - lastFrameTs > windowMs * 1.5) {
        const graphWidth = Math.max(10, Math.round(readNum("graphWidth", 24)));
        const maxScale = Math.max(30, readNum("maxScale", 120));
        history.push(0);
        while (history.length > graphWidth) history.shift();
        log(`[BGMI-FPS] 0.0 fps (stalled) | ${buildGraph(history, maxScale)} (${maxScale})`);
        windowStart = 0;
        frameCount = 0;
        worstDeltaMs = 0;
      }
    }, 1000);
  }

  log(`[BGMI-FPS] Ready (${hooked}/3 hooks active on ${DRAWABLE_CLASS}).`);
})();

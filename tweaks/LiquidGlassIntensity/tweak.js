// Liquid Glass Intensity — SpringBoard tweak
// Adjusts glass/blur/material intensity in SpringBoard while keeping labels and icons crisp.
// Limitation: Jinsb SpringBoard scripts run only inside SpringBoard (not inside separate apps).

let active = true;
let loggedClasses = false;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function getIntensity() {
  const n = Number(pref("intensity"));
  return clamp((Number.isFinite(n) ? n : 50) / 100, 0, 1);
}

function adjustEffectViews(targetAlpha, logNames) {
  if (!cls("UIVisualEffectView")) return 0;
  let touched = 0;
  const seen = logNames ? {} : null;

  for (const ev of views("UIVisualEffectView")) {
    try {
      const eff = ev.effect();
      if (!eff) continue;
      const effName = String(eff.class());
      if (seen) seen["effect:" + effName] = true;

      // Only adjust blur / glass effect views
      if (!effName.includes("Glass") && !effName.includes("Blur")) continue;

      let cv = null;
      try { cv = ev.contentView(); } catch (e) {}

      const subs = ev.subviews();
      if (!subs || !subs.length) continue;

      for (const sub of subs) {
        try {
          if (cv && sub.isEqual_(cv)) continue; // keep icons/labels inside contentView at 100%
          const sName = String(sub.class());
          if (seen) seen["subview:" + sName] = true;
          if (Math.abs(Number(sub.alpha()) - targetAlpha) > 0.01) {
            sub.setAlpha_(targetAlpha);
          }
          touched++;
        } catch (e) {}
      }
    } catch (e) {}
  }

  if (seen && !loggedClasses) {
    const keys = Object.keys(seen);
    if (keys.length) {
      log("Detected UIVisualEffect items:", keys.join(", "));
      loggedClasses = true;
    }
  }
  return touched;
}

function adjustMaterials(targetWeight) {
  if (!cls("MTMaterialView")) return 0;
  let touched = 0;
  for (const mv of views("MTMaterialView")) {
    try {
      if (mv.respondsToSelector_("setWeighting:")) {
        if (Math.abs(Number(mv.weighting()) - targetWeight) > 0.01) {
          mv.setWeighting_(targetWeight);
        }
        touched++;
      } else if (mv.respondsToSelector_("backdropView")) {
        const bd = mv.backdropView();
        if (bd) {
          bd.setAlpha_(targetWeight);
          touched++;
        }
      }
    } catch (e) {}
  }
  return touched;
}

function adjustDock(isOn, intensity) {
  const dockMode = String(pref("dockMode") || "Follow Slider");
  const dockAlpha = !isOn || dockMode === "Stock (100%)"
    ? 1.0
    : dockMode === "Clear (0%)"
      ? 0.0
      : intensity;

  if (cls("SBDockView")) {
    for (const dock of views("SBDockView")) {
      try {
        if (dock.respondsToSelector_("setBackgroundAlpha:")) {
          dock.setBackgroundAlpha_(dockAlpha);
        }
      } catch (e) {}
    }
  }

  if (cls("SBFloatingDockPlatterView")) {
    for (const platter of views("SBFloatingDockPlatterView")) {
      try {
        if (platter.respondsToSelector_("sbh_removeGlass") && platter.respondsToSelector_("sbh_applyDockGlass")) {
          whenGone(platter, "sbh_applyDockGlass", 0);
          const wantClear = isOn && dockMode === "Clear (0%)";
          if (platter.sbh_hasGlass() === wantClear) {
            wantClear ? platter.sbh_removeGlass() : platter.sbh_applyDockGlass();
          }
        }
      } catch (e) {}
    }
  }
}

function applyAll(isOn) {
  const intensity = isOn ? getIntensity() : 1.0;
  const glassAlpha = isOn && pref("applyGlass") ? intensity : 1.0;
  const matWeight = isOn && pref("applyMaterials") ? intensity : 1.0;
  const wantLog = !!pref("debugLog");

  adjustEffectViews(glassAlpha, wantLog);
  adjustMaterials(matWeight);
  adjustDock(isOn, intensity);
}

log("Liquid Glass Intensity loaded on", device.model, "iOS", device.system);
applyAll(active);
every(1.5, () => {
  if (active) applyAll(true);
});
onPrefs(() => {
  loggedClasses = false;
  applyAll(active);
});
onSwitch(state => {
  active = !!state;
  applyAll(active);
});

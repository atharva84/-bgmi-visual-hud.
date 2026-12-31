// BGMI Visual HUD (com.pubg.imobile)
// Visual-only dark translucent floating HUD using supported Jinsb JS APIs.

const HUD_TAG = 90471;
const EXPANDED_W = 182;
const COMPACT_W = 116;
const COMPACT_H = 28;
const PAD_X = 10;
const PAD_Y = 7;
const LINE_H = 16;

let tweakActive = true;
let lastCompactPref = !!pref("compact");
let isCompact = lastCompactPref;
let customOrigin = null; // null = follow package.json Preset Position + Offsets
let lastPresetSig = "";

let hud = null;
let blurView = null;
let dotView = null;
let headerLabel = null;
let bodyLabel = null;
let hostWindow = null;

const startedAt = Date.now();
let dragState = null;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function numPref(key, fallback) {
  const v = Number(pref(key));
  return Number.isFinite(v) ? v : fallback;
}

function presetSignature() {
  return [
    String(pref("position") || "Top Right"),
    numPref("offsetX", 16),
    numPref("offsetY", 48),
  ].join("|");
}

function findHostWindow() {
  const wins = views("UIWindow");
  let fallback = null;
  for (const w of wins) {
    try {
      if (w.isHidden()) continue;
      const b = w.bounds();
      if (!b || b[2] < 120 || b[3] < 120) continue;
      const lvl = Number(w.windowLevel());
      if (lvl > 1000) continue;
      if (w.isKeyWindow()) return w;
      if (!fallback) fallback = w;
    } catch (e) {}
  }
  return fallback;
}

function formatTimer() {
  const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
}

function readTelemetryLines() {
  const lines = [];

  if (pref("showBattery")) {
    let batText = "BAT --";
    try {
      const dev = cls("UIDevice").currentDevice();
      dev.setBatteryMonitoringEnabled_(true);
      const lvl = Number(dev.batteryLevel());
      const state = Number(dev.batteryState());
      const pct = lvl >= 0 ? Math.round(lvl * 100) + "%" : "--";
      const icon = state === 2 ? " CHG" : state === 3 ? " FULL" : "";
      batText = "BAT " + pct + icon;
    } catch (e) {}

    let thermText = "";
    try {
      const st = Number(cls("NSProcessInfo").processInfo().thermalState());
      const names = ["Cool", "Warm", "Hot", "Crit"];
      thermText = "  " + (names[st] || "Cool");
    } catch (e) {}

    lines.push(batText + thermText);
  }

  if (pref("showDevice")) {
    lines.push(device.model + " · iOS " + device.system);
  }

  if (pref("showTimer")) {
    lines.push("TIME " + formatTimer());
  }

  if (!lines.length) {
    lines.push("Visual HUD Active");
  }

  return lines;
}

function currentHudSize(lineCount) {
  if (isCompact) return [COMPACT_W, COMPACT_H];
  const h = PAD_Y + 18 + 4 + lineCount * LINE_H + PAD_Y;
  return [EXPANDED_W, h];
}

function computeOrigin(winBounds, size) {
  const winW = winBounds[2];
  const winH = winBounds[3];
  const maxX = Math.max(4, winW - size[0] - 4);
  const maxY = Math.max(4, winH - size[1] - 4);

  if (customOrigin) {
    return [clamp(customOrigin[0], 4, maxX), clamp(customOrigin[1], 4, maxY)];
  }

  const pos = String(pref("position") || "Top Right");
  const ox = numPref("offsetX", 16);
  const oy = numPref("offsetY", 48);

  let x = ox;
  let y = oy;
  if (pos === "Top Right" || pos === "Bottom Right") x = winW - size[0] - ox;
  if (pos === "Bottom Left" || pos === "Bottom Right") y = winH - size[1] - oy;

  return [clamp(x, 4, maxX), clamp(y, 4, maxY)];
}

function ensureHud() {
  const win = findHostWindow();
  if (!win) return false;

  const needCreate = !hud;
  if (needCreate) {
    const UIImageView = cls("UIImageView");
    const UIView = cls("UIView");
    const UILabel = cls("UILabel");
    const UIColor = cls("UIColor");
    const UIFont = cls("UIFont");

    hud = UIImageView.alloc().initWithFrame_([16, 48, EXPANDED_W, 90]);
    hud.setTag_(HUD_TAG);
    hud.setUserInteractionEnabled_(true);
    hud.setClipsToBounds_(true);
    hud.setBackgroundColor_(UIColor.colorWithRed_green_blue_alpha_(0.05, 0.07, 0.11, 0.78));

    const layer = hud.layer();
    layer.setCornerRadius_(12);
    layer.setBorderWidth_(1);
    try {
      layer.setBorderColor_(UIColor.colorWithWhite_alpha_(1.0, 0.16).CGColor());
    } catch (e) {}

    try {
      const blur = cls("UIBlurEffect").effectWithStyle_(2); // UIBlurEffectStyleDark
      if (blur) {
        blurView = cls("UIVisualEffectView").alloc().initWithEffect_(blur);
        blurView.setFrame_([0, 0, EXPANDED_W, 90]);
        blurView.setUserInteractionEnabled_(false);
        try {
          blurView.contentView().setUserInteractionEnabled_(false);
        } catch (e) {}
        hud.addSubview_(blurView);
      }
    } catch (e) {}

    dotView = UIView.alloc().initWithFrame_([PAD_X, 11, 7, 7]);
    dotView.setUserInteractionEnabled_(false);
    dotView.setBackgroundColor_(UIColor.colorWithRed_green_blue_alpha_(0.20, 0.83, 0.60, 1.0));
    dotView.layer().setCornerRadius_(3.5);
    hud.addSubview_(dotView);

    headerLabel = UILabel.alloc().initWithFrame_([PAD_X + 12, 6, EXPANDED_W - PAD_X * 2 - 12, 16]);
    headerLabel.setUserInteractionEnabled_(false);
    headerLabel.setTextColor_(UIColor.colorWithWhite_alpha_(0.96, 1.0));
    headerLabel.setFont_(UIFont.systemFontOfSize_weight_(11, 0.3));
    headerLabel.setText_("BGMI HUD");
    hud.addSubview_(headerLabel);

    bodyLabel = UILabel.alloc().initWithFrame_([PAD_X, PAD_Y + 20, EXPANDED_W - PAD_X * 2, 48]);
    bodyLabel.setUserInteractionEnabled_(false);
    bodyLabel.setNumberOfLines_(0);
    bodyLabel.setTextColor_(UIColor.colorWithWhite_alpha_(0.84, 1.0));
    bodyLabel.setFont_(UIFont.monospacedDigitSystemFontOfSize_weight_(11, 0.2));
    hud.addSubview_(bodyLabel);

    whenGone(hud, "setHidden:", 1);
    log("BGMI Visual HUD created");
  }

  let attached = false;
  try {
    const sv = hud.superview();
    attached = !!(sv && sv.isEqual_(win));
  } catch (e) {}

  if (!attached) {
    win.addSubview_(hud);
  }
  hostWindow = win;
  win.bringSubviewToFront_(hud);
  return true;
}

function updateHud() {
  if (!ensureHud()) return;

  const show = tweakActive && !!pref("visible");
  hud.setHidden_(!show);
  if (!show) return;

  const alpha = clamp(numPref("opacity", 85) / 100, 0.3, 1.0);
  hud.setAlpha_(alpha);

  const lines = readTelemetryLines();
  const size = currentHudSize(lines.length);
  const winBounds = hostWindow.bounds();
  const origin = computeOrigin(winBounds, size);

  hud.setFrame_([origin[0], origin[1], size[0], size[1]]);
  if (blurView) blurView.setFrame_([0, 0, size[0], size[1]]);

  if (isCompact) {
    dotView.setFrame_([PAD_X, 10.5, 7, 7]);
    headerLabel.setFrame_([PAD_X + 12, 6, size[0] - PAD_X * 2 - 12, 16]);
    headerLabel.setText_(pref("showTimer") ? "HUD " + formatTimer() : "BGMI HUD");
    bodyLabel.setHidden_(true);
  } else {
    dotView.setFrame_([PAD_X, PAD_Y + 4.5, 7, 7]);
    headerLabel.setFrame_([PAD_X + 12, PAD_Y, size[0] - PAD_X * 2 - 12, 16]);
    headerLabel.setText_("BGMI HUD");
    bodyLabel.setHidden_(false);
    bodyLabel.setFrame_([PAD_X, PAD_Y + 20, size[0] - PAD_X * 2, lines.length * LINE_H]);
    bodyLabel.setText_(lines.join("\n"));
  }
}

// Drag & tap-to-collapse using UIImageView touch hooks (does not run on BGMI's game view)
function isOurHud(view) {
  try { return view && Number(view.tag()) === HUD_TAG; } catch (e) { return false; }
}

hook("UIImageView", "touchesBegan:withEvent:", (self, orig, touches, event) => {
  if (!isOurHud(self)) { orig(); return; }
  try {
    const touch = touches.anyObject();
    const parent = self.superview();
    if (!touch || !parent) return;
    const pt = touch.locationInView_(parent);
    const fr = self.frame();
    dragState = { startX: pt[0], startY: pt[1], origX: fr[0], origY: fr[1], moved: false };
  } catch (e) {}
});

hook("UIImageView", "touchesMoved:withEvent:", (self, orig, touches, event) => {
  if (!isOurHud(self)) { orig(); return; }
  if (!dragState) return;
  try {
    const touch = touches.anyObject();
    const parent = self.superview();
    if (!touch || !parent) return;
    const pt = touch.locationInView_(parent);
    const dx = pt[0] - dragState.startX;
    const dy = pt[1] - dragState.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) dragState.moved = true;
    const pb = parent.bounds();
    const fr = self.frame();
    const nx = clamp(dragState.origX + dx, 4, Math.max(4, pb[2] - fr[2] - 4));
    const ny = clamp(dragState.origY + dy, 4, Math.max(4, pb[3] - fr[3] - 4));
    customOrigin = [nx, ny];
    self.setFrame_([nx, ny, fr[2], fr[3]]);
  } catch (e) {}
});

hook("UIImageView", "touchesEnded:withEvent:", (self, orig, touches, event) => {
  if (!isOurHud(self)) { orig(); return; }
  const wasTap = dragState && !dragState.moved;
  dragState = null;
  if (wasTap) {
    isCompact = !isCompact;
    updateHud();
  }
});

hook("UIImageView", "touchesCancelled:withEvent:", (self, orig, touches, event) => {
  if (!isOurHud(self)) { orig(); return; }
  dragState = null;
});

lastPresetSig = presetSignature();
updateHud();
every(1, () => updateHud());

onPrefs(() => {
  const sig = presetSignature();
  if (sig !== lastPresetSig) {
    lastPresetSig = sig;
    customOrigin = null; // User changed preset/offset in Settings: snap to new position
  }
  const compactPref = !!pref("compact");
  if (compactPref !== lastCompactPref) {
    lastCompactPref = compactPref;
    isCompact = compactPref;
  }
  updateHud();
});

onSwitch(on => {
  tweakActive = !!on;
  updateHud();
});

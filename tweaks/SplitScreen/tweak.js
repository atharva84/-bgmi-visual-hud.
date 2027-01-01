// SplitScreen (MilkyWay) — SpringBoard tweak
// Arranges 1 or 2 open MilkyWay windows (MWWindowView) into an iPad-style Split Screen layout.

let active = true;
let lastSig = "";

function numPref(key, fallback) {
  const v = Number(pref(key));
  return Number.isFinite(v) ? v : fallback;
}

function ratioFirst() {
  const r = String(pref("ratio") || "50 / 50");
  if (r === "60 / 40") return 0.6;
  if (r === "40 / 60") return 0.4;
  return 0.5;
}

function winId(w, idx) {
  try {
    const b = w.bundleIdentifier();
    if (b) return String(b);
  } catch (e) {}
  return "win" + idx;
}

function sameFrame(a, b) {
  if (!a || !b) return false;
  return (
    Math.abs(a[0] - b[0]) < 1.5 &&
    Math.abs(a[1] - b[1]) < 1.5 &&
    Math.abs(a[2] - b[2]) < 1.5 &&
    Math.abs(a[3] - b[3]) < 1.5
  );
}

function computeSlots(parentW, parentH, count) {
  const topM = numPref("topMargin", 58);
  const botM = numPref("bottomMargin", 28);
  const sideM = numPref("sideMargin", 6);
  const gap = numPref("gap", 6);

  const usableX = sideM;
  const usableY = topM;
  const usableW = Math.max(120, parentW - sideM * 2);
  const usableH = Math.max(160, parentH - topM - botM);

  const dir = String(pref("direction") || "Auto");
  const isLandscape = parentW > parentH;
  const sideBySide = dir === "Left / Right" || (dir === "Auto" && isLandscape);

  const r1 = ratioFirst();

  if (sideBySide) {
    const w1 = Math.floor((usableW - gap) * r1);
    const w2 = usableW - gap - w1;
    const slot1 = [usableX, usableY, w1, usableH];
    const slot2 = [usableX + w1 + gap, usableY, w2, usableH];
    return count === 1 ? [slot1, slot2] : [slot1, slot2];
  } else {
    const h1 = Math.floor((usableH - gap) * r1);
    const h2 = usableH - gap - h1;
    const slot1 = [usableX, usableY, usableW, h1];
    const slot2 = [usableX, usableY + h1 + gap, usableW, h2];
    return count === 1 ? [slot1, slot2] : [slot1, slot2];
  }
}

function applySplit(force) {
  if (!active) return;

  const all = views("MWWindowView");
  if (!all || !all.length) {
    lastSig = "";
    return;
  }

  const openWins = [];
  for (const w of all) {
    try {
      if (w.isHidden()) continue;
      if (!w.isOpen()) continue; // skip minimized MilkyWay windows
      const sv = w.superview();
      if (!sv) continue;
      openWins.push({ view: w, parent: sv, id: winId(w, openWins.length) });
    } catch (e) {}
  }

  if (!openWins.length) {
    lastSig = "";
    return;
  }

  const pb = openWins[0].parent.bounds();
  if (!pb || pb[2] < 100 || pb[3] < 100) return;

  const targets = openWins.slice(0, 2);
  const sig = [
    targets.map(t => t.id).join(","),
    Math.round(pb[2]) + "x" + Math.round(pb[3]),
    String(pref("direction")),
    String(pref("ratio")),
    String(pref("singleMode")),
    numPref("gap", 6),
    numPref("topMargin", 58),
    numPref("bottomMargin", 28),
    numPref("sideMargin", 6),
  ].join("|");

  const lock = !!pref("lockLayout");
  if (!force && !lock && sig === lastSig) return;
  lastSig = sig;

  const slots = computeSlots(pb[2], pb[3], targets.length);

  if (targets.length === 1) {
    const mode = String(pref("singleMode") || "Top / Left Half");
    if (mode === "Leave Free") return;
    const slot = mode === "Bottom / Right Half" ? slots[1] : slots[0];
    const w = targets[0].view;
    if (!sameFrame(w.frame(), slot)) {
      w.setFrame_(slot);
      w.layoutSubviews();
    }
    return;
  }

  for (let i = 0; i < 2; i++) {
    const w = targets[i].view;
    const slot = slots[i];
    if (!sameFrame(w.frame(), slot)) {
      w.setFrame_(slot);
      w.layoutSubviews();
    }
  }
}

log("SplitScreen (MilkyWay) loaded on", device.model, "iOS", device.system);
applySplit(true);
every(1.2, () => applySplit(false));
onPrefs(() => applySplit(true));
onSwitch(on => {
  active = !!on;
  if (active) applySplit(true);
});

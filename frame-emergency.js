// BeNear frame: Emergency screen and calls. Everything here is a SAFE MOCKUP:
// nothing is ever dialled (no tel: link, no phone API) and no voice is sent.
//
// - Emergency numbers (1669 / 191 / 199): the call screen rings softly, then shows
//   "Connected" by itself so the flow can be demoed. The family's phones get an
//   emergency card right away.
// - Family calls go both ways through call-link.js: the frame rings the family's
//   phones (or a phone rings the frame), it connects when someone taps Accept, and
//   hanging up on either side ends it on both.

import { EMERGENCY_NUMBERS } from "./config.js?v=2";
import { playTones, chime, ding } from "./shared.js?v=10";
import { createCallLink } from "./call-link.js?v=1";

export function initEmergency({ store, getElderName, getFamilyNames, onCallChange }) {
  const $ = (id) => document.getElementById(id);
  let call = null; // emergency-number call: { target, state: "ringing" | "connected", started, timers, ring }
  let sound = null, timer = null;

  const link = createCallLink({
    store,
    me: () => ({ side: "frame", name: getElderName() }),
    isForMe: (m) => m.to?.side === "frame",
    isBusy: () => !!call,
  });

  function render() {
    const grid = $("sosServices");
    grid.innerHTML = "";
    EMERGENCY_NUMBERS.forEach((n) => {
      const b = document.createElement("button");
      b.className = "sos-btn service";
      b.innerHTML = `<span class="sos-icon"></span><span class="sos-label"></span><span class="sos-num"></span>`;
      b.querySelector(".sos-icon").textContent = n.icon;
      b.querySelector(".sos-label").textContent = n.label;
      b.querySelector(".sos-num").textContent = n.number;
      b.onclick = () => startServiceCall({ label: n.label, number: n.number, icon: n.icon });
      grid.append(b);
    });
    const fam = $("sosFamily");
    fam.innerHTML = "";
    const names = getFamilyNames();
    const list = ["My family", ...names.slice(0, 2)]; // "My family" rings every phone
    list.forEach((name) => {
      const b = document.createElement("button");
      b.className = "sos-btn family";
      b.innerHTML = `<span class="sos-icon">📞</span><span class="sos-label"></span>`;
      b.querySelector(".sos-label").textContent = name === "My family" ? "Call my family" : `Call ${name}`;
      b.onclick = () => callFamily(name === "My family" ? null : name);
      fam.append(b);
    });
  }

  // ── sounds ──
  function stopSound() { clearInterval(sound); sound = null; }
  function loop(fn, every) { stopSound(); fn(); sound = setInterval(fn, every); }
  const ringback = () => playTones([[440, 0, 1.1], [480, 0, 1.1]], 0.05); // "calling…"
  const ringtone = () => ding();                                          // someone is calling the frame

  // ── shared call screen ──
  function showScreen({ state, icon, name, status, note, ack = "", buttons }) {
    const scr = $("callScreen");
    scr.hidden = false;
    scr.dataset.state = state;
    $("callIcon").textContent = icon;
    $("callName").textContent = name;
    $("callStatus").textContent = status;
    $("callNote").textContent = note;
    $("callAck").textContent = ack;
    $("callIncoming").hidden = buttons !== "answer";
    $("callEnd").hidden = buttons !== "end";
  }
  const clock = (since) => { const s = Math.max(0, Math.floor((Date.now() - since) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  // ── calls to emergency numbers (simulated) ──
  function startServiceCall(target) {
    if (call || link.active()) return;
    call = { target, state: "ringing", started: 0, timers: [], acks: [] };
    paintService();
    loop(ringback, 3000);
    // A demo call "connects" by itself after a few rings.
    call.timers.push(setTimeout(() => {
      if (!call) return;
      stopSound(); chime();
      call.state = "connected"; call.started = Date.now();
      paintService();
      call.timers.push(setInterval(paintService, 1000));
    }, 6000));
    store.send("sos", {
      elder: getElderName(), kind: "service", label: target.label, number: target.number, at: new Date().toISOString(),
    }).catch((e) => console.warn("Couldn't tell the family", e));
    onCallChange?.(true);
  }
  function paintService() {
    if (!call) return;
    const t = call.target, on = call.state === "connected";
    showScreen({
      state: on ? "connected" : "ringing", icon: t.icon, name: `${t.label} ${t.number}`,
      status: on ? `Connected · ${clock(call.started)}` : "Calling…",
      note: on ? `This is a practice call for the demo. In a real emergency, call ${t.number} from a phone.` : "Demo call: nothing is being dialled.",
      ack: call.acks.length ? `❤️ ${call.acks.join(" and ")} ${call.acks.length > 1 ? "are" : "is"} on the way` : "",
      buttons: "end",
    });
  }
  function endServiceCall() {
    if (!call) return;
    stopSound();
    call.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    store.send("sos-end", { elder: getElderName(), label: call.target.label }).catch(() => {});
    call = null;
    $("callScreen").hidden = true;
    onCallChange?.(false);
  }

  // ── family calls, both ways ──
  /** name null = ring every family phone. */
  function callFamily(name, { reason = "" } = {}) {
    if (call) return false;
    return link.start({ side: "family", name }, { emergency: true, reason });
  }

  let lastState = null;
  link.on((c) => {
    clearInterval(timer);
    if (!c) { lastState = null; stopSound(); if (!call) $("callScreen").hidden = true; onCallChange?.(!!call); return; }
    const who = c.peer?.name || "My family";
    const key = c.role + c.state;
    if (key !== lastState) {
      lastState = key;
      if (c.state !== "ringing") stopSound();
      if (c.state === "ringing") loop(c.role === "caller" ? ringback : ringtone, 3000);
      if (c.state === "connected") chime();
    }
    const paint = () => {
      if (c.state === "ringing" && c.role === "caller") {
        showScreen({ state: "ringing", icon: "❤️", name: who, status: "Calling…",
          note: c.peer?.name ? `${who}'s phone is ringing. Demo call: no voice.` : "Everyone's phone is ringing. Demo call: no voice.", buttons: "end" });
      } else if (c.state === "ringing") {
        showScreen({ state: "incoming", icon: "📱", name: who, status: "is calling you",
          note: "Tap the green button to answer. Demo call: no voice.", buttons: "answer" });
      } else if (c.state === "connected") {
        showScreen({ state: "connected", icon: "❤️", name: who, status: `Connected · ${clock(c.startedAt)}`,
          note: `You're connected with ${who}. Demo call: no voice.`,
          ack: c.onway.length ? `❤️ ${c.onway.join(" and ")} ${c.onway.length > 1 ? "are" : "is"} on the way` : "", buttons: "end" });
      } else {
        const why = {
          "no-answer": "No answer", declined: `${who} can't answer right now`, busy: `${who} is on another call`,
          missed: "Missed call", dropped: "Call dropped", hangup: "Call ended", "remote-end": "Call ended",
        }[c.endReason] || "Call ended";
        showScreen({ state: "ended", icon: c.role === "caller" ? "❤️" : "📱", name: who, status: why,
          note: c.endReason === "no-answer" ? "Try again, or call 1669 if it's urgent." : "", buttons: "none" });
      }
    };
    paint();
    if (c.state === "connected") timer = setInterval(paint, 1000);
    onCallChange?.(c.state !== "ended" || !!call);
  });

  $("callEnd").onclick = () => (call ? endServiceCall() : link.hangup());
  $("callAccept").onclick = () => link.accept();
  $("callDecline").onclick = () => link.decline();

  // Family replies to an emergency-number call.
  store.onLive((event, data) => {
    if (event === "sos-ack" && call && data.by && !call.acks.includes(data.by)) {
      call.acks.push(data.by); paintService(); chime();
    }
  });

  return { render, callFamily, inCall: () => !!call || link.active() };
}

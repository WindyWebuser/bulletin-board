// BeNear family phone: pretend calls with the frame, both ways (no voice).
//
// - The frame calls you (from its Emergency screen, or after Grandma says "help"):
//   a full-screen incoming call with Accept / Decline, and a ringtone while the app is open.
// - The Call tab rings Grandma's frame, which shows big Accept / Decline buttons.
// Either side hanging up ends the call on both (see call-link.js).

import { playTones, formatTime } from "./shared.js?v=10";
import { createCallLink } from "./call-link.js?v=1";

export function initFamilyCall({ store, getMyName, getElderName, notify, onCallChange }) {
  const $ = (id) => document.getElementById(id);
  const recent = []; // this visit only: { dir: "in" | "out", who, at, secs, result }
  let sound = null, timer = null, lastKey = "";

  const link = createCallLink({
    store,
    me: () => ({ side: "family", name: getMyName() }),
    isForMe: (m) => m.to?.side === "family" && (!m.to.name || m.to.name === getMyName()) && m.by?.name !== getMyName(),
  });

  // The frame calling someone else in the family: let everyone know.
  store.onLive((event, m) => {
    if (event === "call" && m?.type === "ring" && m.by?.side === "frame" && m.to?.name && m.to.name !== getMyName()) {
      notify(`📞 ${m.by.name} is calling ${m.to.name}`, m.emergency ? "From the Emergency screen on the frame (demo)." : "");
    }
  });

  // ── sounds ──
  const stopSound = () => { clearInterval(sound); sound = null; try { navigator.vibrate?.(0); } catch {} };
  const loop = (fn, every) => { stopSound(); fn(); sound = setInterval(fn, every); };
  const ringtone = () => { playTones([[880, 0, 0.32], [660, 0.36, 0.32], [880, 0.9, 0.32], [660, 1.26, 0.32]], 0.14); try { navigator.vibrate?.([300, 200, 300]); } catch {} };
  const ringback = () => playTones([[440, 0, 1.1], [480, 0, 1.1]], 0.05);
  const clock = (since) => { const s = Math.max(0, Math.floor((Date.now() - since) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  // ── call screen ──
  function paint(c) {
    const L = $("callLayer");
    const who = c.peer?.side === "frame" ? c.peer.name || getElderName() : c.peer?.name || getElderName();
    L.dataset.state = c.state === "ringing" && c.role === "callee" ? "incoming" : c.state;
    L.classList.toggle("emergency", !!c.emergency);
    $("clBadge").hidden = !c.emergency;
    $("clBadge").textContent = c.reason === "voice" ? `🚨 ${who} said “help”` : "🚨 Emergency call";
    $("clName").textContent = who;
    let status = "", note = "Demo call: no voice.";
    if (c.state === "ringing" && c.role === "callee") { status = "is calling you…";
      if (c.reason === "voice") note = `${who} said “help” near the frame. Demo call: no voice.`;
      else if (c.emergency) note = "From the Emergency screen on the frame. Demo call: no voice."; }
    else if (c.state === "ringing") { status = "Calling…"; note = `${who}'s frame is ringing. Demo call: no voice.`; }
    else if (c.state === "connected") status = `Connected · ${clock(c.startedAt)}`;
    else {
      status = {
        "no-answer": `${who} didn't answer`, declined: c.role === "caller" ? `${who} can't answer right now` : "Call declined",
        busy: `${who} is on another call`, missed: `Missed call from ${who}`, dropped: "Call dropped",
        "answered-elsewhere": `${c.answeredBy || "Someone else"} answered`,
      }[c.endReason] || "Call ended";
      note = "";
    }
    $("clStatus").textContent = status;
    $("clNote").textContent = note;
    const incoming = c.state === "ringing" && c.role === "callee";
    $("clAccept").hidden = !incoming;
    $("clDecline").hidden = !incoming;
    $("clEnd").hidden = incoming || c.state === "ended";
    $("clOnway").hidden = !(c.state === "connected" && c.emergency && c.role === "callee");
    L.classList.add("show");
  }

  link.on((c) => {
    clearInterval(timer);
    if (!c) { lastKey = ""; stopSound(); $("callLayer").classList.remove("show"); onCallChange?.(false); render(); return; }
    const key = c.role + c.state;
    if (key !== lastKey) {
      lastKey = key;
      if (c.state !== "ringing") stopSound();
      if (c.state === "ringing") loop(c.role === "callee" ? ringtone : ringback, c.role === "callee" ? 2400 : 3000);
      if (c.state === "ringing" && c.role === "callee") {
        notify(c.reason === "voice" ? `🚨 ${c.peer?.name} said “help” and is calling you` : `📞 ${c.peer?.name} is calling you`, "Open BeNear to answer (demo call).");
      }
      if (c.state === "connected") $("clOnway").disabled = false;
      if (c.state === "ended") {
        const who = c.peer?.name || getElderName();
        recent.unshift({ dir: c.role === "caller" ? "out" : "in", who, at: new Date(), secs: c.startedAt ? Math.round((Date.now() - c.startedAt) / 1000) : 0, result: c.endReason });
        recent.length = Math.min(recent.length, 8);
      }
    }
    paint(c);
    if (c.state === "connected") timer = setInterval(() => paint(c), 1000);
    onCallChange?.(c.state !== "ended");
    render();
  });

  $("clAccept").onclick = () => link.accept();
  $("clDecline").onclick = () => link.decline();
  $("clEnd").onclick = () => link.hangup();
  $("clOnway").onclick = () => { link.onway(); $("clOnway").disabled = true; $("clOnway").textContent = "❤️ They know you're coming"; };
  $("callElderBtn").onclick = () => link.start({ side: "frame", name: getElderName() }, { emergency: false });

  // ── Call tab ──
  function render() {
    const elder = getElderName();
    document.querySelectorAll(".elder-name").forEach((el) => (el.textContent = elder));
    $("callElderBtn").disabled = link.active();
    const list = $("recentCalls");
    list.innerHTML = "";
    if (!recent.length) {
      const p = document.createElement("p"); p.className = "hint empty-line"; p.textContent = "No calls yet.";
      list.append(p); return;
    }
    recent.forEach((r) => {
      const row = document.createElement("div"); row.className = "item-row";
      const icon = document.createElement("span"); icon.className = "item-time"; icon.textContent = r.dir === "in" ? "↙︎ In" : "↗︎ Out";
      const txt = document.createElement("div"); txt.className = "item-txt";
      const b = document.createElement("b"); b.textContent = r.who;
      const sm = document.createElement("small");
      const result = r.secs ? `${Math.floor(r.secs / 60)}:${String(r.secs % 60).padStart(2, "0")}`
        : { missed: "Missed", declined: "Declined", "no-answer": "No answer", busy: "Busy", "answered-elsewhere": "Answered on another phone" }[r.result] || "Not answered";
      sm.textContent = `${formatTime(r.at)} · ${result}`;
      txt.append(b, sm); row.append(icon, txt); list.append(row);
    });
  }
  render();

  return { render, inCall: () => link.active() };
}

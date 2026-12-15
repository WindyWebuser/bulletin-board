// BeNear frame: Emergency screen with a SAFE MOCKUP call.
// Nothing is ever dialled: there is no tel: link and no phone API. The call
// screen rings softly, then shows "Connected" so the flow can be demoed.
// The family's phones are told right away (live message), which is the part
// that would matter in the real product.

import { EMERGENCY_NUMBERS } from "./config.js?v=2";
import { playTones, chime } from "./shared.js?v=9";

export function initEmergency({ store, getElderName, getFamilyNames, onCallChange }) {
  const $ = (id) => document.getElementById(id);
  let call = null; // { target, state: "ringing" | "connected", started, timers, ring }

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
      b.onclick = () => startCall({ kind: "service", label: n.label, number: n.number, icon: n.icon });
      grid.append(b);
    });
    const fam = $("sosFamily");
    fam.innerHTML = "";
    const names = getFamilyNames();
    (names.length ? names : ["My family"]).slice(0, 3).forEach((name) => {
      const b = document.createElement("button");
      b.className = "sos-btn family";
      b.innerHTML = `<span class="sos-icon">📞</span><span class="sos-label"></span><span class="sos-num">Family</span>`;
      b.querySelector(".sos-label").textContent = name === "My family" ? "Call my family" : `Call ${name}`;
      b.onclick = () => startCall({ kind: "family", label: name, number: "Family", icon: "❤️" });
      fam.append(b);
    });
  }

  function startCall(target) {
    if (call) return;
    call = { target, state: "ringing", started: 0, timers: [], acks: [] };
    $("callIcon").textContent = target.icon;
    $("callName").textContent = target.kind === "family" ? target.label : `${target.label} ${target.number}`;
    $("callAck").textContent = "";
    $("callScreen").hidden = false;
    setState("ringing");
    // Soft ringback tone (two quiet notes) every 3 seconds while "ringing".
    const ring = () => playTones([[440, 0, 1.1], [480, 0, 1.1]], 0.05);
    ring();
    call.ring = setInterval(ring, 3000);
    // A demo call "connects" by itself after a few rings.
    call.timers.push(setTimeout(() => connect(), target.kind === "family" ? 8000 : 6000));
    store.send("sos", {
      elder: getElderName(), kind: target.kind, label: target.label, number: target.number, at: new Date().toISOString(),
    }).catch((e) => console.warn("Couldn't tell the family", e));
    onCallChange?.(true);
  }

  function connect(byName) {
    if (!call || call.state !== "ringing") return;
    clearInterval(call.ring);
    call.started = Date.now();
    setState("connected", byName);
    chime();
    call.timers.push(setInterval(tickTimer, 1000));
  }

  function tickTimer() {
    if (!call?.started) return;
    const s = Math.floor((Date.now() - call.started) / 1000);
    $("callStatus").textContent = `Connected · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function setState(state, byName) {
    call.state = state;
    $("callScreen").dataset.state = state;
    if (state === "ringing") {
      $("callStatus").textContent = "Calling…";
      $("callNote").textContent = "Demo call: nothing is being dialled.";
    } else {
      $("callStatus").textContent = "Connected · 0:00";
      $("callNote").textContent = call.target.kind === "service"
        ? `This is a practice call for the demo. In a real emergency, call ${call.target.number} from a phone.`
        : `${byName || call.target.label} is on the line (demo).`;
    }
  }

  function endCall() {
    if (!call) return;
    clearInterval(call.ring);
    call.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    store.send("sos-end", { elder: getElderName(), label: call.target.label }).catch(() => {});
    call = null;
    $("callScreen").hidden = true;
    onCallChange?.(false);
  }
  $("callEnd").onclick = endCall;

  // Family replies from their phones.
  store.onLive((event, data) => {
    if (!call) return;
    if (event === "sos-answer" && call.target.kind === "family" && (data.by === call.target.label || call.target.label === "My family")) {
      connect(data.by);
    }
    if (event === "sos-ack" && data.by) {
      call.acks.push(data.by);
      $("callAck").textContent = `❤️ ${[...new Set(call.acks)].join(" and ")} ${call.acks.length > 1 ? "are" : "is"} on the way`;
      chime();
    }
  });

  return { render, inCall: () => !!call };
}

// BeNear: a pretend phone call between the frame and the family phones (no voice).
//
// Both sides always see the same call: it rings on the other device, connects
// when someone taps Accept, and hanging up on either side ends it on both.
// "Call my family" rings every family phone; the first to accept takes the call
// and the other phones stop ringing.
//
// Messages go over the family's live channel (Supabase Realtime broadcast, or
// BroadcastChannel in demo mode), so no database tables are needed:
//   ring   { to: { side: "frame" | "family", name|null }, emergency, reason }
//   accept / decline / end { reason } / onway
//   ping   { with }   "still here" every few seconds while connected
// Every message carries { id, by: { side, name } }.

const RING_FOR = 30 * 1000;   // the caller gives up after this
const PING_EVERY = 4 * 1000;
const DROP_AFTER = 15 * 1000; // no "still here" for this long → the call dropped
const SHOW_ENDED = 3500;      // how long "Call ended" stays on screen

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/**
 * me():          { side, name } of this device
 * isForMe(msg):  should an incoming "ring" ring here?
 * isBusy():      true when another (pretend) call is already on screen
 *
 * State (current()):
 *   { id, role: "caller" | "callee", peer: { side, name|null }, emergency, reason,
 *     state: "ringing" | "connected" | "ended", startedAt, endReason, answeredBy, onway: [] }
 * endReason: "hangup" (I hung up), "remote-end", "no-answer", "declined", "busy",
 *            "missed", "dropped", "answered-elsewhere"
 */
export function createCallLink({ store, me, isForMe, isBusy = () => false }) {
  let cur = null;
  const subs = new Set();
  const emit = () => subs.forEach((fn) => { try { fn(cur); } catch (e) { console.error(e); } });
  const post = (type, id, extra = {}) =>
    store.send("call", { type, id, by: me(), ...extra }).catch((e) => console.warn("Call message not sent", e));
  const active = () => !!cur && cur.state !== "ended";

  function clearTimers() {
    if (!cur) return;
    cur.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    cur.timers = [];
  }

  function finish(endReason, { tell = true } = {}) {
    if (!active()) return;
    if (tell) post("end", cur.id, { reason: endReason });
    clearTimers();
    cur.state = "ended";
    cur.endReason = endReason;
    const id = cur.id;
    cur.timers.push(setTimeout(() => { if (cur?.id === id) { cur = null; emit(); } }, SHOW_ENDED));
    emit();
  }

  function connect(peer) {
    clearTimers();
    cur.state = "connected";
    if (peer) cur.peer = peer;
    cur.startedAt = Date.now();
    cur.lastPing = Date.now();
    cur.timers.push(setInterval(() => post("ping", cur.id, { with: cur.peer }), PING_EVERY));
    cur.timers.push(setInterval(() => { if (Date.now() - cur.lastPing > DROP_AFTER) finish("dropped"); }, 2000));
    emit();
  }

  /** Ring someone. to = { side: "frame" } or { side: "family", name } (name null = everyone). */
  function start(to, { emergency = false, reason = "" } = {}) {
    if (active() || isBusy()) return false;
    clearTimers();
    cur = { id: newId(), role: "caller", peer: to, emergency, reason, state: "ringing", timers: [], onway: [] };
    post("ring", cur.id, { to, emergency, reason, at: new Date().toISOString() });
    const id = cur.id;
    cur.timers.push(setTimeout(() => cur?.id === id && cur.state === "ringing" && finish("no-answer"), RING_FOR));
    emit();
    return true;
  }

  function accept() {
    if (cur?.role !== "callee" || cur.state !== "ringing") return;
    post("accept", cur.id);
    connect();
  }
  function decline() {
    if (cur?.role !== "callee" || cur.state !== "ringing") return;
    post("decline", cur.id);
    finish("declined", { tell: false });
  }
  /** The red button: decline while it rings here, otherwise end the call for both sides. */
  function hangup() {
    if (!active()) return;
    if (cur.role === "callee" && cur.state === "ringing") return decline();
    finish("hangup");
  }
  function onway() { if (cur?.state === "connected") post("onway", cur.id); }

  store.onLive((event, m) => {
    if (event !== "call" || !m?.type || !m.id) return;

    if (m.type === "ring") {
      if (!isForMe(m)) return;
      if (active() || isBusy()) { post("decline", m.id, { busy: true }); return; }
      clearTimers();
      cur = { id: m.id, role: "callee", peer: m.by, emergency: !!m.emergency, reason: m.reason || "", state: "ringing", timers: [], onway: [] };
      // If the caller's "end" never arrives (lost connection), stop ringing anyway.
      const id = m.id;
      cur.timers.push(setTimeout(() => cur?.id === id && cur.state === "ringing" && finish("missed", { tell: false }), RING_FOR + 5000));
      emit();
      return;
    }

    if (!active() || m.id !== cur.id) return;
    switch (m.type) {
      case "accept":
        if (cur.role === "caller" && cur.state === "ringing") connect(m.by);
        else if (cur.role === "callee" && cur.state === "ringing") { cur.answeredBy = m.by?.name; finish("answered-elsewhere", { tell: false }); }
        break;
      case "decline":
        // A whole-family call keeps ringing the other phones; a call to one person stops.
        if (cur.role === "caller" && cur.state === "ringing" && (cur.peer.side === "frame" || cur.peer.name)) {
          cur.declinedBusy = !!m.busy;
          finish(m.busy ? "busy" : "declined");
        }
        break;
      case "end":
        finish(cur.state === "ringing" && cur.role === "callee" ? "missed" : "remote-end", { tell: false });
        break;
      case "ping":
        // Someone else's phone took the call (two people tapped Accept at once).
        if (cur.role === "callee" && m.with?.name && m.with.name !== me().name) { cur.answeredBy = m.with.name; finish("answered-elsewhere", { tell: false }); }
        else cur.lastPing = Date.now();
        break;
      case "onway":
        if (m.by?.name && !cur.onway.includes(m.by.name)) { cur.onway.push(m.by.name); emit(); }
        break;
    }
  });

  // Closing the app ends the call on the other side too.
  addEventListener("pagehide", () => { if (active()) post(cur.role === "callee" && cur.state === "ringing" ? "decline" : "end", cur.id, { reason: "left" }); });

  return {
    start, accept, decline, hangup, onway,
    current: () => cur,
    active,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

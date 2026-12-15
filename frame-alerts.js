// BeNear frame: gentle alert banners (medicine, meals, events, nearby activities).
// One banner at a time, most important first, sliding in at the top of the
// frame. Nothing covers the whole screen. Each banner plays a soft "ding-dong"
// when it appears, so Grandma doesn't have to watch the screen. If nobody answers
// it, it dings again every 5 minutes, up to 4 dings in all, with a soft glow.

import { getSetting, setSetting, dayKey, ding } from "./shared.js?v=10";

/**
 * alert = {
 *   key,            unique id ("med:<id>:<day>"); the same key is never shown twice once handled
 *   icon, title, text,
 *   tone,           "med" | "meal" | "event" | "activity" (colour of the icon circle)
 *   priority,       lower = more important
 *   until,          optional time (ms) after which it quietly goes away
 *   remember,       false for test alerts (they can be sent again and again)
 *   actions: [{ label, primary, onTap: () => "done" | "snooze" | "keep" | Promise<...> }]
 * }
 */
export function createAlertCenter(el, { canShow = () => true, repeatEvery = 5 * 60 * 1000, maxRings = 4 } = {}) {
  const queue = new Map();
  const snoozed = new Map();
  const rings = new Map(); // key → { n: dings so far, at: last ding time }
  let shownKey = null;

  const load = () => {
    try { const d = JSON.parse(getSetting("frame_alert_done", "{}")); return d.day === dayKey() ? new Set(d.keys) : new Set(); }
    catch { return new Set(); }
  };
  let done = load(), doneDay = dayKey();
  const save = () => setSetting("frame_alert_done", JSON.stringify({ day: doneDay, keys: [...done].slice(-200) }));

  function offer(alert) {
    if (dayKey() !== doneDay) { done = new Set(); doneDay = dayKey(); save(); }
    if (done.has(alert.key) || (snoozed.get(alert.key) || 0) > Date.now()) return;
    if (!queue.has(alert.key)) rings.delete(alert.key); // back after a snooze, or sent again: ding again
    queue.set(alert.key, { priority: 5, remember: true, repeat: true, ...alert });
    render();
  }
  function withdraw(key) { if (queue.delete(key)) render(); }
  function finish(key) {
    const a = queue.get(key);
    queue.delete(key);
    if (a?.remember !== false) { done.add(key); save(); }
    render();
  }
  function snooze(key, ms = 10 * 60 * 1000) {
    const a = queue.get(key);
    queue.delete(key);
    if (a?.remember !== false) snoozed.set(key, Date.now() + ms);
    render();
  }
  const has = (key) => queue.has(key);

  function hide() {
    if (el.hidden) return;
    el.classList.remove("in");
    el.hidden = true;
    shownKey = null;
  }

  function render() {
    const now = Date.now();
    for (const [k, a] of queue) if (a.until && now > a.until) queue.delete(k);
    if (!queue.size || !canShow()) return hide();
    const list = [...queue.values()].sort((a, b) => a.priority - b.priority);
    const top = list[0];
    el.querySelector(".alert-more").textContent = list.length > 1 ? `+${list.length - 1} more` : "";
    if (top.key === shownKey && !el.hidden) return ring(top);
    shownKey = top.key;
    build(top);
    el.hidden = false;
    el.classList.remove("in", "nudge"); void el.offsetWidth; el.classList.add("in");
    ring(top);
  }

  function ring(a) {
    const r = rings.get(a.key), now = Date.now();
    if (!r) { rings.set(a.key, { n: 1, at: now }); ding(); return; }
    if (!a.repeat || r.n >= maxRings || now - r.at < repeatEvery) return;
    r.n++; r.at = now;
    ding();
    el.classList.remove("nudge"); void el.offsetWidth; el.classList.add("nudge");
  }

  function build(a) {
    el.dataset.tone = a.tone || "event";
    el.querySelector(".alert-icon").textContent = a.icon || "🔔";
    el.querySelector(".alert-title").textContent = a.title;
    el.querySelector(".alert-text").textContent = a.text || "";
    const row = el.querySelector(".alert-actions");
    row.innerHTML = "";
    (a.actions?.length ? a.actions : [{ label: "OK", primary: true, onTap: () => "done" }]).forEach((act) => {
      const b = document.createElement("button");
      b.className = "alert-btn" + (act.primary ? " primary" : "");
      b.textContent = act.label;
      b.onclick = async () => {
        row.querySelectorAll("button").forEach((x) => (x.disabled = true));
        let r = "done";
        try { r = (await act.onTap?.()) || "done"; } catch (e) { console.error(e); }
        row.querySelectorAll("button").forEach((x) => (x.disabled = false));
        if (r === "snooze") snooze(a.key);
        else if (r === "done") finish(a.key);
      };
      row.append(b);
    });
  }

  return { offer, withdraw, finish, snooze, has, render };
}

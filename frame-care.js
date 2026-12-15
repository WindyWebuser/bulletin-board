// BeNear frame: the "Today's Meds" tab and the gentle reminders for
// medicines, meals and events (set up by the family in their app).

import { dayKey, atTime, formatHHMM, formatTime } from "./shared.js?v=10";

const MIN = 60 * 1000;
const MED_WINDOW = 60 * MIN;    // a medicine reminder stays up to an hour (or until ticked)
const MEAL_WINDOW = 30 * MIN;
const EVENT_AHEAD = 60 * MIN;   // events are announced an hour before

export function initCare({ store, alerts, getElderName, openTab, nearby, setBadge }) {
  const $ = (id) => document.getElementById(id);
  let items = [], checks = new Map(), setupNeeded = false, loaded = false, day = dayKey();

  const meds = () => items.filter((x) => x.kind === "med");
  const meals = () => items.filter((x) => x.kind === "meal");
  const todaysEvents = () => items.filter((x) => x.kind === "event" && x.on_date === dayKey());
  const comingEvents = () => items
    .filter((x) => x.kind === "event" && x.on_date > dayKey())
    .sort((a, b) => atTime(a.at_time, a.on_date) - atTime(b.at_time, b.on_date))
    .slice(0, 3);

  // ── data ──
  let loadTimer;
  const reload = () => { clearTimeout(loadTimer); loadTimer = setTimeout(load, 250); };
  async function load() {
    day = dayKey();
    try {
      const [s, c] = await Promise.all([store.listSchedule(), store.listChecks(day)]);
      items = s;
      checks = new Map(c.map((x) => [x.item_id, x]));
      setupNeeded = false;
    } catch (e) {
      if (e.message === "SETUP_NEEDED") setupNeeded = true;
      else console.error("Couldn't load the care schedule", e);
    }
    loaded = true;
    render();
    evaluate();
  }
  store.onScheduleChange(reload);

  async function setTaken(m, on) {
    const before = checks.get(m.id);
    if (on) checks.set(m.id, { item_id: m.id, day, taken_at: new Date().toISOString(), taken_by: getElderName() });
    else checks.delete(m.id);
    render();
    if (on) alerts.withdraw(`med:${m.id}:${day}`);
    try { await store.setChecked(m.id, day, on, getElderName()); }
    catch (e) {
      console.error(e);
      if (before) checks.set(m.id, before); else checks.delete(m.id);
      render();
      throw e;
    }
  }

  // ── Today's Meds tab ──
  function state(m, now = Date.now()) {
    if (checks.has(m.id)) return "taken";
    const t = atTime(m.at_time).getTime();
    if (now < t) return "later";
    return now < t + MED_WINDOW ? "due" : "missed";
  }

  function render() {
    $("medsDate").textContent = new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
    const list = $("medsList");
    list.innerHTML = "";
    const all = meds();
    const taken = all.filter((m) => checks.has(m.id)).length;

    if (setupNeeded || !all.length) {
      const box = document.createElement("div");
      box.className = "meds-empty";
      box.innerHTML = setupNeeded
        ? "<b>Medicines aren't switched on yet.</b><span>Your family needs to finish a one-time setup.</span>"
        : "<b>No medicines for today.</b><span>Your family can add them from their phone.</span>";
      list.append(box);
    } else {
      all.forEach((m) => list.append(medRow(m)));
    }

    $("medsProgress").innerHTML = "";
    if (all.length) {
      const t = document.createElement("div");
      t.className = "progress-text";
      t.textContent = taken === all.length ? "All done for today ✓" : `${taken} of ${all.length} taken`;
      const dots = document.createElement("div");
      dots.className = "progress-dots";
      all.forEach((m) => { const d = document.createElement("span"); d.className = checks.has(m.id) ? "on" : ""; dots.append(d); });
      $("medsProgress").append(t, dots);
    }

    // Also today: meals and today's events. Coming up: the next few events.
    const also = $("alsoList");
    also.innerHTML = "";
    const today = [...meals(), ...todaysEvents()].sort((a, b) => a.at_time.localeCompare(b.at_time));
    if (!today.length) also.append(plainRow("🍽️", "", "Nothing else planned today", ""));
    today.forEach((x) => {
      const row = plainRow(x.kind === "meal" ? mealIcon(x.title) : "📅", formatHHMM(x.at_time), x.title, x.detail);
      if (atTime(x.at_time).getTime() + 30 * MIN < Date.now()) row.classList.add("past");
      also.append(row);
    });
    const coming = comingEvents();
    $("comingWrap").hidden = !coming.length;
    $("comingList").innerHTML = "";
    coming.forEach((x) => $("comingList").append(plainRow("📅", dateLabel(x.on_date) + " · " + formatHHMM(x.at_time), x.title, x.detail)));

    updateBadge();
  }

  function medRow(m) {
    const st = state(m);
    const row = document.createElement("div");
    row.className = "med-row " + st;
    const time = document.createElement("div"); time.className = "med-time"; time.textContent = formatHHMM(m.at_time);
    const info = document.createElement("div"); info.className = "med-info";
    const name = document.createElement("b"); name.textContent = m.title;
    const dose = document.createElement("span"); dose.textContent = m.detail || "";
    info.append(name, dose);
    const btn = document.createElement("button"); btn.className = "med-check";
    const circle = document.createElement("span"); circle.className = "circle"; circle.textContent = "✓";
    const label = document.createElement("span"); label.className = "lbl";
    const c = checks.get(m.id);
    label.textContent = st === "taken" ? `Taken ${formatTime(c.taken_at)}`
      : st === "due" ? "Time now · tap when taken"
      : st === "missed" ? "Missed? Tap if taken" : "Tap when taken";
    btn.append(circle, label);
    // Ticking is one tap. Un-ticking needs a second tap, so a stray touch
    // can't undo it.
    btn.onclick = async () => {
      if (st === "taken" && !btn.dataset.armed) {
        btn.dataset.armed = "1"; label.textContent = "Tap again to undo";
        setTimeout(() => { if (btn.isConnected) render(); }, 4000);
        return;
      }
      btn.disabled = true;
      try { await setTaken(m, st !== "taken"); }
      catch { label.textContent = "Couldn't save. Try again."; btn.disabled = false; }
    };
    row.append(time, info, btn);
    return row;
  }

  function plainRow(icon, when, title, detail) {
    const row = document.createElement("div"); row.className = "also-row";
    const i = document.createElement("span"); i.className = "also-icon"; i.textContent = icon;
    const txt = document.createElement("div");
    const t = document.createElement("b"); t.textContent = title;
    const w = document.createElement("span"); w.textContent = [when, detail].filter(Boolean).join(" · ");
    txt.append(t, w);
    row.append(i, txt);
    return row;
  }

  function updateBadge() {
    const now = Date.now();
    setBadge?.(meds().filter((m) => state(m, now) === "due").length);
  }

  // ── reminders ──
  function evaluate() {
    if (!loaded) return;
    if (dayKey() !== day) { load(); return; }
    const now = Date.now();
    for (const m of meds()) {
      const t = atTime(m.at_time).getTime(), key = `med:${m.id}:${day}`;
      if (!checks.has(m.id) && now >= t && now < t + MED_WINDOW) alerts.offer(medAlert(m, key, t + MED_WINDOW));
      else alerts.withdraw(key);
    }
    for (const m of meals()) {
      const t = atTime(m.at_time).getTime(), key = `meal:${m.id}:${day}`;
      if (now >= t && now < t + MEAL_WINDOW) alerts.offer(mealAlert(m, key, t + MEAL_WINDOW));
      else alerts.withdraw(key);
    }
    for (const ev of todaysEvents()) {
      const t = atTime(ev.at_time, ev.on_date).getTime(), key = `event:${ev.id}`;
      if (now >= t - EVENT_AHEAD && now < t + 10 * MIN) alerts.offer(eventAlert(ev, key, t + 10 * MIN));
      else alerts.withdraw(key);
    }
    for (const a of nearby.dueActivities(now)) alerts.offer(nearby.activityAlert(a));
    // keep "Time now / Missed" labels fresh on the open Meds tab
    if (!$("medsTab").hidden) render(); else updateBadge();
  }

  function medAlert(m, key, until) {
    return {
      key, until, tone: "med", priority: 1, icon: "💊",
      title: `Time for ${m.title}`,
      text: [m.detail, formatHHMM(m.at_time)].filter(Boolean).join(" · "),
      actions: [
        { label: "✓ I took it", primary: true, onTap: async () => { if (m.id) await setTaken(m, true); return "done"; } },
        { label: "Remind me later", onTap: () => "snooze" },
      ],
    };
  }
  function mealAlert(m, key, until) {
    return {
      key, until, tone: "meal", priority: 3, icon: mealIcon(m.title),
      title: `Time for ${m.title.toLowerCase()}`,
      text: m.detail || "Enjoy your meal 🙂",
      actions: [{ label: "OK 👍", primary: true, onTap: () => "done" }],
    };
  }
  function eventAlert(ev, key, until) {
    const t = atTime(ev.at_time, ev.on_date).getTime();
    const mins = Math.round((t - Date.now()) / MIN);
    const when = mins > 1 ? `Today at ${formatHHMM(ev.at_time)} · in ${mins} min` : `Today at ${formatHHMM(ev.at_time)} · starting now`;
    return {
      key, until, tone: "event", priority: 2, icon: "📅",
      title: ev.title,
      text: [when, ev.detail].filter(Boolean).join(" · "),
      actions: [{ label: "OK, thank you", primary: true, onTap: () => "done" }],
    };
  }

  // ── "Test Alert" from the family app (for demos) ──
  const hhmmIn = (mins) => { const d = new Date(Date.now() + mins * MIN); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  store.onLive((event, data) => {
    if (event !== "test-alert") return;
    const test = { key: `test:${data.kind}:${Date.now()}`, remember: false, until: Date.now() + 15 * MIN };
    let a = null;
    if (data.kind === "med") {
      const m = meds().find((x) => !checks.has(x.id)) || meds()[0] || { title: "Vitamin D", detail: "1 tablet", at_time: hhmmIn(0) };
      a = medAlert(m);
    } else if (data.kind === "meal") {
      const now = hhmmIn(0);
      const m = meals().find((x) => x.at_time >= now) || meals()[0] || { title: "Lunch", detail: "Rice soup is in the fridge", at_time: now };
      a = mealAlert(m);
    } else if (data.kind === "event") {
      const ev = items.filter((x) => x.kind === "event" && atTime(x.at_time, x.on_date) > Date.now())
        .sort((x, y) => atTime(x.at_time, x.on_date) - atTime(y.at_time, y.on_date))[0];
      a = ev ? eventAlert({ ...ev, on_date: dayKey() < ev.on_date ? ev.on_date : dayKey() })
        : eventAlert({ title: "Video call with the family", detail: "Sunday catch-up", at_time: hhmmIn(45), on_date: dayKey() });
      if (ev && ev.on_date > dayKey()) a.text = `${dateLabel(ev.on_date)} at ${formatHHMM(ev.at_time)}${ev.detail ? " · " + ev.detail : ""}`;
    } else if (data.kind === "activity") {
      const act = nearby.nextActivity();
      if (act) a = nearby.activityAlert(act);
    }
    if (a) alerts.offer({ ...a, ...test });
  });

  load();
  setInterval(evaluate, 15 * 1000);
  return { render, evaluate, reload };
}

export function mealIcon(title = "") {
  const t = title.toLowerCase();
  if (t.includes("breakfast")) return "🍳";
  if (t.includes("lunch")) return "🍚";
  if (t.includes("dinner") || t.includes("supper")) return "🍲";
  if (t.includes("snack") || t.includes("tea")) return "🍵";
  return "🍽️";
}

function dateLabel(ymd) {
  const d = new Date(ymd + "T00:00:00");
  const t = new Date(); t.setDate(t.getDate() + 1);
  if (dayKey(d) === dayKey(t)) return "Tomorrow";
  return d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
}

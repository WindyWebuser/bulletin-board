// BeNear family app: "Meds & Reminders" tab.
// Add / edit / delete the elder's medicines, meals and events, see today's
// medicine ticks from the frame, and send test alerts to the frame for demos.

import { dayKey, atTime, formatHHMM, formatTime } from "./shared.js?v=10";

const KIND = {
  med: { word: "medicine", name: "Medicine name", namePh: "e.g. Metformin", detail: "Dosage", detailPh: "e.g. 500 mg · 1 tablet after breakfast",
    hint: (e) => `Repeats every day. ${e}'s frame reminds them at this time, and they tick it off on Today's Meds.` },
  meal: { word: "meal", name: "Meal", namePh: "e.g. Lunch", detail: "Note (optional)", detailPh: "e.g. Rice soup is in the fridge",
    hint: (e) => `Repeats every day. ${e}'s frame shows a gentle "Time for lunch" note.` },
  event: { word: "event", name: "Event", namePh: "e.g. Doctor's appointment", detail: "Place or note (optional)", detailPh: "e.g. City Hospital, building 3",
    hint: (e) => `${e}'s frame shows a reminder one hour before.` },
};

export function initFamilyCare({ store, getMyName, getElderName, toast, notify }) {
  const $ = (id) => document.getElementById(id);
  let items = [], checks = new Map(), setupNeeded = false, editing = null, kind = "med";

  // ── data ──
  let loadTimer;
  const reload = () => { clearTimeout(loadTimer); loadTimer = setTimeout(load, 250); };
  async function load() {
    try {
      const [s, c] = await Promise.all([store.listSchedule(), store.listChecks(dayKey())]);
      items = s; checks = new Map(c.map((x) => [x.item_id, x])); setupNeeded = false;
    } catch (e) {
      if (e.message === "SETUP_NEEDED") setupNeeded = true; else console.error(e);
    }
    render();
  }
  store.onScheduleChange((info) => {
    // "Grandma took Metformin ✓" when the frame ticks a medicine
    if (info?.table === "med_checks" && info.type === "INSERT" && info.row?.taken_by && info.row.taken_by !== getMyName()) {
      const m = items.find((x) => x.id === info.row.item_id);
      if (m) notify(`💊 ${info.row.taken_by} took ${m.title}`, `Ticked on the frame at ${formatTime(info.row.taken_at || Date.now())}`);
    }
    reload();
  });

  // ── render ──
  function render() {
    const elder = getElderName();
    $("testWho").textContent = elder;
    $("careSetup").hidden = !setupNeeded;
    $("careLists").hidden = setupNeeded;
    if (setupNeeded) return;

    const meds = items.filter((x) => x.kind === "med");
    const meals = items.filter((x) => x.kind === "meal");
    const events = items.filter((x) => x.kind === "event" && x.on_date >= dayKey())
      .sort((a, b) => atTime(a.at_time, a.on_date) - atTime(b.at_time, b.on_date));

    const taken = meds.filter((m) => checks.has(m.id)).length;
    $("medsSummary").textContent = meds.length ? `Today: ${taken} of ${meds.length} taken` : `No medicines yet. Add the first one and it appears on ${elder}'s frame.`;
    fill($("medItems"), meds, (m) => medStatus(m));
    fill($("mealItems"), meals);
    fill($("eventItems"), events, null, true);

    // quick-add for the usual meals
    const quick = $("mealQuick");
    quick.innerHTML = "";
    [["Breakfast", "08:00"], ["Lunch", "12:00"], ["Dinner", "18:00"]]
      .filter(([t]) => !meals.some((m) => m.title.toLowerCase() === t.toLowerCase()))
      .forEach(([t, time]) => {
        const b = document.createElement("button");
        b.className = "chip"; b.textContent = `+ ${t} ${formatHHMM(time)}`;
        b.onclick = () => save({ kind: "meal", title: t, detail: "", at_time: time }, b);
        quick.append(b);
      });
  }

  function fill(box, list, status, withDate) {
    box.innerHTML = "";
    if (!list.length) { const p = document.createElement("p"); p.className = "hint empty-line"; p.textContent = "Nothing yet."; box.append(p); return; }
    list.forEach((x) => {
      const row = document.createElement("button");
      row.className = "item-row";
      const t = document.createElement("span"); t.className = "item-time";
      t.textContent = (withDate ? dateLabel(x.on_date) + " · " : "") + formatHHMM(x.at_time);
      const txt = document.createElement("span"); txt.className = "item-txt";
      const b = document.createElement("b"); b.textContent = x.title;
      const d = document.createElement("small"); d.textContent = x.detail || "";
      txt.append(b, d);
      row.append(t, txt);
      if (status) { const st = status(x); const s = document.createElement("span"); s.className = "item-status " + st.cls; s.textContent = st.text; row.append(s); }
      row.onclick = () => openEditor(x);
      box.append(row);
    });
  }

  function medStatus(m) {
    const c = checks.get(m.id);
    if (c) return { cls: "ok", text: `✓ Taken ${formatTime(c.taken_at)}` };
    const t = atTime(m.at_time).getTime(), now = Date.now();
    if (now < t) return { cls: "later", text: "Later today" };
    if (now < t + 60 * 60 * 1000) return { cls: "due", text: "Due now" };
    return { cls: "missed", text: "Not ticked" };
  }

  // ── editor sheet ──
  function setKind(k) {
    kind = k;
    const K = KIND[k];
    $("kindSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.kind === k));
    $("itemNameLabel").textContent = K.name; $("itemName").placeholder = K.namePh;
    $("itemDetailLabel").textContent = K.detail; $("itemDetail").placeholder = K.detailPh;
    $("itemDateField").hidden = k !== "event";
    $("itemHint").textContent = K.hint(getElderName());
    $("itemSheetTitle").textContent = (editing ? "Edit " : "Add ") + K.word;
  }
  function openEditor(item = null, k = "med") {
    editing = item;
    $("itemName").value = item?.title || "";
    $("itemDetail").value = item?.detail || "";
    $("itemTime").value = item?.at_time || (k === "meal" ? "12:00" : k === "event" ? "15:00" : "08:00");
    $("itemDate").value = item?.on_date || dayKey();
    $("itemDate").min = dayKey();
    $("itemDelete").hidden = !item;
    $("kindSeg").hidden = !!item; // an item keeps its kind once saved
    setKind(item?.kind || k);
    $("itemSheet").classList.add("show");
  }
  const closeEditor = () => $("itemSheet").classList.remove("show");
  $("kindSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => setKind(b.dataset.kind)));
  document.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => openEditor(null, b.dataset.add)));
  $("itemCancel").onclick = closeEditor;

  async function save(item, btn) {
    btn.disabled = true;
    try {
      await store.saveScheduleItem({ ...item, created_by: getMyName() });
      toast(`Saved. It's on ${getElderName()}'s frame now`);
      await load();
      return true;
    } catch (e) {
      console.error(e);
      toast(e.message === "SETUP_NEEDED" ? "Run supabase/add-benear.sql in Supabase first" : "Couldn't save, please try again");
      return false;
    } finally { btn.disabled = false; }
  }
  $("itemSave").onclick = async () => {
    const title = $("itemName").value.trim(), at_time = $("itemTime").value;
    if (!title) return $("itemName").focus();
    if (!at_time) return $("itemTime").focus();
    if (kind === "event" && !$("itemDate").value) return $("itemDate").focus();
    const ok = await save({ id: editing?.id, kind, title, detail: $("itemDetail").value.trim(), at_time, on_date: kind === "event" ? $("itemDate").value : null }, $("itemSave"));
    if (ok) closeEditor();
  };
  $("itemDelete").onclick = async () => {
    if (!editing || !confirm(`Delete "${editing.title}"?\n\nIt will disappear from ${getElderName()}'s frame.`)) return;
    try { await store.deleteScheduleItem(editing.id); closeEditor(); toast("Deleted"); await load(); }
    catch (e) { console.error(e); toast("Couldn't delete, please try again"); }
  };

  // ── test alerts (demo) ──
  document.querySelectorAll("[data-test]").forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try { await store.send("test-alert", { kind: b.dataset.test, from: getMyName() }); toast(`Test alert sent to ${getElderName()}'s frame`); }
      catch (e) { console.error(e); toast("Couldn't reach the frame. Check the internet."); }
      setTimeout(() => (b.disabled = false), 1200);
    };
  });

  load();
  setInterval(render, 60 * 1000); // keep "Due now" fresh
  return { render, reload };
}

function dateLabel(ymd) {
  if (ymd === dayKey()) return "Today";
  const t = new Date(); t.setDate(t.getDate() + 1);
  if (ymd === dayKey(t)) return "Tomorrow";
  return new Date(ymd + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
}

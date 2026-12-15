// BeNear: shared code for the frame (iPad) and family (phone) views.
// - Data store: Supabase when configured, otherwise a local demo store.
//   Photos (posts), the care schedule (medicines, meals, events), today's
//   medicine check-offs, and live messages (test alerts, emergency, taxi).
// - Daily photo prompt timing (same random time on every device).
// - Dual camera capture (back camera, then selfie).

import {
  SUPABASE_URL, SUPABASE_ANON_KEY,
  PROMPT_START_HOUR, PROMPT_END_HOUR, PROMPT_WINDOW_MIN,
} from "./config.js?v=2";

export const IS_DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
const BUCKET = "photos";

// ───────────────────────── settings (per device) ─────────────────────────

export function getSetting(key, fallback = "") {
  try { return localStorage.getItem("bb_" + key) ?? fallback; } catch { return fallback; }
}
export function setSetting(key, value) {
  try { localStorage.setItem("bb_" + key, value); } catch {}
}

// "Reset this device": forget everything one app saved on this device (the
// keys starting with bb_<prefix>), then go back to the start page to choose
// Frame or Family again. Only that app's keys go, so a computer running both
// apps keeps the other one's setup. Photos in the cloud are not touched.
export function resetDevice(prefix) {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith("bb_" + prefix)).forEach((k) => localStorage.removeItem(k));
  } catch {}
  location.replace("index.html");
}

export function uid() {
  return (crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2));
}

// ───────────────────────── store ─────────────────────────

/**
 * Post shape:
 * { id, family_code, kind: "photo" | "prompt", role: "elder" | "family",
 *   author, caption, main_url, selfie_url, late, created_at }
 */
export async function createStore(familyCode) {
  const code = familyCode.trim().toLowerCase();
  return IS_DEMO ? createLocalStore(code) : createSupabaseStore(code);
}

// Local demo store: localStorage + BroadcastChannel so two tabs on the same
// computer (e.g. frame.html and family.html side by side) update live.
function createLocalStore(code) {
  const KEY = "bb_demo_posts_" + code;
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("bb_" + code) : null;
  const listeners = new Set();

  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const write = (posts) => {
    // Keep only the newest 15 so we stay under the ~5MB localStorage limit.
    let trimmed = posts.slice(0, 15);
    while (trimmed.length) {
      try { localStorage.setItem(KEY, JSON.stringify(trimmed)); return; }
      catch { trimmed = trimmed.slice(0, -1); }
    }
  };
  const delListeners = new Set();
  const notify = (post) => listeners.forEach((fn) => fn(post));
  const notifyDeleted = (id) => delListeners.forEach((fn) => fn(id));

  // Care schedule + medicine check-offs + live messages (demo versions)
  const SCHED = "bb_demo_sched_" + code, CHECKS = "bb_demo_checks_" + code;
  const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; } };
  const writeJSON = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const schedListeners = new Set(), liveListeners = new Set();
  const notifySched = (info) => schedListeners.forEach((fn) => fn(info));
  const notifyLive = (event, data) => liveListeners.forEach((fn) => fn(event, data));

  channel?.addEventListener("message", (e) => {
    const d = e.data || {};
    if (d.deletedId) notifyDeleted(d.deletedId);
    else if (d.sched) notifySched(d.sched);
    else if (d.live) notifyLive(d.live.event, d.live.data);
    else notify(d);
  });
  window.addEventListener("storage", (e) => { if (e.key === KEY) notify(null); });
  const schedChanged = (info) => { channel?.postMessage({ sched: info }); notifySched(info); };

  return {
    mode: "demo",
    code,
    async list() { return read(); },
    async addPost({ kind = "photo", role, author, caption = "", mainBlob, selfieBlob, late = false }) {
      const post = {
        id: uid(), family_code: code, kind, role, author, caption, late,
        main_url: mainBlob ? await blobToDataURL(mainBlob, 720) : null,
        selfie_url: selfieBlob ? await blobToDataURL(selfieBlob, 360) : null,
        created_at: new Date().toISOString(),
      };
      write([post, ...read()]);
      channel?.postMessage(post);
      notify(post);
      return post;
    },
    async deletePost(post) {
      write(read().filter((p) => p.id !== post.id));
      channel?.postMessage({ deletedId: post.id });
      notifyDeleted(post.id);
      return { filesRemoved: true };
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onDelete(fn) { delListeners.add(fn); return () => delListeners.delete(fn); },

    async listSchedule() { return readJSON(SCHED).sort(byTime); },
    async saveScheduleItem(item) {
      const all = readJSON(SCHED);
      const row = { ...cleanItem(item), id: item.id || uid(), family_code: code, updated_at: new Date().toISOString() };
      const i = all.findIndex((x) => x.id === row.id);
      if (i >= 0) all[i] = { ...all[i], ...row }; else all.push({ ...row, created_at: row.updated_at });
      writeJSON(SCHED, all);
      schedChanged({ table: "schedule_items", type: i >= 0 ? "UPDATE" : "INSERT", row });
      return row;
    },
    async deleteScheduleItem(id) {
      writeJSON(SCHED, readJSON(SCHED).filter((x) => x.id !== id));
      writeJSON(CHECKS, readJSON(CHECKS).filter((x) => x.item_id !== id));
      schedChanged({ table: "schedule_items", type: "DELETE", row: { id } });
    },
    async listChecks(day) { return readJSON(CHECKS).filter((x) => x.day === day); },
    async setChecked(itemId, day, on, by = "") {
      const rest = readJSON(CHECKS).filter((x) => !(x.item_id === itemId && x.day === day));
      const row = { item_id: itemId, day, taken_by: by, taken_at: new Date().toISOString() };
      writeJSON(CHECKS, on ? [...rest, row] : rest);
      schedChanged({ table: "med_checks", type: on ? "INSERT" : "DELETE", row });
    },
    onScheduleChange(fn) { schedListeners.add(fn); return () => schedListeners.delete(fn); },

    async send(event, data = {}) { channel?.postMessage({ live: { event, data } }); },
    onLive(fn) { liveListeners.add(fn); return () => liveListeners.delete(fn); },
  };
}

// ── care schedule helpers (both stores) ──
// Item: { id, kind: "med" | "meal" | "event", title, detail, at_time: "HH:MM",
//         on_date: "YYYY-MM-DD" (events only), created_by }
const byTime = (a, b) => (a.on_date || "").localeCompare(b.on_date || "") || a.at_time.localeCompare(b.at_time);
function cleanItem(item) {
  return {
    kind: item.kind, title: String(item.title || "").trim(), detail: String(item.detail || "").trim(),
    at_time: item.at_time, on_date: item.kind === "event" ? item.on_date || null : null, created_by: item.created_by || null,
  };
}
// The care tables come from supabase/add-benear.sql. Until it has been run,
// Supabase answers "table not found"; turn that into one clear error.
function setupError(error) {
  const msg = `${error?.code || ""} ${error?.message || ""}`;
  if (/PGRST205|42P01|schema cache|does not exist/i.test(msg)) return Object.assign(new Error("SETUP_NEEDED"), { cause: error });
  return error;
}

async function createSupabaseStore(code) {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm");
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const listeners = new Set();

  const toPost = (row) => ({
    ...row,
    main_url: row.main_path ? sb.storage.from(BUCKET).getPublicUrl(row.main_path).data.publicUrl : null,
    selfie_url: row.selfie_path ? sb.storage.from(BUCKET).getPublicUrl(row.selfie_path).data.publicUrl : null,
  });

  const delListeners = new Set();
  const notifyDeleted = (id) => delListeners.forEach((fn) => fn(id));
  sb.channel("posts-" + code)
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "posts", filter: `family_code=eq.${code}` },
      (payload) => { const p = toPost(payload.new); listeners.forEach((fn) => fn(p)); })
    // Deletes can't be filtered by family and only carry the post id; each
    // device just drops that id if it has it.
    .on("postgres_changes",
      { event: "DELETE", schema: "public", table: "posts" },
      (payload) => { if (payload.old?.id) notifyDeleted(payload.old.id); })
    .subscribe();

  // Care schedule + medicine check-offs (tables from supabase/add-benear.sql).
  // A separate channel, so if those tables don't exist yet, photo updates
  // above still work.
  const schedListeners = new Set();
  const notifySched = (info) => schedListeners.forEach((fn) => fn(info));
  const onRow = (table, type) => (payload) => notifySched({ table, type, row: type === "DELETE" ? payload.old : payload.new });
  const mine = `family_code=eq.${code}`;
  sb.channel("care-" + code)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "schedule_items", filter: mine }, onRow("schedule_items", "INSERT"))
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "schedule_items", filter: mine }, onRow("schedule_items", "UPDATE"))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "schedule_items" }, onRow("schedule_items", "DELETE"))
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "med_checks", filter: mine }, onRow("med_checks", "INSERT"))
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "med_checks", filter: mine }, onRow("med_checks", "UPDATE"))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "med_checks" }, onRow("med_checks", "DELETE"))
    .subscribe();

  // Live messages between devices (test alerts, emergency, taxi): Realtime
  // broadcast, which needs no database table.
  const liveListeners = new Set();
  const live = sb.channel("live-" + code, { config: { broadcast: { self: false, ack: true } } })
    .on("broadcast", { event: "live" }, ({ payload }) => liveListeners.forEach((fn) => fn(payload?.event, payload?.data || {})))
    .subscribe();

  async function upload(blob, name) {
    if (!blob) return null;
    const path = `${code}/${new Date().toISOString().slice(0, 10)}/${uid()}-${name}.jpg`;
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
    if (error) throw error;
    return path;
  }

  return {
    mode: "supabase",
    code,
    async list() {
      const { data, error } = await sb.from("posts").select("*")
        .eq("family_code", code).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data.map(toPost);
    },
    async addPost({ kind = "photo", role, author, caption = "", mainBlob, selfieBlob, late = false }) {
      const [main_path, selfie_path] = await Promise.all([upload(mainBlob, "main"), upload(selfieBlob, "selfie")]);
      const { data, error } = await sb.from("posts")
        .insert({ family_code: code, kind, role, author, caption, late, main_path, selfie_path })
        .select().single();
      if (error) throw error;
      return toPost(data);
    },
    /**
     * Delete a post: first the database row, then its photo files in Storage
     * (that's what frees space on the free plan). Throws DELETE_NOT_ALLOWED if
     * the database refuses (supabase/add-delete.sql hasn't been run yet).
     * Returns { filesRemoved } so the app can say if the files stayed behind.
     */
    async deletePost(post) {
      const { data, error } = await sb.from("posts").delete().eq("id", post.id).select("id, main_path, selfie_path");
      if (error) throw error;
      if (!data?.length) throw new Error("DELETE_NOT_ALLOWED");
      notifyDeleted(post.id);
      const paths = [data[0].main_path, data[0].selfie_path].filter(Boolean);
      if (!paths.length) return { filesRemoved: true };
      const { data: removed, error: fileError } = await sb.storage.from(BUCKET).remove(paths);
      const filesRemoved = !fileError && (removed?.length ?? 0) >= paths.length;
      if (!filesRemoved) console.warn("Post deleted but photo files were not removed:", fileError || removed);
      return { filesRemoved };
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onDelete(fn) { delListeners.add(fn); return () => delListeners.delete(fn); },

    async listSchedule() {
      const { data, error } = await sb.from("schedule_items").select("*").eq("family_code", code);
      if (error) throw setupError(error);
      return data.sort(byTime);
    },
    async saveScheduleItem(item) {
      const row = { ...cleanItem(item), family_code: code, updated_at: new Date().toISOString() };
      const q = item.id ? sb.from("schedule_items").update(row).eq("id", item.id) : sb.from("schedule_items").insert(row);
      const { data, error } = await q.select().single();
      if (error) throw setupError(error);
      notifySched({ table: "schedule_items", type: item.id ? "UPDATE" : "INSERT", row: data });
      return data;
    },
    async deleteScheduleItem(id) {
      const { data, error } = await sb.from("schedule_items").delete().eq("id", id).select("id");
      if (error) throw setupError(error);
      if (!data?.length) throw new Error("DELETE_NOT_ALLOWED");
      notifySched({ table: "schedule_items", type: "DELETE", row: { id } });
    },
    async listChecks(day) {
      const { data, error } = await sb.from("med_checks").select("item_id, day, taken_by, taken_at").eq("family_code", code).eq("day", day);
      if (error) throw setupError(error);
      return data;
    },
    async setChecked(itemId, day, on, by = "") {
      const row = { family_code: code, item_id: itemId, day, taken_by: by, taken_at: new Date().toISOString() };
      const { error } = on
        ? await sb.from("med_checks").upsert(row, { onConflict: "item_id,day" })
        : await sb.from("med_checks").delete().eq("item_id", itemId).eq("day", day);
      if (error) throw setupError(error);
      notifySched({ table: "med_checks", type: on ? "INSERT" : "DELETE", row });
    },
    onScheduleChange(fn) { schedListeners.add(fn); return () => schedListeners.delete(fn); },

    async send(event, data = {}) {
      const r = await live.send({ type: "broadcast", event: "live", payload: { event, data } });
      if (r !== "ok") throw new Error("SEND_FAILED: " + r);
    },
    onLive(fn) { liveListeners.add(fn); return () => liveListeners.delete(fn); },
  };
}

// ───────────────────────── daily prompt ─────────────────────────

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isToday(iso) { return dayKey(new Date(iso)) === dayKey(); }

/** Today's scheduled prompt time for this family (same on every device). */
export function scheduledPromptTime(code, d = new Date()) {
  const span = (PROMPT_END_HOUR - PROMPT_START_HOUR) * 60;
  const minutes = PROMPT_START_HOUR * 60 + (hash(code + dayKey(d)) % span);
  const t = new Date(d);
  t.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return t;
}

/**
 * Most recent prompt that has already fired today: either the scheduled one
 * or a manual "BeNear now" prompt someone sent from the family app.
 * Returns { at: Date, active: boolean, endsAt: Date } or null.
 */
export function currentPrompt(code, posts, now = new Date()) {
  const times = [];
  const scheduled = scheduledPromptTime(code, now);
  if (scheduled <= now) times.push(scheduled);
  for (const p of posts) {
    if (p.kind === "prompt" && isToday(p.created_at)) times.push(new Date(p.created_at));
  }
  if (!times.length) return null;
  const at = new Date(Math.max(...times));
  const endsAt = new Date(at.getTime() + PROMPT_WINDOW_MIN * 60000);
  return { at, endsAt, active: now < endsAt };
}

/** A photo is "late" if no prompt window was open when it was taken. */
export function isLateNow(code, posts) {
  const p = currentPrompt(code, posts);
  return !(p && p.active);
}

// ───────────────────────── camera ─────────────────────────

// ── How the phone is physically held ──
// With rotation lock on (very common on iPhone), the camera stream stays
// portrait even when the phone is turned sideways, so a "landscape" photo
// comes out lying on its side. The tilt sensor tells us how the phone is
// really held, so we can turn the photo upright before it's uploaded.
let physAngle = null; // 0 upright · 90 turned left (counter-clockwise) · 180 upside down · 270 turned right
let tiltListening = false;

function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  // World "up" projected onto the screen (x = right edge, y = top edge).
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  if (Math.hypot(x, y) < 0.5) return; // phone held nearly flat (e.g. shooting a plate): keep last known
  const a = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  physAngle = (Math.round(a / 90) % 4) * 90;
}

/** Start reading the tilt sensor. On iPhone this shows a one-time permission
 *  prompt, so call it straight from a tap (no `await` before it). */
export async function startTiltTracking() {
  if (tiltListening) return true;
  try {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      if ((await DeviceOrientationEvent.requestPermission()) !== "granted") return false;
    }
    addEventListener("deviceorientation", onTilt);
    tiltListening = true;
    return true;
  } catch { return false; }
}

/** Clockwise degrees to turn a captured frame so it's upright. Only acts when
 *  the phone is sideways but the frame came out portrait-shaped. */
function correctionFor(frameW, frameH) {
  if (physAngle !== 90 && physAngle !== 270) return 0;
  if (frameW >= frameH) return 0;            // already landscape → the browser rotated it for us
  return physAngle === 90 ? 270 : 90;        // turned left → rotate image left; turned right → rotate right
}

/** Rotate a JPEG blob clockwise by 0/90/180/270 degrees. */
export function rotateBlob(blob, deg) {
  deg = ((deg % 360) + 360) % 360;
  if (!blob || !deg) return Promise.resolve(blob);
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight, swap = deg === 90 || deg === 270;
      const c = document.createElement("canvas");
      c.width = swap ? h : w; c.height = swap ? w : h;
      const ctx = c.getContext("2d");
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2);
      URL.revokeObjectURL(img.src);
      c.toBlob(res, "image/jpeg", 0.9);
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(blob);
  });
}

export class DualCamera {
  constructor(video, { autoRotate = false } = {}) {
    this.video = video; this.stream = null; this.facing = "environment";
    this.autoRotate = autoRotate; this.lastRotation = 0;
  }

  async open(facing = "environment") {
    this.stop();
    this.facing = facing;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    this.video.classList.toggle("mirror", facing === "user");
    await this.video.play();
    await waitForFrame(this.video);
  }

  capture(maxSide = 1280) {
    const v = this.video;
    const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
    const rot = this.autoRotate ? correctionFor(v.videoWidth, v.videoHeight) : 0;
    this.lastRotation = rot;
    const swap = rot === 90 || rot === 270;
    const c = document.createElement("canvas");
    c.width = swap ? h : w;
    c.height = swap ? w : h;
    const ctx = c.getContext("2d");
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);                 // 2nd: turn upright
    if (this.facing === "user") ctx.scale(-1, 1);      // 1st: mirror the selfie
    ctx.drawImage(v, -w / 2, -h / 2, w, h);
    return new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
  }

  /** Take the back photo, flip to the front camera, take the selfie. */
  async captureBoth(onFlip) {
    const main = await this.capture();
    let selfie = null;
    try {
      onFlip?.();
      await this.open("user");
      await sleep(600); // let exposure settle
      selfie = await this.capture(720);
    } catch (e) {
      console.warn("Selfie camera unavailable, sending one photo only.", e);
    }
    this.stop();
    return { main, selfie };
  }

  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; }
}

function waitForFrame(video) {
  return new Promise((res) => {
    if (video.videoWidth) return res();
    video.addEventListener("loadedmetadata", () => res(), { once: true });
  });
}

// ───────────────────────── misc helpers ─────────────────────────

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function blobToDataURL(blob, maxSide) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(blob);
  });
}

export function formatTime(d) {
  return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
/** "HH:MM" today (or on a given "YYYY-MM-DD") as a Date. */
export function atTime(hhmm, ymd = null) {
  const d = ymd ? new Date(ymd + "T00:00:00") : new Date();
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}
/** "14:30" → "2:30 PM" */
export const formatHHMM = (hhmm) => formatTime(atTime(hhmm));

export function timeAgo(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

let audioCtx, soundLevel = 1, playback = false;
/** Scales every sound: 0.5 soft, 1 normal, 1.7 loud (the frame's "Reminder sound" setting). */
export function setSoundLevel(level) { soundLevel = level; }
/**
 * Frame only: play even when the iPad is in silent mode (Safari 17+), so reminders
 * and calls are heard. Phones don't use this, so the app never pauses someone's music.
 */
export function preferPlaybackAudio() { playback = true; }

function audio() {
  try { if (playback && navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state !== "running") { try { audioCtx.resume()?.catch?.(() => {}); } catch {} }
  return audioCtx;
}

/** Soft sine tones: [[frequency, startDelaySec, lengthSec], ...]. Needs one tap on the page first (browser rule). */
export function playTones(notes, volume = 0.18) {
  try {
    const ac = audio(), now = ac.currentTime;
    notes.forEach(([freq, delay, len = 1.4]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, now + delay);
      g.gain.linearRampToValueAtTime(volume * soundLevel, now + delay + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + len);
      o.connect(g).connect(ac.destination);
      o.start(now + delay); o.stop(now + delay + len + 0.1);
    });
  } catch {}
}
/** A soft two-note chime. */
export function chime() { playTones([[659.25, 0], [880, 0.28]]); }

/** One soft bell strike: a sine plus a few quieter overtones that fade out slowly. */
function bell(freq, delay, volume) {
  try {
    const ac = audio(), t = ac.currentTime + delay;
    [[1, 1], [2, 0.28], [3, 0.1], [4.16, 0.04]].forEach(([mult, amp]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      const len = 2.8 / Math.sqrt(mult);
      o.type = "sine"; o.frequency.value = freq * mult;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume * amp * soundLevel, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t + len + 0.05);
    });
  } catch {}
}
/** A gentle "ding-dong" for reminders: enough to make Grandma look up, never startling. */
export function ding() { bell(1046.5, 0, 0.16); bell(784, 0.5, 0.16); }

export function unlockAudio() { try { audio(); } catch {} }

export function escapeHTML(s = "") {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

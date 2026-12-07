// Shared code for the frame (iPad) and family (phone) views.
// - Data store: Supabase when configured, otherwise a local demo store.
// - Daily prompt timing (same random time on every device).
// - Dual camera capture (back camera, then selfie), BeReal style.

import {
  SUPABASE_URL, SUPABASE_ANON_KEY,
  PROMPT_START_HOUR, PROMPT_END_HOUR, PROMPT_WINDOW_MIN,
} from "./config.js";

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
  channel?.addEventListener("message", (e) => (e.data?.deletedId ? notifyDeleted(e.data.deletedId) : notify(e.data)));
  window.addEventListener("storage", (e) => { if (e.key === KEY) notify(null); });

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
  };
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
        .eq("family_code", code).order("created_at", { ascending: false }).limit(60);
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
 * or a manual "BeReal now" prompt someone sent from the family app.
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

export function timeAgo(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

let audioCtx;
/** A soft two-note chime. Needs one user tap on the page first (browser rule). */
export function chime() {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    [[659.25, 0], [880, 0.28]].forEach(([freq, delay]) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, now + delay);
      g.gain.linearRampToValueAtTime(0.18, now + delay + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 1.4);
      o.connect(g).connect(audioCtx.destination);
      o.start(now + delay); o.stop(now + delay + 1.5);
    });
  } catch {}
}
export function unlockAudio() {
  try { audioCtx ??= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
}

export function escapeHTML(s = "") {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

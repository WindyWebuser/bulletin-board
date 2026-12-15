// BeNear: pick up a new version of the site without anyone touching the device.
//
// The iPad frame stays open for days, and phones keep the app open in the
// background, so without this they keep running the old code after an update.
// Every few minutes we ask the server whether this page has changed (its ETag or
// Last-Modified header). A new version has to be seen twice in a row, so one stale
// CDN copy can't trigger it. Then we wait until the page says nothing is going on
// and nobody has touched the screen for a minute, and reload.

const CHECK_EVERY = 3 * 60 * 1000;
const QUIET_FOR = 60 * 1000;

let lastTouch = Date.now();
["pointerdown", "keydown"].forEach((t) => document.addEventListener(t, () => (lastTouch = Date.now()), true));

const pageUrl = () => location.origin + location.pathname;
const clean = (s) => (s ? s.replace(/^W\//, "") : null);

async function stampOf(res) {
  try { res.body?.cancel(); } catch {}
  return res.ok ? clean(res.headers.get("etag") || res.headers.get("last-modified")) : null;
}

// The version this page was loaded from: usually still in the browser's cache.
async function loadedStamp() {
  try { return await stampOf(await fetch(pageUrl(), { cache: "force-cache" })); } catch { return null; }
}

// The version on the server right now. The unique query skips every cache on the way.
async function serverStamp() {
  try { return await stampOf(await fetch(`${pageUrl()}?update-check=${Date.now()}`, { method: "HEAD", cache: "no-store" })); }
  catch { return null; }
}

/**
 * canReload(): true when reloading now would not interrupt anything.
 * beforeReload(): last chance to remember state (e.g. skip a start screen).
 */
export function watchForUpdates({ canReload = () => true, beforeReload = () => {}, every = CHECK_EVERY } = {}) {
  if (!/^https?:$/.test(location.protocol)) return;
  let base = null, seen = null, ready = false;

  const check = async () => {
    if (ready) return;
    const now = await serverStamp();
    if (!now) return;
    if (!base) { base = now; return; }
    if (now === base) { seen = null; return; }
    if (now === seen) ready = true;
    else seen = now;
  };

  loadedStamp().then((s) => { base ??= s; });
  setInterval(check, every);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());

  setInterval(async () => {
    if (!ready || Date.now() - lastTouch < QUIET_FOR || !canReload()) return;
    ready = false;
    beforeReload();
    // Refresh the cached copy first, so the reload can't land on the old page again.
    try { await fetch(pageUrl(), { cache: "reload" }); } catch {}
    location.reload();
  }, 15 * 1000);
}

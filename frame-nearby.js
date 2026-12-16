// BeNear frame: "Nearby Activities" map (Leaflet + OpenStreetMap, no API key)
// with a 3 km circle, activity pins, and a 1-tap taxi booking MOCKUP.
//
// The activities are SAMPLE DATA for the prototype. Like a real search, they
// are "found" around wherever the circle is, so the demo works anywhere: at
// home, at the university, or at a spot tapped on the map.

import { HOME_LOCATION, ACTIVITY_RADIUS_KM, SAVED_CARD } from "./config.js?v=2";
import { getSetting, setSetting, dayKey, formatTime, chime } from "./shared.js?v=10";

const LEAFLET = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
const MIN = 60 * 1000;

const TEMPLATES = [
  { id: "taichi", icon: "🧘", title: "Morning Tai Chi", place: "Community park pavilion", days: [0, 1, 2, 3, 4, 5, 6], time: "07:00", mins: 60,
    text: "Slow, gentle tai chi with a volunteer teacher. Chairs for resting. Free." },
  { id: "health", icon: "🩺", title: "Free Health Check", place: "Community health centre", days: [1, 3, 5], time: "09:00", mins: 120,
    text: "Nurses check blood pressure and blood sugar. Bring your health book." },
  { id: "chairyoga", icon: "🪑", title: "Chair Yoga", place: "Community hall", days: [1, 4], time: "10:30", mins: 45,
    text: "Easy stretches done sitting down. Good for stiff knees and backs." },
  { id: "dessert", icon: "🍮", title: "Thai Dessert Cooking Class", place: "Community kitchen", days: [3], time: "10:00", mins: 90,
    text: "Make khanom chan together, then take some home. Ingredients provided." },
  { id: "phonehelp", icon: "📱", title: "Smartphone Help Desk", place: "District office, 1st floor", days: [2], time: "13:00", mins: 120,
    text: "Volunteers help with LINE, video calls and photos. Bring your phone." },
  { id: "reading", icon: "📚", title: "Reading Circle", place: "Public library", days: [4], time: "13:30", mins: 60,
    text: "Read and chat about a short story. Large-print books available." },
  { id: "karaoke", icon: "🎤", title: "Karaoke & Tea Club", place: "Senior citizens' club", days: [2, 4], time: "14:00", mins: 120,
    text: "Sing old favourites, then tea and snacks with neighbours." },
  { id: "garden", icon: "🌱", title: "Gardening Club", place: "Community garden", days: [6], time: "16:00", mins: 90,
    text: "Plant herbs and vegetables in raised beds. Gloves and tools provided." },
  { id: "walk", icon: "🚶", title: "Evening Walking Group", place: "Park lake path", days: [0, 1, 2, 3, 4, 5, 6], time: "17:30", mins: 45,
    text: "A slow 2 km walk around the lake with a friendly group." },
  { id: "temple", icon: "🛕", title: "Temple Merit-Making", place: "Neighbourhood temple", days: [0], time: "08:00", mins: 90,
    text: "Morning alms, chanting and merit-making. Seats provided." },
  { id: "dance", icon: "💃", title: "Line Dancing for Seniors", place: "District sports centre", days: [5], time: "18:00", mins: 60,
    text: "Fun, gentle line dancing to Thai classics. No experience needed." },
  { id: "market", icon: "🛍️", title: "Weekend Market Stroll", place: "Riverside market", days: [0, 6], time: "08:30", mins: 120,
    text: "A guided walk through the morning market with rest stops." },
];
const OUTSIDE_COUNT = 3; // a few just past the circle, to show what the 3 km means

// ───────────────────────── geometry + sample data ─────────────────────────
export function distanceKm(a, b) {
  const R = 6371, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function offset(c, km, bearingDeg) {
  const b = (bearingDeg * Math.PI) / 180;
  const lat = c.lat + (km / 111.32) * Math.cos(b);
  const lng = c.lng + (km / (111.32 * Math.cos((c.lat * Math.PI) / 180))) * Math.sin(b);
  return { lat, lng };
}
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
}
function activitiesAround(center) {
  const rnd = seeded(Math.round(center.lat * 1000) * 31 + Math.round(center.lng * 1000) * 17);
  const order = TEMPLATES.map((t) => [rnd(), t]).sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  return order.map((t, i) => {
    const outside = i >= order.length - OUTSIDE_COUNT;
    const km = outside ? 3.3 + rnd() * 1.1 : 0.4 + rnd() * 2.4;
    const bearing = (360 / order.length) * i + rnd() * 20;
    const p = offset(center, km, bearing);
    const d = distanceKm(center, p);
    return { ...t, ...p, km: d, inside: d <= ACTIVITY_RADIUS_KM };
  });
}

/** Next time an activity happens: { start, end, live } */
function nextOccurrence(a, now = new Date()) {
  const [h, m] = a.time.split(":").map(Number);
  for (let i = 0; i < 8; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    if (!a.days.includes(d.getDay())) continue;
    d.setHours(h, m, 0, 0);
    const end = new Date(d.getTime() + a.mins * MIN);
    if (end > now) return { start: d, end, live: d <= now };
  }
  return null;
}
function whenText(a) {
  const o = nextOccurrence(a);
  if (!o) return "";
  if (o.live) return `Happening now · until ${formatTime(o.end)}`;
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const day = dayKey(o.start) === dayKey() ? "Today" : dayKey(o.start) === dayKey(tomorrow) ? "Tomorrow"
    : o.start.toLocaleDateString("en-US", { weekday: "long" });
  return `${day} · ${formatTime(o.start)}`;
}
const kmText = (km) => (km < 1 ? `${Math.round(km * 1000 / 50) * 50} m` : `${km.toFixed(1)} km`);

// Taxi estimate: roads are ~30% longer than a straight line; Bangkok meter
// is about ฿35 for the first km then ~฿7/km; city traffic ~20 km/h.
function tripEstimate(km) {
  const road = km * 1.3;
  return { road, fare: Math.round(35 + Math.max(0, road - 1) * 7), mins: Math.max(4, Math.round(road * 3 + 2)) };
}

// ───────────────────────── module ─────────────────────────
export function initNearby({ store, getElderName, openTab }) {
  const $ = (id) => document.getElementById(id);
  const home = { lat: HOME_LOCATION.lat, lng: HOME_LOCATION.lng };
  let center = loadCenter();
  let acts = activitiesAround(center);
  let view = "list", selected = null, ride = null;
  let L = null, map = null, circle = null, centerMarker = null, pins = new Map(), routeLine = null, carMarker = null, moving = false;

  function loadCenter() {
    try {
      const c = JSON.parse(getSetting("frame_center", "null"));
      // A pinned spot or GPS position is kept, unless it is far from Home
      // (for example from before Home moved city in config.js).
      if (c?.lat && c.kind !== "home" && distanceKm(c, home) < 50) return c;
    } catch {}
    return { ...home, kind: "home" };
  }
  const centerName = () => (center.kind === "home" ? HOME_LOCATION.label || "Home" : center.kind === "gps" ? "Where you are" : "Your pinned spot");
  const alertsOn = () => getSetting("frame_activity_alerts", "on") !== "off";

  // ── map ──
  async function loadLeaflet() {
    if (window.L) return window.L;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = LEAFLET + "leaflet.css";
    document.head.append(css);
    await new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = LEAFLET + "leaflet.js"; s.onload = res; s.onerror = rej;
      document.head.append(s);
    });
    return window.L;
  }

  async function ensureMap() {
    if (map) { map.invalidateSize(); return; }
    try { L = await loadLeaflet(); }
    catch (e) {
      console.error(e);
      $("map").innerHTML = `<div class="map-error">The map couldn't load. Check the internet connection.</div>`;
      return;
    }
    // Give the map a view straight away: Leaflet only adds the circle and pins once it has one.
    map = L.map("map", { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], 14);
    L.control.zoom({ position: "bottomleft" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on("click", (e) => { if (moving) { setCenter({ lat: e.latlng.lat, lng: e.latlng.lng, kind: "pin" }); stopMoving(); } });
    drawAll(true);
  }

  const accent = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c4673a";
  function drawAll(fit) {
    if (!map) return;
    const c = [center.lat, center.lng];
    if (!circle) circle = L.circle(c, { radius: ACTIVITY_RADIUS_KM * 1000, weight: 3, dashArray: "10 8", fillOpacity: 0.08, interactive: false }).addTo(map);
    circle.setLatLng(c).setStyle({ color: accent(), fillColor: accent() });
    const icon = L.divIcon({ className: "center-pin", html: `<span>${center.kind === "home" ? "🏠" : "📍"}</span>`, iconSize: [60, 60], iconAnchor: [30, 30] });
    if (!centerMarker) {
      centerMarker = L.marker(c, { icon, draggable: true, zIndexOffset: 1000, keyboard: false }).addTo(map);
      centerMarker.on("dragend", () => { const p = centerMarker.getLatLng(); setCenter({ lat: p.lat, lng: p.lng, kind: "pin" }); });
    }
    centerMarker.setLatLng(c).setIcon(icon);
    if (ride) centerMarker.dragging?.disable(); else centerMarker.dragging?.enable();

    pins.forEach((m) => m.remove());
    pins = new Map();
    acts.forEach((a) => {
      const m = L.marker([a.lat, a.lng], { icon: pinIcon(a), keyboard: false, riseOnHover: true }).addTo(map);
      m.on("click", () => select(a));
      pins.set(a.id, m);
    });
    if (fit) map.fitBounds(circle.getBounds(), { padding: [24, 24] });
  }
  function pinIcon(a) {
    const cls = "act-pin" + (a.inside ? "" : " out") + (selected?.id === a.id ? " sel" : "");
    return L.divIcon({ className: cls, html: `<span class="pin-body"><span>${a.icon}</span></span>`, iconSize: [58, 66], iconAnchor: [29, 64] });
  }
  function refreshPins() { if (map) acts.forEach((a) => pins.get(a.id)?.setIcon(pinIcon(a))); }

  function setCenter(c, { quiet } = {}) {
    center = c;
    setSetting("frame_center", JSON.stringify(c));
    acts = activitiesAround(c);
    selected = null; view = "list";
    drawAll(true);
    renderSide();
    if (!quiet) chime();
  }

  // ── map tools: Home · Where I am · Move circle ──
  function startMoving() { moving = true; $("mapHint").hidden = false; $("mapMove").classList.add("on"); }
  function stopMoving() { moving = false; $("mapHint").hidden = true; $("mapMove").classList.remove("on"); }
  $("mapHome").onclick = () => { stopMoving(); setCenter({ ...home, kind: "home" }); };
  $("mapMove").onclick = () => (moving ? stopMoving() : startMoving());
  $("mapMoveCancel").onclick = stopMoving;
  $("mapLocate").onclick = () => {
    stopMoving();
    if (!navigator.geolocation) return toastMap("This device can't share its location.");
    $("mapLocate").disabled = true;
    toastMap("Finding where you are…", 8000);
    navigator.geolocation.getCurrentPosition(
      (pos) => { $("mapLocate").disabled = false; toastMap(""); setCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude, kind: "gps" }); },
      () => { $("mapLocate").disabled = false; toastMap("Couldn't find your location. Location access may be switched off.", 5000); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };
  let mapToastTimer;
  function toastMap(msg, ms = 4000) {
    const t = $("mapToast");
    t.textContent = msg; t.hidden = !msg;
    clearTimeout(mapToastTimer);
    if (msg) mapToastTimer = setTimeout(() => (t.hidden = true), ms);
  }
  function setToolsEnabled(on) { ["mapHome", "mapLocate", "mapMove"].forEach((id) => ($(id).disabled = !on)); }

  // ── side panel: list → detail → booking → ride ──
  function select(a) {
    selected = a; view = "detail";
    refreshPins();
    if (map) map.panTo([a.lat, a.lng], { animate: true });
    renderSide();
  }

  function renderSide() {
    const side = $("nearSide");
    side.innerHTML = "";
    side.scrollTop = 0;
    if (ride) return renderRide(side);
    if (view === "detail" && selected) return renderDetail(side);
    if (view === "book" && selected) return renderBooking(side);
    renderList(side);
  }

  function renderList(side) {
    const inside = acts.filter((a) => a.inside).sort((a, b) => nextOccurrence(a).start - nextOccurrence(b).start);
    const outside = acts.filter((a) => !a.inside);
    side.append(h("div", "side-head", [
      h("h2", "", `Things to do nearby`),
      h("p", "sub", `${inside.length} activities within ${ACTIVITY_RADIUS_KM} km of ${centerName().toLowerCase()}`),
    ]));
    const list = h("div", "act-list");
    inside.forEach((a) => list.append(actCard(a)));
    side.append(list);
    if (outside.length) {
      side.append(h("p", "side-label", `Just outside your ${ACTIVITY_RADIUS_KM} km circle`));
      const more = h("div", "act-list small");
      outside.forEach((a) => more.append(actCard(a)));
      side.append(more);
    }
  }
  function actCard(a) {
    const b = h("button", "act-card" + (a.inside ? "" : " out"), [
      h("span", "act-icon", a.icon),
      h("span", "act-txt", [h("b", "", a.title), h("span", "", `${whenText(a)}`), h("span", "km", `${kmText(a.km)} away`)]),
    ]);
    b.onclick = () => select(a);
    return b;
  }

  function renderDetail(side) {
    const a = selected, trip = tripEstimate(a.km);
    const back = h("button", "back-btn", "‹ All activities");
    back.onclick = () => { selected = null; view = "list"; refreshPins(); renderSide(); };
    const go = h("button", "go-btn", "🚕 Go to Activity (Book Taxi)");
    go.onclick = () => { view = "book"; renderSide(); };
    side.append(...[
      back,
      h("div", "detail-icon", a.icon),
      h("h2", "detail-title", a.title),
      h("p", "detail-when", whenText(a)),
      h("p", "detail-where", `📍 ${a.place} · ${kmText(a.km)} away · about ${trip.mins} min by taxi`),
      a.inside ? null : h("p", "detail-note", `This one is a little outside your ${ACTIVITY_RADIUS_KM} km circle.`),
      h("p", "detail-text", a.text),
      go,
    ].filter(Boolean));
  }

  function renderBooking(side) {
    const a = selected, trip = tripEstimate(a.km);
    const back = h("button", "back-btn", "‹ Back");
    back.onclick = () => { view = "detail"; renderSide(); };
    const confirm = h("button", "go-btn ride-confirm", "Confirm Ride");
    confirm.onclick = () => startRide(a);
    side.append(
      back,
      h("h2", "detail-title", "Your taxi"),
      h("div", "trip-box", [
        h("div", "stop", [h("span", "dot from"), h("div", "", [h("small", "", "Pickup"), h("b", "", centerName())])]),
        h("div", "stop-line"),
        h("div", "stop", [h("span", "dot to"), h("div", "", [h("small", "", "Drop-off"), h("b", "", a.title), h("span", "", a.place)])]),
      ]),
      h("div", "ride-opt", [
        h("span", "car-emoji", "🚕"),
        h("div", "", [h("b", "", "Taxi · Standard car"), h("span", "", `About ${trip.mins} min · ${trip.road.toFixed(1)} km`)]),
        h("b", "price", `฿${trip.fare}`),
      ]),
      h("div", "pay-row", [h("span", "", "💳"), h("div", "", [h("b", "", SAVED_CARD), h("span", "", "Saved card · paid automatically")])]),
      confirm,
      h("p", "demo-note", "Demo only: no real taxi is booked and nothing is charged."),
    );
  }

  // ── ride simulation (sped up for demos) ──
  // The demo runs in Tokyo: a Japanese driver and a green business-taxi plate
  // (Shinagawa is the plate region for Meguro).
  const DRIVER = { name: "Kenji Tanaka", rating: "4.9", car: "Toyota Prius", colour: "White",
    plate: { area: "品川", cls: "500", kana: "あ", num: "12-34" } };
  const plateText = () => { const p = DRIVER.plate; return `${p.area} ${p.cls} ${p.kana} ${p.num}`; };
  const plateEl = () => {
    const p = DRIVER.plate;
    const el = h("span", "plate jp", [h("small", "", `${p.area} ${p.cls}`), h("b", "", `${p.kana} ${p.num}`)]);
    el.setAttribute("aria-label", `Plate ${plateText()}`);
    return el;
  };
  function startRide(a) {
    const trip = tripEstimate(a.km);
    const eta = 4;
    const startAt = offset(center, 1.2, (a.km * 97) % 360);
    ride = { a, trip, stage: "finding", minutes: eta, startAt, timers: [], arriveBy: null };
    setToolsEnabled(false);
    stopMoving();
    drawAll(false);
    renderSide();
    store.send("ride", { elder: getElderName(), activity: a.title, place: a.place, stage: "booked" }).catch(() => {});
    const later = (ms, fn) => ride.timers.push(setTimeout(fn, ms));
    later(3000, () => {
      ride.stage = "coming"; chime();
      if (map) {
        routeLine?.remove();
        routeLine = L.polyline([[center.lat, center.lng], [a.lat, a.lng]], { color: accent(), weight: 5, dashArray: "2 10", lineCap: "round" }).addTo(map);
        carMarker?.remove();
        carMarker = L.marker([startAt.lat, startAt.lng], { icon: L.divIcon({ className: "car-pin", html: "<span>🚕</span>", iconSize: [52, 52], iconAnchor: [26, 26] }), interactive: false }).addTo(map);
      }
      moveCar(startAt, center, eta * 5000);
      renderSide();
      for (let i = 1; i < eta; i++) later(i * 5000, () => { ride.minutes = eta - i; renderSide(); });
      later(eta * 5000, () => { ride.stage = "here"; chime(); renderSide(); later(12000, () => ride?.stage === "here" && startTrip()); });
    });
  }
  function startTrip() {
    if (!ride) return;
    ride.stage = "trip";
    ride.arriveBy = new Date(Date.now() + ride.trip.mins * MIN);
    moveCar(center, ride.a, 20000);
    renderSide();
    ride.timers.push(setTimeout(() => {
      if (!ride) return;
      ride.stage = "arrived"; chime(); renderSide();
      store.send("ride", { elder: getElderName(), activity: ride.a.title, place: ride.a.place, stage: "arrived" }).catch(() => {});
      // Tidy up on its own if nobody taps "Done", so the Home screen goes back to normal.
      ride.timers.push(setTimeout(() => ride?.stage === "arrived" && endRide(), 3 * MIN));
    }, 20000));
  }
  function moveCar(from, to, ms) {
    if (!carMarker) return;
    const t0 = performance.now();
    const step = (t) => {
      if (!ride || !carMarker) return;
      const k = Math.min(1, (t - t0) / ms), e = k * k * (3 - 2 * k);
      carMarker.setLatLng([from.lat + (to.lat - from.lat) * e, from.lng + (to.lng - from.lng) * e]);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function endRide({ cancelled } = {}) {
    if (!ride) return;
    ride.timers.forEach(clearTimeout);
    if (cancelled) store.send("ride", { elder: getElderName(), activity: ride.a.title, stage: "cancelled" }).catch(() => {});
    const a = ride.a;
    ride = null;
    routeLine?.remove(); routeLine = null;
    carMarker?.remove(); carMarker = null;
    setToolsEnabled(true);
    selected = cancelled ? a : null; view = cancelled ? "detail" : "list";
    drawAll(false);
    renderSide();
  }

  function renderRide(side) {
    const { a, stage } = ride;
    const steps = ["Booked", "Driver coming", "Picked up", "Arrived"];
    const at = { finding: 0, coming: 1, here: 1, trip: 2, arrived: 3 }[stage];
    const big = {
      finding: "Finding a driver…",
      coming: `Driver arriving in ${ride.minutes} min${ride.minutes === 1 ? "" : "s"}`,
      here: "Your driver is here!",
      trip: `On the way to ${a.title}`,
      arrived: "You've arrived 🎉",
    }[stage];
    const small = {
      finding: "This only takes a moment.",
      coming: `${DRIVER.car} · Plate ${plateText()}`,
      here: `Please go outside. Look for the ${DRIVER.colour.toLowerCase()} ${DRIVER.car} with the green plate ${plateText()}.`,
      trip: `Arriving at about ${ride.arriveBy ? formatTime(ride.arriveBy) : ""} · ${a.place}`,
      arrived: `Enjoy ${a.title}! Paid with ${SAVED_CARD}.`,
    }[stage];
    side.append(
      h("div", "ride-top", [h("span", "ride-emoji" + (stage === "finding" ? " pulse" : ""), stage === "arrived" ? "🎉" : "🚕"), h("p", "sub", `Taxi to ${a.title}`)]),
      h("h2", "ride-big", big),
      h("p", "ride-small", small),
    );
    if (stage !== "finding") {
      side.append(h("div", "driver-card", [
        h("span", "driver-face", "🧑‍✈️"),
        h("div", "", [h("b", "", DRIVER.name), h("span", "", `★ ${DRIVER.rating} · ${DRIVER.colour} ${DRIVER.car}`)]),
        plateEl(),
      ]));
    }
    const prog = h("div", "ride-steps");
    steps.forEach((s, i) => prog.append(h("span", i <= at ? "on" : "", s)));
    side.append(prog);
    if (stage === "here") { const b = h("button", "go-btn", "I'm going to the car"); b.onclick = startTrip; side.append(b); }
    if (stage === "arrived") { const b = h("button", "go-btn", "Done"); b.onclick = () => endRide(); side.append(b); }
    if (stage === "finding" || stage === "coming" || stage === "here") {
      const c = h("button", "plain-btn", "Cancel ride"); c.onclick = () => endRide({ cancelled: true }); side.append(c);
    }
    side.append(h("p", "demo-note", "Demo ride: no real taxi is coming."));
  }

  // ── reminders for nearby activities (used by the alert loop) ──
  function dueActivities(now = Date.now()) {
    if (!alertsOn()) return [];
    return acts.filter((a) => {
      if (!a.inside) return false;
      const o = nextOccurrence(a, new Date(now));
      if (!o || dayKey(o.start) !== dayKey(new Date(now))) return false;
      const until = o.start.getTime() - now;
      return until <= 30 * MIN && until > -15 * MIN;
    });
  }
  function nextActivity() {
    return acts.filter((a) => a.inside).sort((a, b) => nextOccurrence(a).start - nextOccurrence(b).start)[0] || acts[0];
  }
  function activityAlert(a) {
    const o = nextOccurrence(a);
    const mins = o ? Math.round((o.start - Date.now()) / MIN) : 0;
    const when = !o ? "" : o.live ? "is on now" : mins <= 60 && dayKey(o.start) === dayKey() ? `starts in ${mins} min` : `· ${whenText(a)}`;
    return {
      key: `act:${a.id}:${dayKey()}`, tone: "activity", priority: 4, icon: a.icon, repeat: false,
      until: o ? o.end.getTime() : undefined,
      title: `${a.title} ${when}`.trim(),
      text: `Nearby: ${a.place} · ${kmText(a.km)} away`,
      actions: [
        { label: "See on map", primary: true, onTap: () => { openTab("nearby"); select(a); return "done"; } },
        { label: "Not today", onTap: () => "done" },
      ],
    };
  }

  /** Short line for the Home screen while a ride is going on. */
  function rideSummary() {
    if (!ride) return null;
    return {
      finding: "🚕 Finding your taxi…",
      coming: `🚕 Taxi arriving in ${ride.minutes} min`,
      here: "🚕 Your taxi is here!",
      trip: `🚕 On the way to ${ride.a.title}`,
      arrived: "🎉 You've arrived",
    }[ride.stage];
  }

  renderSide();
  return {
    onShow: () => { ensureMap(); if (!ride && view === "list") renderSide(); },
    dueActivities, nextActivity, activityAlert, rideSummary,
    isBusy: () => !!ride,
  };
}

// tiny element helper: h("div", "class", children | text)
function h(tag, cls, kids) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (kids == null) return el;
  (Array.isArray(kids) ? kids : [kids]).forEach((k) => { if (k != null) el.append(k); });
  return el;
}

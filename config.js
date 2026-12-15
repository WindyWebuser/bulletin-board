// ─────────────────────────────────────────────────────────────
//  BeNear settings.
//  Paste your Supabase project values here (Project Settings → API).
//  Leave them empty to run in LOCAL DEMO MODE: everything is stored in
//  this browser only, and tabs on the same computer sync with each other.
// ─────────────────────────────────────────────────────────────
export const SUPABASE_URL = "https://ylxisdbblndhonwgwcgc.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_ypI5eQARmxThJkIPMYRmbw_1XWvnSIT";

// Daily BeNear photo prompt window (24h clock). Each family gets one random
// time per day inside this window, computed the same way on every device.
export const PROMPT_START_HOUR = 10;
export const PROMPT_END_HOUR = 19;
// How long the "Time to BeNear" window stays open, in minutes.
export const PROMPT_WINDOW_MIN = 10;

// Nearby Activities map: where "Home" is (a mock home near the university),
// and how far around it to look for activities. The app keeps its Thai wording;
// it is just being used in Japan for this demo.
// The frame can also move the circle (tap "Move circle" or "Where I am" on the map).
// Institute of Science Tokyo, Ookayama campus: 2-12-1 Ookayama, Meguro City, Tokyo.
export const HOME_LOCATION = { lat: 35.6050, lng: 139.6839, label: "Home" };
export const ACTIVITY_RADIUS_KM = 3;

// Emergency screen (a SAFE MOCKUP: nothing is ever dialled).
export const EMERGENCY_NUMBERS = [
  { label: "Ambulance", number: "1669", icon: "🚑" },
  { label: "Police", number: "191", icon: "🚓" },
  { label: "Fire", number: "199", icon: "🚒" },
];

// Taxi booking mockup: the saved card shown on the booking screen (display only).
export const SAVED_CARD = "Visa •••• 4821";

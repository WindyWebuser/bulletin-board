// ─────────────────────────────────────────────────────────────
//  Paste your Supabase project values here (Project Settings → API).
//  Leave them empty to run in LOCAL DEMO MODE: everything is stored in
//  this browser only, and tabs on the same computer sync with each other.
// ─────────────────────────────────────────────────────────────
export const SUPABASE_URL = "https://ylxisdbblndhonwgwcgc.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_ypI5eQARmxThJkIPMYRmbw_1XWvnSIT";

// Daily BeReal prompt window (24h clock). Each family gets one random
// time per day inside this window, computed the same way on every device.
export const PROMPT_START_HOUR = 10;
export const PROMPT_END_HOUR = 19;
// How long the "Time to BeReal" window stays open, in minutes.
export const PROMPT_WINDOW_MIN = 10;

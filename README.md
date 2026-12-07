# Bulletin Board: BeReal for Elders (prototype)

One web app with two views:

| Page | Runs on | What it does |
|---|---|---|
| `frame.html` | iPad inside the wooden frame | A full-screen clock until a BeReal arrives, then the photo and the clock side by side (70/30 or 60/40 depending on the photo's orientation) over a gradient tinted from the photo. Corner buttons: **Gallery** (all photos by day, ✓ to choose what's in the slideshow, **Show on frame now**, and how long each photo stays: 10 s to 5 min, or don't change), **clock on/off**, and **Settings** (Light / Dark / Auto theme, six clock colours, name and family code). Has one big **Share my moment** button, which glows when the daily BeReal window opens; it takes a single front-camera photo after a 3-2-1 countdown. |
| `family.html` | Family members' phones | Daily "⚡ Time to BeReal" window with a countdown. Takes a back photo plus a selfie and sends both to the frame. Shows a feed and a "Grandma checked in ✓" card. |

Both directions work: family posts appear on the frame, and the elder's posts appear in the family feed.

## How it works

```
 Family phone ──photo──▶  Supabase  ──realtime──▶  iPad frame
 (family.html)  ◀──────  (database +  ◀──photo───  (frame.html)
                          storage)
```

- **Front end:** plain HTML, CSS and JavaScript modules. No build step, so any static host works.
- **Backend:** [Supabase](https://supabase.com) free tier. A `posts` table stores who posted and when, Storage holds the photos, and Realtime pushes new posts to every device instantly.
- **Daily prompt:** each family gets one random time per day between 10:00 and 19:00. Every device computes the same time from the family code and date, so no server-side scheduler is needed. Anyone can also press **Send BeReal prompt now** in the family app settings, which is handy for demos.
- **Camera:** the browser camera API (`getUserMedia`). It takes the back camera photo, flips to the front camera, and takes the selfie.

## 1. Try it right now (local demo mode, no setup)

With `config.js` empty, the app runs in **demo mode**: data is stored in this browser only, and tabs on the same computer sync with each other.

```bash
cd "/Users/wind/Documents/PTK PJ1/bulletin-board" && python3 -m http.server 8000
```

Open http://localhost:8000/frame.html and http://localhost:8000/family.html in two windows side by side, and use the same family code in both.

## 2. Real multi-device version (Supabase, about 10 minutes)

1. Create a free project at supabase.com.
2. Go to **SQL Editor**, paste the contents of `supabase/schema.sql`, and click **Run**.
   - Already set up before deleting was added? Also run `supabase/add-delete.sql` once, which lets the apps delete posts and their photo files.
3. Go to **Project Settings → API** and copy the **Project URL** and the **anon public** key into `config.js`.
4. Deploy the folder over **https** (the camera only works on https or localhost):
   - **Netlify Drop** is the easiest: go to app.netlify.com/drop and drag the `bulletin-board` folder in, and you get a URL right away.
   - Alternatives: Vercel, GitHub Pages, or Cloudflare Pages.

## 3. Set up the devices

- **Family phones:** open `https://<your-site>/family.html` and enter your name and the family code. In Settings, tap **Copy frame link**.
- **iPad:** open the frame link in Safari, then **Share → Add to Home Screen**, and launch it from the home screen to get full screen. Tap once to start, which enables the sound and keeps the screen awake.
  - Turn on **Settings → Accessibility → Guided Access** to lock the iPad to the frame app.
  - Set **Settings → Display & Brightness → Auto-Lock → Never**.
  - To change the frame's name or family code, tap the small ⚙︎ button in the top-right corner.
- **Start over on any device:** open Settings and tap **Reset this device** (under "Start over"). It forgets that device's name, family code and preferences and goes back to the first page, where you choose **iPad frame** or **Family app** again. Photos in the cloud are not touched. If you picked the wrong one, the first setup screen also has a "Choose a different device" link.

## Prototype limits (by design, for now)

- **Deleting:** family members can delete their own posts in the family app, and Grandma can delete her own photos in the frame's gallery. This removes the database row and the photo files in Storage, so it frees space. The apps only offer Delete on your own posts, but without accounts the database can't check who you are.
- **No accounts.** Anyone who knows a family code can see and post to it. Add Supabase Auth before using this with real families.
- **Notifications** only show while the family app is open. On iPhone, the page has to be added to the Home Screen and the user has to tap "Turn on notifications". True background push needs a small server (Web Push and a Supabase Edge Function). That's a good next step.
- **Not built yet:** gentle reminders (medicine, water), bulletin or community posts, more decoration themes, and wake-on-motion. The frame's rotation (clock, then photos) is where those screens would slot in later.

## Files

```
index.html          landing page (choose frame / family)
frame.html          iPad frame view
family.html         family phone view
shared.js           data store (Supabase or local demo), prompt timing, camera, helpers
                    (when you change it, bump the ?v= number where frame.html and
                    family.html import it, so phones don't mix old and new files)
config.js           ← your Supabase URL and key go here
supabase/schema.sql database, storage bucket and access rules
manifest-*.json     "Add to Home Screen" app settings
icon.svg            app icon
```

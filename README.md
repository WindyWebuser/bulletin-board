# BeNear: stay near the people you love (prototype)

BeNear is a calm photo frame for an elder: an iPad in landscape inside a wooden frame. It pairs with a simple app on family members' phones. Everything uses large, high-contrast text and big touch targets.

Live demo: https://windywebuser.github.io/bulletin-board/

| Page | Runs on | What it does |
|---|---|---|
| `frame.html` | iPad inside the wooden frame | A full-screen photo frame with a clock. A bottom bar has four big buttons: **Home (Photos)**, **Today's Meds**, **Nearby Activities** and **Emergency Call**. Gentle reminder banners slide in from the top. |
| `family.html` | Family members' phones | Three tabs. **Photos** lets you take or upload a photo with a caption. **Meds & Reminders** lets you manage medicines, meals and events, and send test alerts to the frame. **Call** rings Grandma's frame. |
| `index.html` | Any device, the first time | Choose whether this device is the **iPad frame** or the **Family app**. |

## The five features

1. **Daily photo feed.** Family members snap a photo or upload one from the gallery and add a short caption. The frame updates in real time and shows the latest photo with the sender's name, the time and a large caption. Grandma can share a moment back with **Share my moment**.
   - Every photo is in the frame's slideshow automatically, old and new (the last 200). To hide one, untick it in the gallery, or go to **Settings → Photos on the frame → Choose photos**.
   - **Change photo every** (in the gallery) sets how long each photo stays: 10 s to 5 min, or don't change. New arrivals and **Show on frame now** follow the same time. The countdown starts once the photo has loaded, and the next photo is downloaded in advance.
2. **Smart alerts and Today's Meds.**
   - In the family app's **Meds & Reminders** tab you add or edit medicines (name, dosage, time), meal times and upcoming events.
   - The frame shows gentle banners when a medicine, meal or event is due, and also for activities nearby. A banner offers buttons like **✓ I took it** and **Remind me later**.
   - Each reminder plays a soft "ding-dong" bell when it appears, so Grandma doesn't have to watch the screen. If nobody taps it, it dings again every 5 minutes with a soft glow, up to 4 dings in all. Nearby-activity notes ding only once. **Settings → Reminder sound** sets Soft / Normal / Loud, and tapping a choice plays it. On Safari 17 and later it plays even in silent mode.
   - The **Today's Meds** tab lists today's medicines in large text, and Grandma ticks each one off. The family app shows "✓ Taken" right away.
   - **Test an alert on the frame** in the family app sends a sample banner instantly, which is handy for demos.
3. **Nearby activity map.**
   - A Leaflet + OpenStreetMap map, centred on home (Institute of Science Tokyo, Ookayama campus), with a 3 km circle and clickable activity pins. Each pin shows the title, time, distance and description. The app keeps its Thai wording and activities; it is a Thai app being used in Japan.
   - **Home**, **Where I am** (GPS) and **Move circle** (tap the map or drag the 🏠) re-centre the circle.
   - The activities are sample data generated around wherever the circle is, so the demo works anywhere.
4. **Taxi booking (mockup).**
   - **Go to Activity (Book Taxi)** opens a booking with pickup at Home and the activity as the drop-off, plus a fare estimate and the pre-linked saved card.
   - One tap on **Confirm Ride** starts a simulated ride: "Driver arriving in 4 mins · Toyota Prius · Plate 品川 500 あ 12-34". The driver is Kenji Tanaka, and the plate is shown as a green Japanese taxi plate. The car moves on the map, then "Your driver is here!", the trip, and "You've arrived". The family is told when a ride is booked and when Grandma arrives.
   - No real taxi is booked and nothing is charged.
5. **Emergency call and family calls (safe mockup, no voice).**
   - The red **Emergency Call** button shows big one-tap buttons for the local numbers (Thailand: 🚑 1669, 🚓 191, 🚒 199), **Call my family** (rings every phone) and one button per family member.
   - Emergency numbers: a ringing tone, then "Connected" with a call timer. The family's phones show a red "Grandma pressed Emergency" card with **I'm on my way**, and the reply appears on Grandma's call screen.
   - Family calls go **both ways** and stay in step on every device:
     - From the frame, the family's phones show a full-screen incoming call with **Accept** / **Decline** and a ringtone. The first phone to accept takes the call; the other phones stop ringing and say who answered.
     - From a phone, the new **Call** tab rings Grandma's frame, which shows big **Accept** / **Decline** buttons.
     - Both sides show "Connected" with the same timer. **Hanging up on either side ends the call on both.** If nobody answers in 30 seconds, the caller sees "No answer". If a device loses its connection, the other side shows "Call dropped" after about 15 seconds.
     - A phone only rings while the BeNear family app is open (see Prototype limits).
   - **Say “help”.** The frame listens for the word "help" (Settings → **Listen for “help”**, on by default). When it hears it, it opens the Emergency screen and shows "Did you say “help”? Calling your family in 10" with **I'm OK** and **Call now**. If nobody cancels, every family phone rings with a "Grandma said “help”" badge. On iPad this needs Safari, the microphone allowed for the site, and Siri or Dictation turned on (iPad Settings). Safari stops listening now and then; the frame starts again by itself, and any tap on the screen also restarts it.
   - **Nothing is ever dialled and no voice is sent.** There are no `tel:` links, and the screens say it is a demo call.

Not included on purpose: no smartwatch or wearable integrations, and no camera pill counting.

## How it works

```
 Family phone ──photos, schedule, test alerts──▶  Supabase  ──realtime──▶  iPad frame
 (family.html) ◀──ticks, emergency, taxi status──  (database,  ◀───────────  (frame.html)
                                                   storage,
                                                   realtime)
```

- **Front end:** plain HTML, CSS and JavaScript modules. There is no build step, so any static host works (this one uses GitHub Pages).
- **Backend:** [Supabase](https://supabase.com) free tier.
  - `posts` table: who posted which photo, and when.
  - `schedule_items` table: medicines, meals and events.
  - `med_checks` table: which medicine was ticked off on which day.
  - Storage holds the photos.
  - Realtime pushes changes to every device instantly. Realtime **broadcast** carries the live messages that are not stored: test alerts, emergency calls and taxi status.
- **Map:** Leaflet 1.9.4 and OpenStreetMap tiles, loaded only when the Nearby tab is first opened.
- **Daily prompt:** each family gets one random "share a moment" time per day between 10:00 and 19:00. Every device computes the same time from the family code and the date, so no server-side scheduler is needed.

## 1. Try it right now (local demo mode, no setup)

If you empty the two Supabase values in `config.js`, the app runs in **demo mode**. Data is then stored in this browser only, and tabs on the same computer sync with each other.

```bash
cd "/Users/wind/Documents/PTK PJ1/bulletin-board" && python3 -m http.server 8000
```

Open http://localhost:8000/frame.html and http://localhost:8000/family.html in two windows side by side, and use the same family code in both.

## 2. Real multi-device version (Supabase)

1. Create a free project at supabase.com.
2. Go to **SQL Editor**, paste the contents of `supabase/schema.sql`, and click **Run**.
3. Then paste `supabase/add-benear.sql` and click **Run**. This creates the medicine, meal and event tables. It also adds the delete permissions, so you don't need `add-delete.sql` separately. It is safe to run more than once.
   - Until this step is done, photos, test alerts, emergency calls and taxi rides still work. Today's Meds and the Meds & Reminders tab show "one-time setup needed" instead.
4. Go to **Project Settings → API** and copy the **Project URL** and the **anon / publishable** key into `config.js`.
5. Deploy the folder over **https**, because the camera and GPS only work on https or localhost. Options: GitHub Pages (used here), Netlify Drop, Vercel or Cloudflare Pages.

### Settings in `config.js`

| Setting | What it is |
|---|---|
| `HOME_LOCATION` | Where the map is centred and where the taxi picks up: Institute of Science Tokyo, Ookayama campus (2-12-1 Ookayama, Meguro City, Tokyo). |
| `ACTIVITY_RADIUS_KM` | Size of the circle on the map (3 km). |
| `EMERGENCY_NUMBERS` | The buttons on the Emergency screen (demo only, never dialled). |
| `SAVED_CARD` | The pre-linked card shown on the taxi booking (display only). |
| `PROMPT_START_HOUR`, `PROMPT_END_HOUR`, `PROMPT_WINDOW_MIN` | When the daily photo prompt can happen and how long it lasts. |

## 3. Set up the devices

- **Family phones:** open `https://<your-site>/family.html` and enter your name and the family code. In Settings, tap **Copy frame link**.
- **iPad:** open the frame link in Safari, then **Share → Add to Home Screen**, and launch it from the home screen to get full screen. Tap once to start, which turns on the sound and keeps the screen awake.
  - Turn on **Settings → Accessibility → Guided Access** to lock the iPad to the frame app.
  - Set **Settings → Display & Brightness → Auto-Lock → Never**.
  - The frame's settings (⚙︎, top-right on Home) hold the theme, clock colour, name, family code, and **Nearby activity reminders** On/Off.
  - After 3 minutes without a touch, the frame goes back to Home (Photos) by itself, except during a call.
  - **Updates arrive by themselves.** Every few minutes the frame checks whether a new version is published. If one is, it reloads quietly while it's idle on Home (no call, ride, reminder or open panel) and goes straight back to the photos. The family app does the same when no sheet or camera is open.
- **Start over on any device:** open Settings and tap **Reset this device** (under "Start over"). This takes you back to the first page to choose **iPad frame** or **Family app** again. Photos and schedules in the cloud are not touched.

## Prototype limits (by design, for now)

- **No accounts.** Anyone who knows a family code can see and post to it. Add Supabase Auth before using this with real families.
- **Mockups:** the taxi, the saved card and the emergency calls are simulations for the demo, and the nearby activities are sample data.
- **Calls ring a phone** only while the family app is open, and there is no voice. **Notifications** only show while the family app is open. True background push needs a small server (Web Push and a Supabase Edge Function).
- **Deleting:** family members can delete their own posts, and Grandma can delete her own photos in the frame's gallery.

## Files

```
index.html             first page (choose iPad frame / family app)
frame.html             iPad frame: photos, bottom bar, settings
frame-alerts.js        frame: the gentle reminder banner (one at a time, by priority)
frame-care.js          frame: Today's Meds and medicine / meal / event reminders
frame-nearby.js        frame: Nearby Activities map, activity reminders and the taxi mockup
frame-emergency.js     frame: Emergency Call screen, emergency-number mock calls, calls with the family
frame-voice.js         frame: listens for the word "help"
call-link.js           frame + family: keeps a pretend call in step on both sides (ring, accept, hang up)
auto-update.js         frame + family: reload by itself when a new version is published
family.html            family phone: Photos tab, emergency card, settings
family-care.js         family phone: Meds & Reminders tab and test alerts
family-call.js         family phone: Call tab and the full-screen call
shared.js              data store (Supabase or local demo), realtime, prompt timing, camera, sounds
config.js              ← Supabase URL and key, home location, emergency numbers
supabase/schema.sql    posts table, photo storage and access rules
supabase/add-benear.sql  medicine / meal / event tables, plus delete permissions
supabase/add-delete.sql  (older) delete permissions only; already included in add-benear.sql
manifest-*.json        "Add to Home Screen" app settings
icon.svg               app icon
```

When you change a `.js` file, bump its `?v=` number everywhere it's imported. Right now: `shared.js?v=10`, `config.js?v=2`, `frame-alerts/care/emergency.js` and `family-care.js` `?v=3`, `frame-nearby.js?v=4`, and `frame-voice.js`, `family-call.js`, `call-link.js` and `auto-update.js` `?v=1`. That way phones and iPads never mix old and new files from the cache.

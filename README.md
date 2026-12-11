# Chalo · weekend lines

A planner for your own weekends in Delhi: the events, spaces and workshops you want to get to,
linked into days. Each day is drawn like a metro line. It makes no suggestions: you choose the
stops, and Chalo does the arithmetic (travel, gaps, clashes).

    npm install
    npm run dev        # http://localhost:5178, and on your phone at http://<your-mac's-ip>:5178
    npm test

## The idea

- **Itinerary**: everything you've heard about and want to visit, as tickets. Type a name or paste a
  link, then add a place, dates and times if you know them. Things waiting for a day are the
  *wishlist*; a ticket riding one or more days carries a band of each day's colour on its stub.
- **Lines**: each day is a line in its own colour (Sat Yellow, Sun Violet, Fri Orange, Mon Green…;
  pick any other from the dot by the day's name; red is kept for warnings). Put a ticket on a day
  and it becomes a stop. Days sit side by side with time running down, or stacked with time
  running across. Any date can be added, a free Wednesday included.
- **Side by side**: drag a stop's card onto the right-hand side of another and the two run side
  by side, each on a path of its own (A, B, C…), all meeting again at the next stop on the line,
  or at home if nothing comes after. Drag a card above or below another to put it in line with
  it: onto a path, or back on the line. The stop panel does the same with buttons (on a phone,
  hold a card a moment before dragging). The stop where paths meet starts once the last one
  gets there. "× split" by the fork puts them all back on one line.
- **Map**: a diagram of the lines, as branches off home or as a metro-style schematic, morphing
  onto a real map with the real routes. Leg times on or off; the wishlist on or off; drag, pinch
  and scroll to zoom. The day in time runs along the top.

## How a day is laid out (src/lib/timeline.js)

- Stops run in your order. Each starts when you arrive, or at its own time if that's later:
  events and workshops start at their time; spaces and food places open between their times.
- With no "set off" time, you leave just in time for the first stop (its fixed time, else 11 am
  or its opening time). Tap the time at the top of a line to set your own.
- Travel: walking and road times come from OSRM (routing.openstreetmap.de), with road times
  stretched for Delhi traffic; the metro is routed in the browser over the network in
  data/metro.json (OpenStreetMap, ODbL). Pick walk, metro or road per leg, or type your own minutes.
- Days set off from home, Mayur Vihar Phase 1 metro by default (Settings to move it).
- Warnings, never changes: late for a fixed start, a place shut before you're done, or a
  thing not on that day by its dates.
- A ticket can ride several days. Tickets only on days that have passed (and not punched as
  visited) go back to the wishlist by themselves.

## Demo plans

On the very first visit Chalo fills the next three weekends with made-up Delhi plans
(src/lib/demo.js), dated from today. A note on the Lines and Itinerary views, and Settings → Demo,
clear them. Clearing takes out every demo ticket, its stops and the days the demo made; anything
you added, or any demo ticket you edited, stays. Settings → Demo can bring the demo back.

## Where things live

Everything is stored in this browser's localStorage (`chalo:v1`). Settings → Backup downloads it
as JSON and can load it back. The only things sent anywhere: map tiles (OpenFreeMap), and place
search text you type (Photon / OpenStreetMap), and the pairs of stops whose walking and road
routes are fetched (OSRM), including the legs from home and back, so the routing server sees your
home pin. If you turn on sync, your plans and settings (home included) go to your Supabase row.

## Sync between devices (optional, Supabase)

Off until configured; without it everything lives in the browser. With it,
your whole plan is one row in a Supabase table, saved a couple of seconds
after each change and fetched when the app opens or comes back into view.
The newest save wins; a device's first sync takes what's saved (with an undo).

1. Create a Supabase project. In **SQL Editor**, run `supabase/schema.sql`
   (the `plans` table and its row-level security: you read and write only
   your own row).
2. **Authentication → Sign In / Providers**: turn off "Allow new users to
   sign up". **Authentication → Users → Add user**: your email and password,
   auto-confirmed.
3. Fill in `src/lib/syncConfig.js`: the project URL, the anon public key
   (Project Settings → API) and, to type only the password, your email. None
   of these are secret.
4. Sign in from **Settings → Sync**.

The password is weak on purpose and guessable by anyone who tries; that's
accepted (see the note in `syncConfig.js`). Keep a backup now and then.

## Deploying

GitHub Pages, by `.github/workflows/deploy.yml`: every push to `main` runs
the tests, builds with base `/chalo/`, and publishes `dist/`. One-time: repo
Settings → Pages → Source: GitHub Actions.

## Design references (The Pudding)

- [24 hours in an invisible epidemic](https://pudding.cool/2023/09/invisible-epidemic/): the
  day told through clock times, so the line's length follows time.
- [Walkachusetts](https://pudding.cool/2025/10/walk/): "In which I go to…" day logs and the
  "you decide how to experience this" choice: Lines or Map.
- [Data Clocks](https://pudding.cool/projects/clocks/): time as the material; here, the LED
  destination sign up top (CHALO, then चलो) showing your next stop.

Themes: Day, Night and CRT (amber phosphor), on the dial; the new look drops in like falling
slats. Fonts: Big Shoulders Display on the LED signs, and its Text cut for labels and names by
default; Settings → Font swaps that for Space Mono, Barlow, IBM Plex or Michroma. Also IBM Plex
Mono for times, Hind (Devanagari) and VT323 (CRT).

Add a day: under the lines, the Friday before and the Monday after each get a dashed stub in
their own colour; Tuesday to Thursday are in a small popup beside them.

# NathFish.AI

**[Open the fishing guide](https://nathansdomainsolutions.github.io/NathFish.AI/)** · [Download the PC files](https://github.com/NathansDomainSolutions/NathFish.AI/archive/refs/heads/main.zip)

The website is the main app. Search for a lake, river, town or ZIP code, use your location, or tap a number on the map. You get a score, the best two hours to go, a seven-day outlook, tackle tips and live conditions. No account or AI setup is needed. **Try Pueblo, CO** opens an area with three detailed local guides.

Tap **Save** on any water to keep it as a chip at the top of the guide, with its latest score for today, or for tomorrow once today’s good hours are gone. Up to 20 waters stay in the browser. **Share spot** makes a link that opens the same water, day, time of day and fish. The spot sits after the `#` in the address, so it is not sent to the web host. It does include exact coordinates.

## The map and its numbers

Every named body of water in the index gets a number. **Scores** shows a 0–99 fishing score for the chosen day. **Catches** shows how many fish anglers logged there. Numbers that would overlap appear as you zoom in, and small creeks join at close range. Outside the United States, or for an unnamed pond, open **Not on the map?** and plan at the crosshair.

Scores rate wind, light, rain, temperature and recent cold for the best two daylight hours, plus water readings where they exist. They compare conditions. They are not catch probabilities. Neighboring waters often share a forecast, so their scores can match. Being on the map does not mean a water is public or holds fish.

[waters-build.mjs](waters-build.mjs) builds `site/waters` and `site/names` from the USGS [Geographic Names Information System](https://www.usgs.gov/tools/geographic-names-information-system-gnis) and [National Hydrography Dataset](https://www.usgs.gov/national-hydrography/national-hydrography-dataset), both public domain. Rerun it by hand when names need refreshing.

## Logbook, accounts and the forum

**Log a trip** covers every outing: skunked, or any number of species, with an optional rating and photos. Trips save privately in the browser with no account. Private trips count in your own stats and on your own map, and are never sent to the forum or AI.

**Angler rank** on the Profile page comes from the same logbook: trips, fish, species and waters. Private trips and your own shared trips both count, and a trip saved in both places counts once. The rank stays on your page and is not posted. Requirements are in [rank.mjs](site/rank.mjs).

Create a profile to share trips. The password protects a key generated on your device, and nobody can reset it. Tick **Stay signed in on this device** to skip the password on later visits. The browser then keeps the key sealed with a device key until you sign out, so leave it off on shared computers. Some browsers, Safari among them, clear saved data for sites left unused for a while. **Copy recovery key** gives you a line to keep in a password manager. **Download backup file** also includes your trips and saved waters. Backup files contain readable copies of them.

Shared posts are signed with [nostr-tools](site/vendor/nostr-licenses.txt) and sent to independent [Nostr relays](https://github.com/nostr-protocol/nips/blob/master/01.md) with the tag nathfish-ai-v1. Posts are public, unmoderated and may be copied permanently. Exact spots are off unless the angler turns them on. The site loads up to 500 recent events per relay. Trips with several species also carry totals, so older copies of the site can read them.

**Download these stats** exports shared reports as JSON, without usernames, photos or comments. The planner uses the same records to find similar past trips.

## AI and research

The guide works without a key. **Instant guide mode** answers common questions from the live forecast, the score breakdown, local notes and stocking data. A compatible browser with an already available on-device LanguageModel can also try questions the guide does not recognize. For conversational AI and public web research, choose either option below.

* **Gemini on Windows** — Extract the ZIP. Install [Node.js 22 or newer](https://nodejs.org/) and [Google Antigravity CLI](https://antigravity.google/docs/install/?tab=cli). Run **Connect Gemini.cmd**. The official CLI handles Google login. Leave the window open, open **AI settings** on the website, paste the private pairing code and choose **Pair Gemini**. If prompted, allow the site to connect to your local network. If the browser blocks loopback access, use the PC version below. Closing the console ends pairing. Never share the code.
* **Any browser** — Paste your own [Groq key](https://console.groq.com/keys) under **AI settings**. It is forgotten on reload unless you tick **Remember this key**, which stores it unencrypted in that browser. The free plan has [rate limits](https://console.groq.com/docs/rate-limits). Requests use your provider quota. Paid accounts can incur charges.

After connecting, ask a question or select the water and click **Search recent reports**. The researcher looks for agency notices, shops, recent public Facebook posts, Reddit and fishing forums. Search coverage varies. There is no access to private groups or signed-in Facebook content. Check original sources, dates and locations. Results can contain mistakes. The next question on the same water includes the last research findings for context.

AI picks from mapped candidate points, including public catches, three per built-in Pueblo water and custom pins. The guide rejects unknown IDs. Select a lettered pin or its explanation to inspect the spot and update directions. Pins suggest fishing areas. Check property boundaries, park access and hazards in person.

## My Notes

Import UTF-8 TXT, Markdown, CSV or JSON up to 256 KB total, or paste text. Include the water, date, source URL and observations. A useful request for another AI is “Write a short Markdown fishing log, one paragraph per report. Include the date, precise water, public source link, species, length, lure, depth, weeds, and anything the source could not verify.” Review the notes before using them.

Notes and your last area are saved in the browser. Pairing codes and research last until reload. The browser contacts map, geocoding and data providers for the places you view. With cloud AI connected, questions and fishing context including coordinates go to the selected provider. Imported notes are only included with cloud questions if you opt in. Research mode omits imported notes. The provider or CLI may retain prompts and results. The loopback companion uses [official headless mode](https://antigravity.google/docs/cli/headless/) in an empty working folder with a fresh code and per-session tool restrictions. It never reads Google credentials.

## Data and limits

* **NOAA coastal estimates** appear on the map when coastal water is in view. They show [NOAA Fisheries recreational fishing data](https://www.fisheries.noaa.gov/topic/recreational-fishing-data/access-recreational-data). Choose a region to see estimated fish caught, including releases, with 95% intervals and percent standard errors. Blue labels are regional map labels. They never enter community catch counts or generate exact pins.
* For a **Coast** pin the nearest tide station within 35 km suggests a state, with an approximate Florida coast split. Verify the region selector, especially near borders or the Keys. The selected survey context goes into AI answers. Freshwater questions do not get MRIP estimates.
* [noaa.py](noaa.py) refreshes the latest final and newer preliminary [MRIP estimate files](https://apps-st.fisheries.noaa.gov/st1/recreational/MRIP_Estimate_Data/CSV/). It uses only level 3 state/subregion totals, all fishing modes combined, flagged YES for total catch precision under NOAA’s [variable definitions](https://apps-st.fisheries.noaa.gov/st1/recreational/MRIP_Estimate_Data/MRIP_Estimate_Variables.xls). Missing rows are unknown. Year-to-date results cannot be compared directly with annual totals. The bundled snapshot is used if the refresh fails.
* [Open-Meteo](https://open-meteo.com/) hourly forecasts, daylight and place search. The site refreshes every 15 minutes when active. Free public API terms cover noncommercial use.
* [USGS water temperature](https://waterdata.usgs.gov/monitoring-location/USGS-07099400/) and [Colorado DWR flow](https://dwr.state.co.us/Tools/StationsLite/ARKPUECO) for the tailwater. Readings expire after six hours. [NOAA](https://tidesandcurrents.noaa.gov/) high and low tide predictions for US coastal pins within 35 km of a station. Nearby stations may describe different channels.
* [CPW trout reports](https://cpw.state.co.us/activities/fishing/fishing-awards-and-records/fish-stocking-report) refresh at deployment and twice weekly. The checked date shows snapshot age. The report date can follow stocking. Missing entries do not prove a fishery was never stocked.
* Two-hour window rankings are heuristics. Density of weeds, snags, depth, fish size and activity are estimates. There is no live lake temperature or ice thickness feed. Check [regulations](https://cpw.state.co.us/fishing), [ice guidance](https://cpw.state.co.us/activities/fishing/learn-fish/ice-fishing), current weather and closures independently. Never use the guide to decide ice is safe.
* Map by [Leaflet](site/vendor/leaflet-license.txt) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Generated river and trout illustrations.

## Offline use

The site installs as an app and keeps its last loaded pages, forecasts, stocking list and map numbers for places without signal. Saved waters keep their last score, and open from the last forecast for that day. Map images need a connection.

## PC version and development

Extract the ZIP and double-click **Start NathFish.cmd** with Python 3 installed, or run `python -m http.server 8765 --bind 127.0.0.1 --directory site`. Open [the local guide](http://127.0.0.1:8765/). It uses the same web files and still requires internet for live services.

The scoring, ice, retrieve and boat rules live in [angler.rt](angler.rt) using [Rattle's Rust dialect](https://github.com/anthropics/rattle/blob/main/rattle/tests/dialect/README.md). [Anthropic's compiler](https://github.com/anthropics/rattle/tree/main/rattle) currently targets x86-64 Linux. This project builds the portable subset with rustc for WebAssembly. The build script substitutes the dialect header and exports functions with the C ABI. It has no AnTT proofs and has not been compiled with the native Rattle compiler. JavaScript handles the UI, APIs and optional companion.

With Node 22+ and a current stable Rust toolchain, rebuild the checked-in browser bundle and scoring engine with the following commands.

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run bundle
node build.mjs
node --test
node stock.mjs
python noaa.py
```

GitHub Pages publishes only `site/` via Actions on pushes to main and on schedule. No provider keys are needed in GitHub. If the CPW refresh fails, the checked-in dated snapshot remains available. A fork needs its own origin in the companion allowlist and its own website link in the launcher.

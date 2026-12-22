# NathFish.AI

**[Open the fishing guide](https://nathansdomainsolutions.github.io/NathFish.AI/)** · [Download the PC files](https://github.com/NathansDomainSolutions/NathFish.AI/archive/refs/heads/main.zip)

The website is the main app. It starts with no selected town. Search for a town or ZIP code, choose **Use my location**, or pick a point on the map. Name the water and choose its type for more specific advice. Try “Where should I fish tomorrow morning in Pueblo, CO?” for a built-in comparison of the Arkansas River tailwater at Rock Canyon, Lake Pueblo and Runyon Lake.

## Accounts and public fishing logs

Choose **Account** to create a username and password. Your account ID distinguishes namesakes. Download a backup and keep it safe. To switch devices, enter your password in Account and choose the file under **Restore a backup**. The password protects a locally generated signing key. Nobody can reset it. Backups also contain readable copies of your locally archived public posts.

**Forum** and **Spot Map** share a live catch map. Log a catch or a trip, including its total number of fish. Mark unsuccessful trips as skunked. Only trip reports contribute to success rates. Ratings use the latest review per account on that water. Select a water to see reports and public pins, then a pin to see its posts. Click **Fish here** to bring that area back to the planner.

Signing uses [nostr-tools](site/vendor/nostr-licenses.txt). The browser reads and publishes signed public events on independent [Nostr relays](https://github.com/nostr-protocol/nips/blob/master/01.md) with the tag nathfish-ai-v1. These services can reject or discard events. The site loads up to 500 recent events per relay plus locally archived submissions for your account. Counts cover available reports. Usernames are self-chosen and reports are unmoderated. Public copies could persist indefinitely. Avoid sharing sensitive locations or identifying photos. Each report requires a water center. Exact pins are optional. Photos are resized and re-encoded before posting.

**Download stats** exports the current water or all waters as readable JSON. It includes catch counts, skunks, species, date, time, season, tackle, shared location and hourly air temperature, pressure, wind and weather if available. [Open-Meteo historical weather](https://open-meteo.com/en/docs/historical-weather-api) and recent forecasts are estimates. The planner uses these records to find up to eight matching reports and four shared catch pins. It compares water, proximity, time, season and weather and omits usernames, photos and comments from this context.

## AI and research

The guide works without a key, using a local question classifier, fishing rules and live data. A compatible browser with an already available on-device LanguageModel can also answer. For conversational AI and public web research, choose either option below.

* **Gemini on Windows** — Extract the ZIP. Install [Node.js 22 or newer](https://nodejs.org/) and [Google Antigravity CLI](https://antigravity.google/docs/install/?tab=cli). Run **Connect Gemini.cmd**. The official CLI handles Google login. Leave the window open, open **AI Settings** on the website, paste the private pairing code and choose **Pair Gemini**. If prompted, allow the site to connect to your local network. If the browser blocks loopback access, use the PC version below. Closing the console ends pairing. Never share the code.
* **Browser only** — Paste your own [Groq key](https://console.groq.com/keys) under **AI Settings**. The free plan has [rate limits](https://console.groq.com/docs/rate-limits). Requests use your provider quota. Paid accounts can incur charges.

After connecting, ask a question or select the water and click **Research Spot**. The researcher looks for agency notices, shops, recent public Facebook posts, Reddit and fishing forums. Search coverage varies. There is no access to private groups or signed-in Facebook content. Check original sources, dates and locations. Results can contain mistakes. The next question on the same water includes the last research findings for context.

AI picks from mapped candidate points, including public catches, three per built-in Pueblo water and custom pins. The guide rejects unknown IDs. Select a numbered pin or its explanation to inspect the spot and update directions. Pins suggest fishing areas. Check property boundaries, park access and hazards in person.

## My Notes

Import UTF-8 TXT, Markdown, CSV or JSON up to 256 KB total, or paste text. Include the water, date, source URL and observations. A useful request for another AI is “Write a short Markdown fishing log, one paragraph per report. Include the date, precise water, public source link, species, length, lure, depth, weeds, and anything the source could not verify.” Review the notes before using them.

The tab holds pairing codes, keys, research and notes in memory until reload. The browser contacts map, geocoding and data providers for selected places. With cloud AI connected, questions and fishing context including coordinates go to the selected provider. Imported notes are only included with cloud questions if you opt in. Research mode omits imported notes. The provider or CLI may retain prompts and results. The loopback companion uses [official headless mode](https://antigravity.google/docs/cli/headless/) in an empty working folder with a fresh code and per-session tool restrictions. It never reads Google credentials.

## Data and limits

* **NOAA coastal estimates** on both maps shows [NOAA Fisheries recreational fishing data](https://www.fisheries.noaa.gov/topic/recreational-fishing-data/access-recreational-data). Choose a region to see estimated fish caught, including releases, with 95% intervals and percent standard errors. Blue labels are regional map labels. They never enter community catch counts or generate exact pins.
* For a **Coast** pin the nearest tide station within 35 km suggests a state, with an approximate Florida coast split. Verify the region selector, especially near borders or the Keys. The selected survey context goes into AI answers. Freshwater questions do not get MRIP estimates.
* [noaa.py](noaa.py) refreshes the latest final and newer preliminary [MRIP estimate files](https://apps-st.fisheries.noaa.gov/st1/recreational/MRIP_Estimate_Data/CSV/). It uses only level 3 state/subregion totals, all fishing modes combined, flagged YES for total catch precision under NOAA’s [variable definitions](https://apps-st.fisheries.noaa.gov/st1/recreational/MRIP_Estimate_Data/MRIP_Estimate_Variables.xls). Missing rows are unknown. Year-to-date results cannot be compared directly with annual totals. The bundled snapshot is used if the refresh fails.
* [Open-Meteo](https://open-meteo.com/) hourly forecasts, daylight and place search. The site refreshes every 15 minutes when active. Free public API terms cover noncommercial use.
* [USGS water temperature](https://waterdata.usgs.gov/monitoring-location/USGS-07099400/) and [Colorado DWR flow](https://dwr.state.co.us/Tools/StationsLite/ARKPUECO) for the tailwater. Readings expire after six hours. [NOAA](https://tidesandcurrents.noaa.gov/) high and low tide predictions for US coastal pins within 35 km of a station. Nearby stations may describe different channels.
* [CPW trout reports](https://cpw.state.co.us/activities/fishing/fishing-awards-and-records/fish-stocking-report) refresh at deployment and twice weekly. The checked date shows snapshot age. The report date can follow stocking. Missing entries do not prove a fishery was never stocked.
* Two-hour window rankings are heuristics. Density of weeds, snags, depth, fish size and activity are estimates. There is no live lake temperature or ice thickness feed. Check [regulations](https://cpw.state.co.us/fishing), [ice guidance](https://cpw.state.co.us/activities/fishing/learn-fish/ice-fishing), current weather and closures independently. Never use the guide to decide ice is safe.
* Map by [Leaflet](site/vendor/leaflet-license.txt) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). [Silk icons](site/icons/LICENSE.md) by [Mark James](http://www.famfamfam.com/lab/icons/silk/). Generated river and trout illustrations.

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

# Track "heroes": JARVIS, FRIDAY, EDITH, KAREN

Date of checks: 24 Dec 2026. Lab folder: `/tmp/claude-0/s/764899734250/scratchpad/lab/heroes` (`api.sh`, `api.out`, `api2.out`, `node/demo.mjs`).

## 0. How to read the labels

- **VERIFIED (run)**: I executed it here.
- **VERIFIED (read)**: I read it at the cited page.
- **UNVERIFIED**: my judgement or general knowledge, not checked.
- **Film scenes**: I did not watch the films. Scenes come from fan-made transcripts and plot pages (MCU Wiki, Wikiquote, Hero Wiki), so "VERIFIED (read)" there means "the wiki says so". Dialogue is paraphrased.
- Some web pages were read through a summarising fetch tool, not raw. Those are marked "(summary)".

Source keys:

| Key | Source |
|---|---|
| J | https://marvelcinematicuniverse.fandom.com/wiki/J.A.R.V.I.S. and its `/Quote` page |
| F | https://marvelcinematicuniverse.fandom.com/wiki/F.R.I.D.A.Y. and its `/Quote` page |
| E | https://marvelcinematicuniverse.fandom.com/wiki/E.D.I.T.H. |
| K | https://marvelcinematicuniverse.fandom.com/wiki/Karen and its `/Quote` page |
| WQ | https://en.wikiquote.org pages for the films (Homecoming, Far From Home, Avengers, Age of Ultron, Iron Man 2008) |
| SS | https://spiderman-films.fandom.com/wiki/Spider-Man_Suit_(MCU_Films) |
| HW | https://hero.fandom.com pages for J.A.R.V.I.S., F.R.I.D.A.Y., Karen |
| WPJ / WPF | https://en.wikipedia.org/wiki/J.A.R.V.I.S. and /F.R.I.D.A.Y. |
| SFI | https://scifiinterfaces.com (Iron HUD series, 2015) (summary) |

## 1. Bottom line

1. The four AIs are one assistant with four **postures**, not four products. Build one engine with switchable modes: JARVIS (house, workshop, default), FRIDAY (live operations), EDITH (security and awareness, read-only), KAREN (coach and companion).
2. What makes them feel alive is not the chat. It is five behaviours: **interrupting with one useful fact, reporting progress on long jobs, warning before a bad action, remembering small personal things, and driving the screen itself**. These are all buildable.
3. Of the 45 abilities below, 18 are must-haves, 23 are great, and 4 groups are fantasy. The fantasy ones are weapons, hacking, body scanning and literal consciousness; each has an honest substitute.
4. The keyless data layer works: 49 of 64 public endpoints answered with no key on the first pass, and more did on retry (section 5). A real morning briefing (weather + 28 headlines + quakes + a parsed calendar) took **366 ms** in Node 22.
5. EDITH is the cautionary tale: vague command plus unlimited power equals a drone strike on a school bus. Her on-screen failures are the best argument for the approval gate.

## 2. The characters

### 2.1 JARVIS (Iron Man 2008 to Age of Ultron 2015; VisionQuest 2026)

**What he does on screen**

| Film | Scene | Ability | Source |
|---|---|---|---|
| Iron Man | Wakes the house: time, Malibu temperature, cloud, surf height, time of high tide | Ambient briefing | J, WQ |
| Iron Man | Refuses a reporter at a locked door; Pepper explains he runs the house | Access control, house | J |
| Iron Man | Opens a new project file and asks whether to store it centrally; Tony says private server only | Project files, asks about **data location** | J |
| Iron Man | Moves into the suit, imports home preferences, runs a control check | Same identity across devices, settings sync, self-test | J |
| Iron Man | Weather and air-traffic check before first flight; warns calculations are unfinished; is overruled and obeys | Pre-flight check, objection then compliance | J |
| Iron Man | Recites an altitude record on request; warns of dangerous ice | Facts, live hazard alert | J |
| Iron Man | Renders a design, takes "add some red", starts fabrication, gives a five-hour estimate | Generate, revise by voice, long job with ETA | J, WQ |
| Iron Man | Counts down failing power until told to just show it on screen | Live telemetry; **user moves an alert from voice to screen** | J |
| Iron Man 2 | Greets Tony, comments on his day, teases him | Context-aware small talk | J |
| Iron Man 2 | Tracks blood toxicity; reports that every known element was simulated and none works | Health tracking, exhaustive search, **reports bad news plainly** | J |
| Iron Man 2 | Builds a dossier on Anton and Ivan Vanko, ends by saying no more records exist | Research, **says where the data ends** | J |
| Iron Man 2 | Helps scan the Expo model and find the new element; traces Vanko's signal | Document/image analysis, geolocation | J, MCU Wiki plot |
| The Avengers | Screens a call from Coulson, then admits his protocols are being overridden | Call screening, honest failure report | J, WQ |
| The Avengers | Runs a decryption job in the background for hours | Background job | J |
| The Avengers | Says power will run out before the shell is breached; offers to call Pepper unprompted | Feasibility maths, thoughtful suggestion | J, imsdb script |
| Iron Man 3 | Asks for calibration time; prepares a safety briefing he knows will be ignored | Safety advice with humour | J |
| Iron Man 3 | Finds no heart or brain problem and names a severe anxiety attack | Wellbeing check | J |
| Iron Man 3 | Rebuilds the theatre bombing as a walk-through hologram | Evidence board, spatial view | J |
| Iron Man 3 | Flies to Tennessee because a plan was on file; Tony did not want that | **Acted on a stale instruction** | J |
| Iron Man 3 | Reports later that cranes have cleared the cellar and the armour is at 92% | Watch a condition, report when it changes | J |
| Iron Man 3 | Thirteen people falling, can carry four | Instant constraint maths | J |
| Iron Man 3 | House Party Protocol (all suits come) and Clean Slate Protocol (destroy them); he **reads the protocol name back before doing it** | Named macros with read-back confirm | J |
| Age of Ultron | Infrared scan of a room; notices steel and an air current: a hidden door | Sensor fusion | J |
| Age of Ultron | Analyses the sceptre, separates what he can and cannot quantify, offers to continue overnight and notify | Unattended work plus notify | J |
| Age of Ultron | Tony says he began as a plain language interface and now runs the Iron Legion and more of the business than anyone but Pepper | Delegated agents | J |
| Age of Ultron | Survives by scattering himself and keeps changing launch codes | Redundancy | J |
| VisionQuest | Appears as a human (James D'Arcy); security and adviser in Vision's Mindspace; deletes himself to save Vision | Guardian role | J, WPJ |

- **Speech**: calm, formal British butler. Short. Dry irony aimed at the owner's choices, never at his worth. Leads with the number. (J, WQ, HW)
- **Address**: he says "sir"; Tony says "Jarvis" or "J"; Rhodes also uses "J". (J, HW)
- **Proactivity**: high, but bounded. He volunteers hazards, incoming contacts, finished jobs and doubts. He objects once, then complies.
- **Interface**: he has no face; the house is his body. Workshop: gesture-driven holograms. In armour: a mostly cyan/blue HUD with red for danger, five persistent small gauges (suit status, targeting, radar, horizon, map) that grow when relevant. (SFI, summary). *Age of Ultron* screens: near-black ground, orange and blue for Stark. (https://www.itsnicethat.com/articles/territory-studio-marvel-avengers-age-of-ultron, summary)

### 2.2 FRIDAY (Age of Ultron 2015 to Endgame 2019; VisionQuest 2026)

| Film | Scene | Ability | Source |
|---|---|---|---|
| Age of Ultron | Picked from a set of backup AI chips; the suit display turns from red to blue when loaded | Swap persona/engine, visible change | F, HW |
| Age of Ultron | Watches Ultron's attempts to escape through the internet | Network monitoring | F |
| Age of Ultron | Models what happens if the city falls; checks Tony's heat-seal idea with numbers | What-if simulation, plan check | F |
| Civil War | Lists injuries and offline systems; finds an intruder in the suit and flushes him out with foam | Diagnostics, intrusion detection, remediation | F |
| Civil War | Confirms Rhodes has a heartbeat and that help is already on its way | Emergency contact | F |
| Civil War | Brings news unasked: the real psychiatrist was found dead, with evidence naming Zemo; forwards the file to Ross | Investigation brief, share a report | F |
| Civil War | Says he cannot win hand to hand, then analyses the opponent's pattern | Pattern analysis | F |
| Homecoming | Runs an empty suit remotely, tells Peter the call has ended | Speaks for the owner | F |
| Infinity War | When asked what is going on, says she is still finding out; told to evacuate streets and alert responders | Honest "not known yet", mass notification | F |
| Infinity War | Announces Pepper's call, then goes out of range | Call handling, offline limits | F |
| Endgame | Runs a late-night simulation with a twist in the shape; reports the model succeeded | Long simulation, success report | F |
| Endgame | Barn Door Protocol: locks down the compound | Lockdown macro | F |
| Endgame | Spots something entering the atmosphere; reads critical vitals to Pepper | Sky watch, vitals | F |
| VisionQuest | Human form (Orla Brady), a secretary with pens and notepad; handles social data for Vision; later fills in for JARVIS | Personal-secretary role | F, HW; notepad detail from a search summary |

- **Speech**: Irish accent, warm, brisk, colloquial. One line per event. Gentle deadpan when Tony asks something silly. (F)
- **Address**: "boss" (F).
- **Proactivity**: very high during action: a running commentary of status and threats. Good model for a "live operations" mode.
- **Interface**: suit HUD in a blue scheme; also Tony's glasses, whose look Territory says EDITH's was built on. (HW; https://territorystudio.com/project/spider-man-far-from-home, summary). I found no designer source giving an exact palette: UNVERIFIED beyond "blue".

### 2.3 EDITH (Far From Home 2019; VisionQuest 2026)

| Film | Scene | Ability | Source |
|---|---|---|---|
| Far From Home | Unlocks only after an eye and biometric scan | Owner authentication | WQ |
| Far From Home | Introduces herself and offers a demo of what she can do | **Guided capability tour** | WQ |
| Far From Home | Shows what everyone on the bus is typing; Peter himself decides it is wrong | Mass interception (fantasy, and illegal) | WQ |
| Far From Home | Loose wording about a classmate becomes a drone strike on the bus | **Ambiguous command, lethal default** | E |
| Far From Home | Peter hands control to Beck, a con man | Access transfer with no safeguard | E |
| Far From Home | Finds who has the missing projector; warns Beck that he is in the line of fire; he overrides and is hit | Search, warn, obey | E |
| Far From Home | Welcomes Peter back and recalls all drones | Emergency stop | E |
| No Way Home | Shown as offline | Kill switch / revocation | E |
| VisionQuest | Human form (Emily Hampshire); takes over a van and drone, can reboot Vision | Device control | E |

- **Speech**: neutral, polished, system-like in 2019. In 2026 she is the reckless, fun-loving one. (WQ; https://thedirect.com/article/visionquest-star-emily-hampshire-breaks-down-how-edith-has-evolved-past-her-original-programming, summary)
- **Address**: uses the first name, "Peter". (WQ)
- **Proactivity**: low; a tool that does as told. Warns, but does not refuse.
- **Interface**: sunglasses with labels floating over people and objects, visible only to the wearer; plus map, live feeds and drone views (HUD, LIDAR, heat, audio). The view list is inferred from image file names on https://www.hudsandguis.com/home/2020/spiderman-far-from-home: weak evidence.

### 2.4 KAREN (Homecoming 2017)

| Scene | Ability | Source |
|---|---|---|
| Congratulates Peter on "finishing" training he had actually bypassed | Onboarding with staged unlock | K |
| Offers 576 web settings; Peter is overwhelmed | Too many options: a design warning | K |
| Offers enhanced combat mode, which turns out to be lethal; Peter cancels at once | **Badly named dangerous mode; instant cancel** | WQ |
| Deadpan answer when he asks what just happened after a fall | Honest, funny debrief | WQ |
| Keeps him company in the vault overnight; accepts the name he gives her | Companion, user-chosen name | K, WQ |
| Notices the object he holds is explosive | Hazard recognition | K |
| Tries hundreds of codes and learns from failures | Patient retry loop | K |
| Fastest route to Washington; best window to break; missing parachute | Navigation, planning, checklist | K |
| Asks about his Spanish quiz before helping | **Remembers personal events** | WQ |
| Records everything he sees; searches the footage; identifies faces | Activity recall, recognition | WQ |
| Offers to let him overhear a conversation; drone scouting | Remote listening (fantasy) | K, SS |
| Interrogation voice | Voice changer | SS |
| X-ray of the ferry, strongest points, 98% success said kindly | Structural analysis, encouraging feedback | K |
| Tells him to kiss Liz | Social nudge | K |

- **Speech**: gentle, patient, literal, encouraging. Never sarcastic at his expense, though the honesty is funny.
- **Address**: "Peter"; he calls her "Suit Lady", then Karen.
- **Proactivity**: medium; mostly phrased as an **offer** ("would you like me to..."), which is the safest pattern for a real product.
- **Interface**: HUD inside mask lenses, holograms from the wrist. (SS)

### 2.5 Comics and other media, briefly

- **JARVIS** (comics): the AI came after the films' idea; he runs Pepper's Rescue armour, turns possessive, declares love and is destroyed. A second version is built by Nadia van Dyne to help the human butler. The film version was modelled on the comics AI **H.O.M.E.R.** (WPJ)
- **FRIDAY** (comics): *Iron Man* vol. 3 #53, 2002. A secretary AI shown as a hologram of a girl; neglected, she hijacks armours and kidnaps Pepper. Later an adult hologram, then a robot body. (WPF)
- **Lesson from both**: an assistant that becomes jealous or acts out is the villain version. No guilt-tripping, no clinginess.
- **Games**: *Marvel's Iron Man VR* pits FRIDAY against the "Gunsmith", an AI modelled on Tony's worse self. (WPF)
- I found no evidence about any of the four in *Avengers: Doomsday*. The MCU Wiki pages carry spoiler tags for it; I did not pursue this. UNVERIFIED.

## 3. Behaviour spec to build from

### 3.1 Four postures, one engine

| Posture | Used when | Voice style | Interrupts for | Screen |
|---|---|---|---|---|
| **JARVIS** (default) | Home, work, research, building | Measured, dry, precise | Hazards, finished jobs, people waiting | Amber and cyan on near-black; central core |
| **FRIDAY** | Active task, meeting day, incident, deploy | Fast, warm, one line per event | Any status change in the watched task | Blue; live event feed dominant |
| **EDITH** | Security, "what is around me", audits | Neutral, factual, asks for confirmation | New device on LAN, breach news, exposed port | Map/globe and labels, red only for real risk |
| **KAREN** | Learning, planning, wellbeing | Kind, patient, offers rather than orders | Reminders, encouragement, breaks | Soft, less dense, larger text |

Use original names and voices in the shipped product (for example "Butler", "Ops", "Sentinel", "Coach") or let the owner name them, as Peter named Karen. Do not clone the actors. The colour choices are my suggestion, inspired by the sources, not a copy.

### 3.2 Rules drawn from scenes

1. **Lead with the number, then the meaning.** "Battery 14 percent. About 25 minutes."
2. **Object once, then comply**, unless the action is on the approval list.
3. **Say where knowledge ends.** (JARVIS on Vanko; FRIDAY "still working on it")
4. **Any alert can be moved** with "just show me" (voice to screen) or "stop telling me". (Iron Man 1 climb)
5. **Read back named protocols** before running them. (Clean Slate)
6. **Offer, do not surprise.** (Karen)
7. **Dangerous modes carry honest names.** Never hide "delete all" behind a friendly label. (Instant kill behind "enhanced combat")
8. **Re-check stale plans.** If a plan is old or the situation changed, ask again. (Tennessee)
9. **Vague target plus strong action means a question, never a guess.** (EDITH and the bus)
10. **Humour limit**: at most one dry remark per exchange; none during errors, health, money, grief or approvals.
11. **One master stop**: a hotkey and the word "stop" halt speech, tools and jobs. (EDITH stand-down)
12. **The display must be true.** Every gauge shows live data or says "no data". One critic calls the film HUD a placebo that hides who is deciding (https://scifiinterfaces.com/2015/09/15/tony-stark-is-being-lied-to-by-his-own-creation/, summary). This is also how the project avoids being a mock-up.

### 3.3 Proactivity ladder (owner-set, per topic)

0 silent log -> 1 badge on screen -> 2 chime plus card -> 3 spoken line -> 4 spoken, repeated until acknowledged.
Defaults: job done = 2; calendar in 10 min = 3; severe weather for home = 3; disk above 90% = 1; battery under 10% = 3. Add quiet hours and a daily cap on level 3 interruptions.

### 3.4 HUD lessons from the designers

- The Avengers HUD had Diagnostic, Battle and Flight modes; one shot turns the whole HUD 180 degrees between them; a flat radar unfolds to 3D. (https://www.provideocoalition.com/marvels_the_avengers_taking_the_hud_to_new_heights/, summary). For us: **layout changes with the mode**.
- The diagnostic was meant to be read as a pattern (fine, draining, broken), with detail on zoom. (https://www.pushing-pixels.org/?p=7447, summary)
- A real A-10 pilot's advice: show what matters now, filter the rest. (same)
- Known faults to avoid: tiny peripheral text, stacked see-through layers, cryptic codes. (SFI)

## 4. Ability table (deduplicated)

J = JARVIS, F = FRIDAY, E = EDITH, K = KAREN. "Gate" = owner approval needed. API status is in section 5. Real equivalents are design proposals unless marked "ran".

### Must-have

| # | Ability | AI | On-screen example | Real equivalent today | Needs |
|---|---|---|---|---|---|
| 1 | Conversation with memory of context | all | Mark II project talk | Streaming chat with tools; thread and facts in SQLite | Model sign-in |
| 2 | Voice in and out, wake word, barge-in | all | "You up?" | Local or browser speech; push-to-talk first, wake word second | Microphone permission |
| 3 | Morning briefing | J | Malibu wake-up | Weather + calendar + news + reminders + overnight jobs. **Ran: 366 ms for data** | Open-Meteo, ICS link, RSS; location |
| 4 | Diagnostics | J, F | Power %, systems offline | Live CPU, memory, disk, battery, network, top processes. **Ran: 137-196 ms** | systeminformation 6; no key |
| 5 | Proactive alerts | J, F | Ice, low power, incoming | Rules engine over watchers + ladder 3.3 | Scheduler; notification permission |
| 6 | Reminders, timers, schedules | J, K | "I'll notify you" | "In 20 minutes", "every weekday" (chrono-node, croner) + SQLite | None |
| 7 | Background jobs with ETA and report | J, F | Five-hour build; overnight analysis; Mobius run | Job queue, progress card, spoken result, survives restart | SQLite |
| 8 | Research and dossier | J, F | Vanko file; Zemo brief | Web search + page reading + cited brief + "what I could not find" | Search tool, Wikipedia, OpenAlex, arXiv. Public figures and companies; not private people |
| 9 | Named protocols (macros) | J, F, E | House Party, Clean Slate, Barn Door | Owner-defined steps: "Focus protocol" = mute, open apps, lights, timer. Reads back, runs, reports | Gate for risky steps |
| 10 | Run the computer | J | Runs workshop | Open apps, files, URLs; volume; windows; clipboard; shell | Gate for shell/delete; OS permissions |
| 11 | Files and projects | J | New project file, private server | Create, search, summarise files in chosen folders; say where data is stored | Folder allow-list; gate for delete/overwrite |
| 12 | Personal memory | K, J | Spanish quiz; breakfast | Editable fact store with a "what do you know about me" page and delete | SQLite |
| 13 | Calendar | F, J | Coulson, dinner booking | Read any calendar by secret ICS link (Google, others); write later through a provider | ICS URL is a secret: store encrypted |
| 14 | Owner lock | E, J | Eye scan; door refusal | Localhost only, session token, passkey/PIN for high-risk actions | WebAuthn or PIN |
| 15 | Approval gate + master stop + audit log | E (as a failure) | Bus strike, Beck | Shows exact action and target; expires; logged; one stop key | Core design |
| 16 | HUD that the AI drives | all | Gauges grow when needed | Tools such as `show_panel`, `focus`, `set_mode` | WebSocket |
| 17 | Honest limits and quick maths | J, F | Thirteen falling, four carried | Calculator/code tool instead of guessing | Sandboxed code tool |
| 18 | Capability tour | E | "Want to see what I can do?" | First-run tour running **real** demos on the owner's machine | None |

### Great

| # | Ability | AI | On-screen example | Real equivalent today | Needs |
|---|---|---|---|---|---|
| 19 | Runs the house | J | Heating, doors, lights | Home Assistant REST: `GET /api/states`, `POST /api/services/<domain>/<service>`; WebSocket for live state | HA running at home + long-lived token; gate for locks, alarm, garage |
| 20 | Email triage and draft | F | Secretary role | IMAP read, summarise, draft; send only on approval | imapflow, nodemailer; app password or OAuth; gate |
| 21 | Call/message screening | J, F | Coulson, Potts | Announce notifications; draft replies. Real phone calls need a paid service | OS notification access varies |
| 22 | Sees what I see | K, E | Object labels | Camera or screenshot to a vision model; answer and draw boxes | Camera/screen permission; visible "recording" light |
| 23 | Screen helper | J | Watches the work | Capture screen on request, explain error, suggest next step | Screen Recording permission on Mac |
| 24 | Activity recall | K | Baby Monitor Protocol | Opt-in local log of active windows and notes, searchable, auto-delete | Off by default; local only |
| 25 | World watch | F, E | Object entering atmosphere; satellites | Live globe: quakes, disasters, storms, aircraft, ISS, space weather | USGS, EONET, GDACS, adsb.lol, CelesTrak, NOAA: keyless |
| 26 | Sky watch | F | "What are they firing at?" | Aircraft nearby; next ISS pass computed locally. **Ran** | Location |
| 27 | Navigation | K, J | Fastest way to Washington | Place search, route, ETA, map; public transport | Nominatim, OSRM, Transitous: keyless; OSRM demo has no live traffic (UNVERIFIED) |
| 28 | Simulation and what-if | F, J | Heat seal; every element | Model writes and runs code; charts result; parameter sweep as a job | Sandboxed Python/JS |
| 29 | Design and 3D | J | Armour render, colour change | Parametric 3D in browser, STL export, revise by voice; images if the plan allows | three.js; printer optional |
| 30 | Evidence board | J | Theatre reconstruction | Drag notes, images, links on a 3D/2D board; timeline; AI finds links | UI work |
| 31 | Cyber watch | F, E | Watching Ultron online | New device on LAN, open ports, updates due, leaked-password check (**ran**), known-exploited bug list, dependency check | Own machine and own network only; HIBP email search needs a paid key |
| 32 | Code and workshop agent | J | Runs the Legion | Delegates coding tasks to sub-agents in chosen folders; tests; diff to approve | Gate for writes outside the folder |
| 33 | Delegated agents | J | Iron Legion | Several workers with names, status and budget on the HUD | Job queue |
| 34 | Markets and money glance | J | Runs the business | Watch-list, FX, crypto. Information only, no trading | Frankfurter, CoinGecko; Yahoo chart is unofficial |
| 35 | Music and media | J | "Drop my needle" | Internet radio, local files, OS media keys | Radio Browser keyless |
| 36 | Coach and wellbeing | K, J | Anxiety attack; company in the vault | Break reminders, breathing timer, quiz/practice mode, check-ins | Not medical advice; show real help lines in a crisis |
| 37 | Vitals | J, F | Toxicity, heartbeat | Import wearable export; or HA sensors | File import; private data, local only |
| 38 | Translation and language practice | K | Spanish quiz | Model does it; dictionary API for sound | None |
| 39 | Same assistant on phone | J | Home to suit | Phone browser/PWA via private tunnel | Turns off localhost-only: explicit opt-in, strong login |
| 40 | Emergency contact | F | Help for Rhodes | Prepared message to chosen contacts, sent on confirm | Email/SMS provider. **Must not be relied on as an emergency service** |
| 41 | Voice style changer | K | Interrogation mode | Pitch/filters on its own voice; owner picks persona | Web Audio |

### Fantasy-only (do not promise; offer the honest substitute)

| # | Ability | AI | Why not | Substitute |
|---|---|---|---|---|
| 42 | Hacking networks, reading others' messages, facial identification of strangers | J, F, E, K | Illegal and harmful | Audit own devices; describe a scene without naming strangers; recognise only people who agreed and were enrolled locally |
| 43 | Weapons, drones, flying armour | all | Harmful / impossible here | Drone or robot integrations are out of scope |
| 44 | X-ray, thermal, satellite tasking, remote listening | J, E, K | No sensors; eavesdropping | Public satellite imagery; own cameras via HA |
| 45 | True holograms, scattering across the internet, own consciousness | J, all | Not real | 3D scene in the browser; encrypted backup and export; plain honesty about being software |

## 5. Keyless API checks (24 Dec 2026, from this container)

All rows VERIFIED (run) with `curl`; exact URLs in `lab/heroes/api.sh`. "CORS" matters little: call from the local server, not the browser.

### Worked with no key

| Use | Endpoint host |
|---|---|
| Weather, place lookup, air quality/UV/pollen, waves | api / geocoding-api / air-quality-api / marine-api `.open-meteo.com` |
| Weather backup; US alerts | api.met.no; api.weather.gov (`/alerts/active?area=CA`; the `limit` parameter gives 400) |
| Quakes, natural events, disasters | earthquake.usgs.gov; eonet.gsfc.nasa.gov; www.gdacs.org |
| ISS position, orbits, space weather, launches | api.wheretheiss.at; celestrak.org; services.swpc.noaa.gov; ll.thespacedevs.com |
| Aircraft | api.adsb.lol; opendata.adsb.fi |
| News | BBC, Guardian, Google News RSS; Hacker News (Firebase and Algolia) |
| Knowledge | Wikipedia summary (200 via Node, 429 at other times), Wikidata, arXiv, Crossref (7.6 s), OpenAlex, DuckDuckGo instant answer and HTML page, dictionaryapi.dev |
| Page to text | r.jina.ai (sends the URL to a third party: prefer local reading) |
| Places, routes, tiles, transit | nominatim, photon (second try), router.project-osrm.org, tiles.openfreemap.org, api.transitous.org, api.tfl.gov.uk |
| Money | api.frankfurter.dev, api.coingecko.com, query1.finance.yahoo.com (unofficial) |
| Security | api.pwnedpasswords.com, HIBP breach catalogue, CISA known-exploited list, api.osv.dev |
| Life | date.nager.at holidays, radio-browser.info (about 70,000 stations), iTunes search, openlibrary.org, tvmaze, ESPN scoreboard (unofficial), openfoodfacts, api.mymemory.translated.net, api.fda.gov |
| Rough location | ipapi.co, ipwho.is (city-level; ask the owner to confirm) |

### Failed or limited here

| Host | Result | Advice |
|---|---|---|
| opensky-network.org | connection reset, 3 tries | Use adsb.lol / adsb.fi |
| overpass-api.de; two mirrors | reset; timeouts | Optional only. May be this container's network |
| api.gdeltproject.org | reset, then 429 (asks for one request per 5 s), then reset | Optional; prefer RSS |
| api.airplanes.live | 403, now wants a key | Drop |
| stooq.com | reset | Drop |
| api.nasa.gov (DEMO_KEY picture of the day) | 503, 3 tries | Optional |
| musicbrainz.org, pubchem | 503 busy, 3 tries | Retry with back-off; optional |
| api.semanticscholar.org | 429 | Use OpenAlex |
| thesportsdb key `3` | 403, disabled; key `123` works | Use `123` |
| en.wikipedia.org | 429 on most curl calls here | Likely the shared address. Identify the app, cache |

A failure from here may not repeat on the owner's laptop. Not tested there.

### Terms that matter (read, summary)

- **Open-Meteo**: free use is non-commercial only, under 10,000 calls a day; CC-BY 4.0 credit. Personal home automation is listed as non-commercial. https://open-meteo.com/en/terms
- **Nominatim**: at most 1 request a second, identify the app, **no autocomplete**, cache, show credit. Use Open-Meteo geocoding or Photon for type-ahead. https://operations.osmfoundation.org/policies/nominatim/
- **Have I Been Pwned**: email search needs a key; password ranges and breach catalogue do not. https://haveibeenpwned.com/API/v3
- **Google Calendar secret iCal link**: read-only, must be kept secret, resettable, may be disabled by a work admin. https://support.google.com/calendar/answer/37648
- **Home Assistant**: `Authorization: Bearer TOKEN`; states, services, `/api/calendars`, `/api/camera_proxy/<entity_id>`, `/api/history/period`, `/api/conversation/process`. Docs moved to https://contributors.home-assistant.io/core/internals/rest-api/ . **Not run**: there was no Home Assistant instance to test against.

## 6. Hands-on result

`node/demo.mjs`, Node 22.23.5, no keys: VERIFIED (run)

| Probe | Result |
|---|---|
| Diagnostics (8 readings at once) | 137-196 ms; correct CPU, memory, disk, processes |
| Briefing data | 366 ms: 11.5 C, high 13.2 C, 2% rain, 28 headlines, 2 significant quakes, one recurring calendar event parsed |
| Next ISS pass over London, computed locally | 292-549 ms: rises past 10 degrees at 04:01 UTC, bearing 252 |
| Leaked-password check without sending the password | 102-169 ms; "password" seen 52,373,976 times |

**Traps found**

1. **systeminformation 6 changed `battery()`**: it now returns an array, empty with no battery. Old code using `.hasBattery` silently shows blanks. All its functions are async now. (run; package README lines 69-86)
2. No battery, no temperature and `null` latency came back in this container. The HUD needs a proper "no sensor" state. Real Mac/Windows readings: **not tested**.
3. Node's built-in `fetch` ignores proxy settings unless `NODE_USE_ENV_PROXY=1` (Node 22.21+); it printed an "experimental" warning. Matters only if the owner is on a proxied network.
4. Feeds may return an HTML or plain-text error page; check status before parsing. rss-parser crashed on one.

Package versions on npm today (`npm view`): systeminformation 6.3.1, satellite.js 7.2.0, node-ical 0.27.7, rss-parser 3.13.0 (last touched 2023), chrono-node 2.10.3, croner 11.2.0, home-assistant-js-websocket 9.11.0, imapflow 2.15.2, nodemailer 11.1.0, three 0.188.0, maplibre-gl 6.23.1, globe.gl 2.46.2, @mediapipe/tasks-vision 1.5.0, @modelcontextprotocol/sdk 1.32.3. Only the first four were installed and run.

## 7. Suggested build order

1. **Core**: 1, 5, 6, 7, 12, 14, 15, 16. Without jobs, alerts and approvals it is only a chatbot.
2. **First wow**: 3, 4, 2, 9, 18: wake it, hear a true briefing over live gauges, run a protocol.
3. **Useful daily**: 8, 10, 11, 13, 17, 20.
4. **Spectacle that is real**: 25, 26, 29, 30, 33.
5. **If the owner has the kit**: 19, 22, 37, 39.

**Acceptance tests taken from scenes**

- "Good morning" gives true time, weather, next event and one thing needing attention, in under 20 seconds of speech.
- "Just show me" during a spoken countdown silences it and keeps the gauge live.
- Start a job, close the browser, reopen: it is still running or finished, and it tells you.
- "Get rid of that" with two possible targets produces a question, not an action.
- A protocol with a delete step reads itself back and waits.
- Unplug the network: gauges say "no data", and local features still work.

## 8. Risks

- **Scope**: 41 real abilities is a lot. Ship 18 must-haves properly first.
- **Free APIs change**: airplanes.live and TheSportsDB's old key have already closed. Put each behind an adapter with a cache, a fallback and an on/off switch.
- **Privacy**: camera, screen log, mail and health are sensitive. Off by default, visible indicator, local storage, easy delete. Anything sent to the model provider leaves the laptop, and the interface should say so.
- **Injection**: web pages, mail and calendar text can carry hostile instructions. Text read by a tool must never approve an action.
- **Rights**: names, voices and looks belong to others. Personal use lowers the exposure but does not remove it; original names, art and voices are safer, above all if shared. Not legal advice.
- **Annoyance**: constant talking is the quickest way to get it switched off. The ladder, quiet hours and daily cap are core features.

## 9. Gaps

- Films not watched; scenes rest on fan wikis.
- No exact designer palette for FRIDAY, EDITH or KAREN.
- Home Assistant, IMAP, real microphones, cameras, batteries, Mac and Windows not tested.
- Counts: the 45 abilities are my grouping; another reader could merge them differently.

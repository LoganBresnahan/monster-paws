# ADR-0015: Animal pages — browse and detail, visibility, and display content as its own layer

## Context
Roadmap item 3: public pages rendering real shelters' animals — the demo
and the v1 supply side in one build (DIRECTION §growth). The corpus is
ready: ~64k canonical `animals` with per-field provenance (ADR-0013),
per-source presence on `animal_identities` (ADR-0014), and a daily poll.
Two permissions now govern what a page may show (ADR-0006 as amended
2026-08-25): `aggregator-display`, held by the RescueGroups key, licenses
listing photos and descriptions of RG-sourced animals; a shelter's
`display` grant licenses scraped prose and photos. Neither is a fact about
the animal, and the trust merge must never treat them as one.

Three things the pages must be honest about, from DIRECTION's growth
risks: the data is aggregated and refreshed daily, not live; unverified
shelters get a smaller promise than verified ones; and a shelter that
never heard of us must be able to see itself, claim itself, or opt out.

## Decision
1. **Two routes, server-rendered, ISR.** `/animals` (browse) and
   `/animals/[id]` (detail), both React Server Components reading Postgres
   directly — no client store, no API layer between page and DB (CLAUDE.md
   Stack). `revalidate` is **one hour**: the feed changes once a day, so
   a page is at most an hour behind a poll that is itself a day behind the
   shelter. On-demand revalidation from the worker (a signed call to an
   app route after each poll) is deferred until the hour shows.
2. **One visibility predicate, used everywhere.** An animal is visible
   iff `animals.status = 'available'`, it has at least one identity with
   `disappeared_at IS NULL`, and that identity's `last_seen_at` is within
   **8 days** (the weekly refresh minimum plus one). It lives in one query
   helper (`visibleAnimals`), and browse, detail, sitemap and any future
   feed call it — a page that assembles its own predicate is the way a
   just-adopted dog reaches a donor. A detail URL for a non-visible animal
   returns 404, never a stale card.
3. **Display content is a separate layer, keyed by source, never merged.**
   A new derived table `animal_display (animal_id, source, description,
   photo_urls[], listing_org, tracker_url, fetched_at)` holds what a
   normalizer promotes as *expression* — one row per (animal, source),
   upserted by stage 4 alongside the facts. `AnimalClaims` stays facts
   only; the `Normalizer` contract gains an optional `display` output.
   The page picks the display row whose source is **licensed**:
   `rescuegroups` under `aggregator-display`, `scrape:<slug>` under that
   shelter's `display` grant (`hasGrant`), nothing otherwise. Photos are
   **URLs, hotlinked** — for RG, the CDN URL with `?width=500` — never
   fetched into R2 (ADR-0006 amendment §1); `animals.photo_keys` remains
   for R2 keys we hold rights to and is unused by this ADR.
4. **The RescueGroups normalizer promotes**: `descriptionText` (verbatim —
   it is the shelter's words and is rendered as a quotation, never edited),
   picture URLs in the order RG lists them, the org name/city/state/postal
   (facts, into `AnimalClaims` — location is what makes browse "near you"),
   and `trackerimageUrl`. All of it purges with the `rescuegroups` set.
5. **Copy and framing rules**, checked by e2e, not left to taste:
   - Every detail page renders the **Pet Adoption Tracker** image for an
     RG-sourced animal (API terms; ADR-0006 decision 2) and links back to
     the listing organization by name.
   - A **"last updated" line** shows the identity's `last_seen_at`
     honestly; copy never says "available now".
   - An unverified shelter's animal says what a donation does ("goes to
     Shelter X") and promises **no updates**; the verified-tier promise
     appears only when a shelter is verified (item 7). No bait-and-switch.
   - A **"Not affiliated — this is your shelter? Claim it or remove your
     listings"** line on every RG-sourced detail page, with a contact
     route. Instant opt-out is DIRECTION's mitigation, not a nicety.
   - No rarity, no scarcity, no countdowns (bright lines); browse default
     sort is **longest-listed first** — the inversion DIRECTION asks for —
     with species and state as the v1 filters. Distance sort ("near me")
     waits on a postal-code geocode and is a revisit trigger.
6. **No donation surface in this ADR.** The detail page ends at the
   animal and its shelter; the sponsor button is item 4's, because it
   needs the shelter's EIN and the Every.org flow. A page with a dead
   button is worse than a page without one.
7. **Design in code with the brand tokens** (Tailwind 4, the cuddly
   palette, wordmark), server components only — no Zustand yet, since
   nothing here is interactive client state. The first client island
   arrives with item 4 and brings the dependency ADR.

## Consequences
- `animal_display` is one more derived, purgeable table; a revoked RG key
  empties it for that source on purge and pages fall back to facts.
- The page never reads `raw_payloads`: everything it renders was promoted
  through a normalizer, so replay repairs pages too.
- Browse over 64k rows needs indexes on `animals(species)`,
  `animals(shelter_external_id)`, `animal_identities(disappeared_at,
  last_seen_at)`, and a location column set on `animals` (city, state,
  postal — facts with provenance like any other).
- Tracker pixel on every RG detail page means RG sees our page views; that
  is the deal we declared.
- The three flows this adds are drawn in `doc/flows.md` § Animal page
  render.

## Alternatives
- **Client-fetched pages / API routes.** Rejected: server components read
  the DB with less machinery and better cache behaviour; there is no
  client state to justify it.
- **Merge description/photos into `AnimalClaims` as fields.** Rejected: a
  description would then compete in `resolveClaim` as if it were a breed,
  and provenance would claim it is a fact. Expression and facts are
  different objects with different licenses.
- **Copy photos to R2 for reliability.** Rejected: "temporary use and
  display" plus purge-on-termination; hotlinking is the license-shaped
  choice. If RG's CDN proves unreliable, that is a revisit trigger, not a
  quiet change.
- **Show non-visible animals with an "adopted" badge.** Rejected for v1:
  a page for an animal we can no longer vouch for is the stale-data risk
  itself. The adopted moment belongs to a sponsor's collection (item 4+),
  not to public browse.
- **Distance sort now.** Rejected: needs geocoding and a location index;
  state + species gets a local demo done.

## Revisit triggers
- The hour of staleness is visible to a user (an adopted animal browsable
  the morning after) — wire on-demand revalidation from the worker.
- A shelter uses the claim/opt-out line — the registry needs a per-org
  exclusion that overrides `aggregator-display`.
- RG CDN hotlinks fail or get blocked — the storage question reopens
  under the terms, not by copying quietly.
- A second licensed display source for one animal (item 10 merge) — decide
  precedence between display rows (shelter's own over aggregator's).
- Browse needs "near me" — geocode postal codes, add the index, revisit
  the default sort.

## Amendment (2026-09-03): browse pages by keyset cursor, and the sort's name is never rendered

Prompted by starting phase 3 of the build plan. Decision 5 named browse's
default sort and its two filters but was silent on how 64k rows are paged —
and on inspection the sort column means less than its name says. Two
decisions.

### 1. Keyset cursor, forward-only — not offset

`/animals?after=<created_at>,<id>`, resolving to
`where (created_at, id) > ($1, $2) order by created_at asc, id asc limit 24`.
The cursor is the sort key of the last row on the page, so a URL names a
**row**, not a position.

Offset is rejected on the same ground decision 2 rejects a per-page
predicate. The visible set does not just grow: every poll adopts animals out
of it (ADR-0014), so rows vanish from the middle and everything after shifts
up. Under `offset`, an animal crossing a page boundary between two clicks is
skipped silently and no test can see it — the just-adopted-dog failure one
layer up from `visibleAnimals`. A keyset window cannot skip or repeat, and a
shared link still means the same thing after the next poll.

The `id` is not decoration. `created_at` is not unique — the 2026-08-25
backfill wrote 64k rows in one run — and a cursor without a unique tiebreaker
straddles a tie group, which is exactly the skip-or-repeat this decision buys
off.

Accepted costs, so they are not re-litigated as bugs: no page numbers, no
"showing 49–72 of 3,104" (a total needs a second count over the same
predicate), and **Back is browser history** — there is no `?before=` in v1.
Adding one later is a reverse-ordered query, not a redesign.

`animals_status_created_idx` is `(status, created_at)`; the row comparison
wants `id` in the index as well. EXPLAIN against a corpus of real size before
adding the column, as the phase-2 index carry-in did — an index changed on a
guess is how that carry-in started.

### 2. Two dates are promoted: `listedAt` and `sourceUpdatedAt`

Decision 4 promotes neither, so `animals.created_at` — when our own INSERT ran
— was standing in for a listing date. For the 64k backfill that column is
2026-08-25 on every row: it orders browse by RescueGroups' pagination and calls
the result "longest-listed". Two RG fields fix it, and both are needed, because
either one alone is worse than neither.

- `attributes.createdDate` → **`listedAt`**, a claim on `animals` — merged with
  provenance like any other fact (ADR-0013). It is what the default sort orders
  by and what the browse index is built around.
- `attributes.updatedDate` → **`sourceUpdatedAt`**, a column on
  `animal_identities`, **never** a merged claim. It is per-source by nature —
  how recently *that* source touched *its* record — which is the shape of
  `last_seen_at` sitting beside it, and decision 3 needs all three conditions
  satisfied by one identity row.

Measured against the live feed before deciding (600 records over 60 randomly
chosen pages, 2026-09-03; an earlier six-page sample was six clusters rather
than 600 draws, because a page of this feed is internally homogeneous —
re-sample by page, never by record):

- `createdDate` is a real per-animal date, not a migration stamp. 17% of
  animals share an exact timestamp with an org sibling, but only one such
  cluster is older than two years; the rest are same-day intake batches.
- It is also the field that ranks abandonment. ~10% of the feed was listed 2+
  years ago and 82% of that tail has not been updated in twelve months.
  Unguarded, a longest-first sort opens browse on records that are ~95% stale
  at the ten-year end — the stale-data risk arriving through the sort instead
  of through the predicate.
- The tail is not uniformly dead: listings from 2006 turn up with
  `updatedDate` inside the last month — a shelter still maintaining a record
  for an animal who genuinely has not found a home. That animal is why the
  sort exists, and `updatedDate` is the only thing separating it from an
  abandoned row.

The tail samples are small (60 clusters; ±5–8 points at 95%). The ordering of
these effects is robust, the exact percentages are not — re-measure before
moving a threshold, and never quote these numbers as current.

### 3. Visibility gains an upkeep bound: 24 months since the source last touched the record

`visibleAnimals` gains a third condition, on the same identity row as the other
two: `source_updated_at` within **24 months**. The 8-day window asks *did we
see this in the feed*; this asks *did anyone at the shelter touch it*. A record
its own shelter has not edited in two years is not one we can vouch for, and
decision 2 already settles what follows once that is admitted.

Measured cost: ~6.3% of the feed, ~4,100 of 64,110 animals (listed 2.9–18.1
years ago, median 5.1). It leaves ~2,400 long-waiting-and-maintained animals to
lead the sort, which is the page the sort was for.

**Nothing is deleted, and nothing stops being collected.** This is a read-side
predicate and only that: the poll keeps fetching these animals, `raw_payloads`
keeps every observation, `animals` and `animal_identities` keep their rows,
`animal_display` keeps its content. A hidden animal returns the day its shelter
edits the listing, with no backfill — the next poll carries the new
`updatedDate`. Hiding is not purging (ADR-0006 decision 4); no append-only rule
is touched here.

### Consequences (added)

- Browse URLs shared or indexed stay valid across polls; the row a cursor names
  may itself be adopted out, which the `>` comparison handles without a lookup.
- A full canonical rebuild rewrites the sort key and reshuffles the order, so
  cursors in the wild break. Cheap: a broken cursor is a page of animals, not
  an error.
- `listedAt` is a new `MERGED_FIELDS` entry, so the first replay after its
  migration fires `changed` for every animal in the corpus — expected once, and
  the build plan's sequencing risk (b) is the place that is checked.
- `animals_status_created_idx` is superseded: the sort key and the keyset
  comparison must share one index, so it becomes `(status, listed_at, id)`.
  EXPLAIN it on a corpus of real size before believing the shape, as the
  phase-2 index carry-in had to.
- ~4,100 animals are collected but never rendered. That is a supply-side number
  worth watching, not a bug.

### Revisit triggers (added)

- Browse needs page numbers or a total → keyset gains a `?before=` and a
  counted variant, or the filtered list is small enough that offset is honest.
- A shelter tells us a hidden animal is real → the 24-month bound is wrong, or
  upkeep needs a signal beyond `updatedDate`.
- A second source supplies `listedAt` → it merges by tier, but "longest-listed"
  may want the earliest date across sources instead. Decide it then; do not let
  `resolveClaim` decide it by default.
- The tail percentages are re-measured and have moved materially → revisit both
  the bound and the default sort.

## Amendment (2026-09-04): the first client island is the photo gallery

Decision 7 said server components only, with the first client island arriving
at item 4 with a state-library ADR. Dogfooding the detail page moved it
earlier, for two reasons found by using the page rather than by design.

- **The hotlinked hero photo loaded last and shoved the page down.** The fix is
  a fixed aspect box the photo fills absolutely, so height is decided before a
  third-party image of unknown dimensions arrives. That much is still server
  markup and is the load-bearing half of this amendment: the URLs are
  third-party and uncached, so what reads as a small jump on a dev machine is
  the whole page moving under a reader's thumb.
- **Thumbnails that do nothing are a broken promise.** A grid of small photos
  under a large one reads as clickable, so clicking one replaces the hero.
  That is client state, and no server round trip should be spent on it.

`AnimalGallery` (`src/ui/animal-gallery.tsx`) is therefore a `"use client"`
component holding one `useState` index. **No state library**: this is component
state, not shared application state, and the Zustand dependency ADR that
CLAUDE.md's Stack section owes is still owed by whatever first needs a store —
this does not pay it and must not be cited as if it had.

Everything else on the page stays a server component: the island is the gallery
and nothing else, and the licensed-display pick, the visibility predicate and
the tracker pixel all stay on the server where they cannot be reasoned around
by a client render.

## Amendment (2026-09-04): photos carry their published dimensions

Decision 3 stored photos as bare URLs, which left a page no way to know a
photo's shape before it loaded. Every option from there is bad: crop it
(`object-cover` cut the head off a portrait shot of a dog), letterbox it in a
guessed frame, or size the frame to the image after it arrives and move the
page under the reader.

RescueGroups publishes the pixel size of every variant it serves — measured
across 73,833 pictures in the corpus, `large.url`, `resolutionX` and
`resolutionY` are present on all of them, none zero. So the shape is not a
guess we have to make; it is data we were dropping.

- `animal_display.photo_urls` (`string[]`) becomes **`animal_display.photos`**
  (`{ url, width, height }[]`), and `DisplayContent.photoUrls` becomes
  `DisplayContent.photos`. Migrations 0007 (drop) and 0008 (add); the table is
  derived, so `npm run ingest -- replay rescuegroups` rebuilt all 64,133 rows —
  62,121 of them with photos, none malformed.
- **URL and dimensions come from one variant or neither.** `large` and
  `original` are different pixel sizes of the same picture (500×636 against
  700×890 in the fixture), so crossing them sizes every frame wrong while
  looking entirely plausible.
- **A picture whose variant publishes no usable size is dropped**, exactly as
  one with no URL already was. With 100% coverage upstream, a missing dimension
  means the payload changed shape — and an invented dimension is worse than a
  dropped photo, because the page trusts it.
- The detail frame takes the selected photo's own ratio and contains the image
  in it: no crop, no bars, and the space is still reserved before the image
  arrives. The height cap is spent as a max-WIDTH derived from the ratio — a
  `max-height` on a full-width box lets the frame stay wider than the photo and
  the bars return.

Thumbnails stay cropped square: at 80px a thumbnail is a target to press, not
the photo anyone reads the animal from.

## Amendment (2026-09-04): the link back is two claims, not one

Decision 5 requires a page that "links back to the listing organization by
name", and the RescueGroups key application promised the same thing in the
terms `AGGREGATOR_LICENSES` cites. The first detail page named the organization
without linking it, on the belief — from reading ONE payload — that RG
publishes no organization URL. Wrong: measured across the corpus, it publishes
several.

- `orgs.url` covers 62,658 of 64,133 animals (97.7%), plus `adoptionUrl` and
  `facebookUrl` for orgs that file elsewhere.
- The ANIMAL carries `url` for 11,933 of them (18.6%) — its own listing page on
  the organization's site.

Both are promoted as claims (`orgUrl`, `listingUrl` — migration 0009), not as
display content: where an animal is listed is a fact about the animal, subject
to the merge and provenance like `orgName` beside it, while the description is
a licensed copy of someone's words. **Neither is ever assembled.** The listing
URLs are per-organization subdomains
(`catrangers.rescuegroups.org/animals/detail?AnimalID=…`), so a URL built from
an org id would send a donor to a different shelter and call it attribution —
`trackerUrlOf`'s rule, applied where it matters most.

**Validation, because the field is not clean**: 3,349 org URLs arrive with no
scheme, and some hold something that never was a URL — one is a street address,
one is the bare string `http://`. A value is promoted only if it parses with a
dotted, whitespace-free hostname. The single character we add is a missing
scheme, and it is `http://`, which is what 82% of this feed's own organizations
publish; an https-capable host redirects, whereas assuming https breaks every
shelter still serving plain http.

Result: 62,729 of 64,133 animals now carry at least one link home, 1,404 carry
none and render the organization's name alone. The page links the org name to
`orgUrl` and, when there is one, offers the animal's own listing as a second
link — the strongest attribution available, since it is the page we are showing
a copy of.

`orgUrl` and `listingUrl` are new `MERGED_FIELDS` entries, so the first replay
after the migration fired `animal.updated` for 62,729 animals — the same
expected-once cost the `listedAt` amendment names, and the same permanent
`event_log` rows.

## Amendment (2026-09-04): the description stays whole, and is never linkified

Prompted by a listing whose description ends in the shelter's Venmo handle and
a PayPal.me link (animal 63964). Measured before deciding: of 45,131 stored
descriptions, 342 (0.76%) name a payment platform — PayPal 303, Venmo 206, plus
CashApp/Zelle/GoFundMe — and they sit late, a median 72% of the way through the
text. 37.6% contain a URL, 20.5% an email, 11.9% a phone number.

Excerpting was considered and **rejected**: dropping every paragraph holding a
URL, email or phone empties 23% of descriptions outright (10,372 animals) and
deletes the adoption contact details that get animals homes, and a
payment-platform blocklist is an arms race against a field we do not control.
Decision 4 stands unamended — the shelter's words render verbatim and in full.

What is added is the invariant that makes that safe, which until now held only
by accident:

1. **Description text is NEVER linkified.** It renders as a text node, so a URL
   in it is inert characters. No `dangerouslySetInnerHTML`, no linkify helper,
   no autolinking — the change that turns a stranger's `paypal.me` into one
   click is exactly the "helpful" one a future contributor will propose. A unit
   test guards the page source, and phase 4's e2e asserts zero anchors inside
   the quotation.
2. **The money rail must be unmistakable** (roadmap item 4). Our donate control
   is the only payment surface we vouch for; a payment handle sitting in
   someone else's quoted text must never be confusable with it. That is a
   requirement on item 4's design, recorded here because the risk arrives with
   this page and not with that one.
3. **Attribution stays visible.** The quotation is marked as the shelter's own
   words with the organization named beneath it, and the organization is linked
   (this ADR as amended) — a reader can always reach the source that wrote the
   text they are reading.

Storage was never the question: the full description is kept verbatim in
`animal_display` and the raw payload is permanent, so what a page chooses to
show costs the corpus nothing.

### Consequence for generation (roadmap item 8)

Two constraints, decided here because they are constraints on THIS text:

- **Generated prose may never reproduce contact or payment details** — no
  handle, URL, email or phone lifted out of a description. This is a mechanical
  check the faithfulness harness can make, and a far easier one than the
  care-claim rule beside it.
- **A licensed display is not a licensed derivative.** The RescueGroups terms
  grant "temporary use and display"; an LLM-written story derived from a
  shelter's prose is arguably neither. Decide it deliberately at item 8 — the
  ADR-0004 gate on AI art (consented shelters only) is the shape to copy, and
  in ADR-0020 terms anything generated from a description is `observed` tier at
  best, never attested.

## Amendment (2026-09-04): browse renders per request, and its filters are the corpus's own

Prompted by building the browse page. Decision 1 put both routes on ISR at an
hour and decision 5 named two filters; neither survives contact with a page
whose URL carries filters and a cursor. Three decisions.

### 1. Browse is rendered per request; the hour stays with detail

Filters and the keyset cursor are search params, so there is no finite set of
browse URLs to revalidate — species × state × every cursor is the whole corpus
written as URLs. Rendering per request is also *fresher* than the hour, never
staler, so nothing decision 1 promised a donor is weakened; what it costs is
database work per view, and that is measured rather than assumed on the live
64k corpus: **0.55 ms** for the page query at page one, **8.8 ms** for a deep
cursor with both filters (the filters are not in the sort index, so this one
grows with depth into the sort), **30 ms** for the facet grid.

The 30 ms is the number to watch. Caching it for an hour is one wrapper when
browse traffic makes it matter — that is a revisit trigger, not machinery to
add before the first shelter has been contacted.

### 2. Filter options are the visible set's own values, counted

The menus are built from one `(species, state, count)` aggregate over the
*visible* set — about 700 cells — never from a hardcoded list of species or the
50 states. Two consequences that are the point rather than side effects:

- **A filter can only ever open a page that has animals on it.** An option
  nobody can use is a dead end a reader blames themselves for.
- **States must match `^[A-Z]{2}$`.** Replay cannot retract a claim, so 27
  animals still carry the junk state `T` that a fixed normalizer no longer
  asserts; `select distinct state` would offer it as a choice. This is the
  build plan's carry-in, discharged here.

Each menu is counted under the *other* menu's selection, from the same grid, so
"cat (412)" beside a chosen state means 412 cats in that state and cannot
disagree with the page it opens. An unknown or junk value in a URL is dropped
rather than queried: a filter silently ignored would show animals nobody asked
for, and one silently applied would empty a page for a reason nobody can see.

### 3. The interim for listings that are not animals is six curated rows

ADR-0021 defers the real fix — an LLM verdict as derived data, roadmap item 7b
— and leaves browse the interim, either "accept the blemish" or "a tiny curated
exclusion". Measured 2026-09-04 at the head of the longest-listed sort: the
four oldest visible rows are administrative (`ADOPTION-Read First`,
`Kittens!!!!`, `OK Fosters Needed`, `One by One cats`), and two group listings
sit just behind them (`Kittens Available 20+!`, whose own description says the
pictured kittens are adopted, and `Red Eared Slider Turtles!`). Six rows out of
60,295 visible, all six in the first thirty a reader sees. The exclusion is
worth the six lines.

- **Keyed by `(source, external_id)`, never by `animals.id`.** A canonical
  rebuild reassigns our ids, and a stale id list would then hide six animals
  chosen at random — a silent, undetectable wrong.
- **Composed beside `visibleAnimals`, never inside it.** Visibility is what a
  donor may reach at all; this is one page's editorial interim, and a detail
  page linked from anywhere still resolves.
- **Never a regex over names**, per ADR-0021: the same pattern that catches
  `Kittens!!!!` hides `Sunshine 9.21.09` and `Afraid of Commitment`, who are
  real animals waiting sixteen and fifteen years.

Each entry carries the listing's name and what it actually is, so a reviewer
can find the row again and delete the list wholesale when item 7b lands.

### Consequences (added)

- The browse page reads the database three times per view (facets, page, card
  display) and holds no count and no page number, so nothing on it can imply
  scarcity.
- `AnimalCard` (`src/ui/animal.tsx`) frames a card photo at a fixed 4:3 and
  *contains* it, where the detail page takes each photo's own ratio: a grid
  needs one card height, and the alternative to ground around a photo is the
  crop that cut a dog's head off. `/design` renders the component itself
  (ADR-0016).
- The landing page's hero now links to `/animals` — browse is the demo, so the
  dev-only stub and its "(soon!)" button are gone.

### Revisit triggers (added)

- The facet grid's 30 ms shows up in browse latency → cache it for the hour,
  or narrow it to the facets a page actually renders.
- A reader asks for "near me", a total, or page numbers → the geocode trigger
  above, and the `?before=` / counted-variant trigger from the keyset
  amendment.
- Item 7b's verdict ships → delete `BROWSE_EXCLUSIONS` entirely rather than
  growing it; a curated list that outlives its interim becomes an unreviewable
  editorial policy.

## Amendment (2026-09-28): stage 4 writes display only while the source is licensed

`display-purge-path` shipped `purgeDisplay`, and with it a gap: stage 4
upserted display rows whatever the license said, leaving the license check to
render (`pickLicensedDisplay`). So the next ingest of a purged source rebuilt
its rows — a `replay rescuegroups` after termination (replay needs no key), or
tonight's scrape of a shelter that revoked `display` but kept `scrape`. Nothing
unlicensed rendered, but the purge did not hold, and ADR-0006's terms are about
holding, not only showing.

### Decision
The writer upserts `animal_display` for a candidate **only if
`isDisplayLicensed(source, asOf)`**, where `asOf` is the write's clock, not the
observation's `fetchedAt`: whether we may hold expression is a question about
now. An unlicensed candidate's display is dropped silently — no event, no
failure — and its facts are written as before. Both writers (`memory.ts`,
`pg.ts`) gate identically; the parity harness covers it.

`pickLicensedDisplay` stays as the render gate. The two are defence in depth,
and the render gate also covers the hour a detail page is ISR-cached after a
revocation.

### Consequences
- A display row now means "held under a license that was live when written",
  and `purgeDisplay` plus this gate make a display end stick (ADR-0006 as
  amended 2026-09-28, decision 2).
- Replay is no longer purely a function of the corpus: the display rows it
  rebuilds depend on the licenses at `asOf`. That is the point — a re-grant
  followed by a replay restores pages, and nothing else does.
- The parity test "keeps a second source's display row beside the first"
  stores an unlicensed `shelterluv` row. It is superseded, not deleted: a
  licensed second source keeps its row beside the first, an unlicensed one
  writes none. A Tier 1 source displaying anything needs its own license
  record first — none exists, and nothing displays one today.

### Revisit triggers (added)
- A source's license is decided per animal or per org, not per source —
  `isDisplayLicensed` needs the candidate, not just its source.

## Amendment (2026-10-01): the hour of staleness is accepted; the donate step checks live

Decision 1 deferred on-demand revalidation "until the hour shows", and the
roadmap made it a launch decision: once the poller runs in production, an
animal that disappears this morning keeps its cached detail page for up to an
hour, and so does an animal whose display license was revoked.

### Decisions
1. **The hour is accepted, with no worker-driven revalidation.** Browse
   renders per request, so a disappeared animal leaves the list at the poll; only
   someone already holding a detail URL sees the cached page, and that page
   already lags the shelter by up to a day of polling.
2. **Freshness that matters is checked at the action, never at the page.** The
   donate step (roadmap item 4) reads the animal's live visibility server-side
   and says so when it has changed — *"Rex is no longer listed. Your donation
   still goes 100% to Happy Tails"* — and then proceeds. A donation to the
   shelter of an animal that just left is still a good donation. Revalidation
   could never cover this: a tab left open for three days is staler than any
   cache.
3. **The copy says "no longer listed", never "adopted".** A disappearance is
   inferred from absence (ADR-0014); an outcome is a shelter's sentence
   (ADR-0020).

### Consequences (added)
- No signed worker→app route and no new secret. A revoked display license keeps
  its photos on a cached detail page for up to an hour after the purge.
- Item 4 carries the live check as a build requirement, not a nicety.

### Revisit triggers (added)
- A licensor's terms require removal faster than an hour → revalidate the
  purged animals' paths from `purgeDisplay`.
- Detail pages gain anything time-critical besides donating (a countdown, a
  "needs a home by" date) → on-demand revalidation from the worker.

## Amendment (2026-10-04): the browse filters recount as you pick

Dogfooding found the filter menus lying until submit. Pick "pig (6)" and the
State menu still offered every state with its all-species count, though all six
pigs are in one state. The counts were right after "Show me", because the
server recounts per request, but a menu that only tells the truth after you
commit to it does not help you choose.

### Decisions
1. **The filter form is browse's one client island** (`BrowseFilterForm`,
   `src/ui/browse-filters.tsx`), in the gallery's terms: component state, no
   state library, and it does not pay CLAUDE.md's owed Zustand ADR.
2. **It recounts from the server's grid, never from its own query.** The page
   hands it `loadFacetGrid`'s cells (~300 now), and each pick re-runs the same
   `facetOptions`, moved to the database-free `src/core/facets.ts`. The live
   menu and the menu the server renders after "Show me" are the same function
   over the same rows, so they cannot disagree. An e2e test compares them.
3. **A pick that empties the other menu's choice clears it**, so "Show me"
   can never open a page with no animals.
4. **It stays a plain GET form.** With JavaScript off it submits exactly as
   before, and every combination is still a shareable URL.

### Consequences (added)
- The grid ships with the page, about 10 KB before compression. It grows with
  species × states rather than with animals, so that cost stays flat.
- `src/core/facets.ts` must never import the database: it runs in the browser.

## Amendment (2026-10-05): browse opens newest-first; longest waiting is a choice

Decision 5 made **longest-listed first** the default sort, as the inversion
DIRECTION's first bright line asks for. Dogfooding found the cost: the front page
never changes. In the dev corpus of 2026-10-05, about 26,600 of 68,600 visible
animals were listed in the last month and 957 were listed 5+ years ago. A
longest-first default shows a returning visitor the same few hundred long-listed
records on every visit, while the feed turns over daily underneath.

### Decisions
1. **The default sort is newest first** (`listed_at desc, id desc`). It is the
   source's own listing date, the same column the other sort reads, so it ranks
   no animal by appeal and stays inside bright line 1.
2. **Longest waiting stays one deliberate pick away**: a Sort menu beside Kind
   and State, `?sort=longest`. The inversion moves from the front door to a
   choice. The fuller answer to "long-stay animals get the most celebrated
   cards" is item 4's, not a sort default.
3. **Paging walks the same index in either direction**: the keyset row
   comparison flips (`<` for newest), and `animals_status_listed_idx` is
   scanned backward. Measured on the 2026-10-05 dev corpus: 0.13 ms, an
   index-only backward scan with no sort node.
4. **Newest-first requires a listing date.** Postgres sorts nulls first in
   descending order, so an animal no source dated would otherwise lead the page.
   RescueGroups dates every visible animal today.
5. **The default never appears in a URL we build.** An unknown `sort` value
   reads as the default, never as an error, because a sort is a shared URL. The
   form always submits `sort`, so it still works with JavaScript off.

### Consequences (added)
- A wait-time filter was considered and declined: with newest-first as the door,
  the oldest listings appear only when someone asks for them.
- Brand-new listings more often lack a photo or carry a shelter ID as a name
  ("A435266"). Newest-first shows more of both; the second is ADR-0021's
  listing assessment (item 7b).

### Revisit triggers (added)
- Longest waiting still opens on records no one could adopt (sanctuary and
  permanent-foster residents, auto-touched listings). Tighten the upkeep bound
  for very old listings rather than adding a filter.

## Amendment (2026-10-05): "Surprise me" opens a uniformly random animal

A button beside "Show me" opens one visible animal at random, inside whatever
Kind and State are picked. It is the fairest exposure browse can give: every
visible animal has the same chance, whether it was listed today or six years
ago, with no ranking at all. That serves DIRECTION's inversion (long-stay animals
seen) without making them the front door.

### Decisions
1. **`GET /animals/random`** redirects (307, `no-store`) to `/animals/<id>`, or
   back to the filtered browse when nothing matches. `pickRandomAnimalId` builds
   its query from the same conditions as `loadBrowsePage` (`matchingParts`), so a
   roll can never open an animal browse would hide. Measured: 75 ms for
   `order by random()` over ~69k visible animals.
2. **Uniform, always.** Never weight the pick toward anything resembling appeal
   (bright line 1).
3. **The redirect is relative.** Behind Caddy and Cloudflare the request's host
   is the container's own, so an absolute URL built from it would send the
   visitor nowhere.
4. **A plain `<a>`, never `<Link>`**, whose prefetch would roll for pages nobody
   opens. `robots.txt` disallows `/animals/random` (ADR-0024): a URL that
   answers differently every visit is a crawler trap.

### Revisit triggers (added)
- The pick's 75 ms grows past ~250 ms as the corpus grows: sample by a random
  id range instead of sorting the whole visible set.

## Amendment (2026-10-05): browse pages backward too

The 2026-09-03 amendment made paging forward-only: "Back is browser history —
there is no `?before=` in v1". That leaves out the reader who arrives by a
shared link to page five. They have no history, so there is no way back up the
list.

### Decisions
1. **`?before=<listed_at>,<id>`** names the first row of the page below, and
   reads the rows just above it nearest-first before flipping them into display
   order. Same keyset, same index, same robustness to adoptions between clicks
   as `after`. A URL carrying both takes `after`.
2. **Each button shows only when a row really lies that way.** The direction
   walked is known from the `+1` probe row. The other direction is checked with
   a one-row query, never assumed from the URL: rows above a cursor may all have
   been adopted out since it was written.
3. **Still no page number and no total.** Previous and Next say only "there is
   more this way", so nothing on the page implies scarcity (bright line 3).
4. **Next carries a teaser: "Harvey, Daisy, and Trunks are waiting…"**, the
   next page's first names in order (`BrowsePage.nextNames`,
   `waitingTeaser`). Going forward, the names come from the rows the page
   query already read past the page (`limit 24 + 3`). Going backward, they come
   from the same probe that decides Next. Names appear exactly as the source
   wrote them, casing included, and the teaser is never a count. Some names are
   shelter IDs ("A524951"); ADR-0021's `name_reads_as_name` verdict (item 7b)
   is how the teaser will skip them, never a regex here.

### Consequences (added)
- `loadBrowsePage` takes a position (`{after}`, `{before}`, or null). A bare
  cursor still means `after`, so existing callers are unchanged.
- One extra one-row query per page whenever a cursor is present.
- The e2e seed is under one page, so Previous is pinned by unit tests in both
  sort orders, not e2e.

## Amendment (2026-10-05): inner pages go home by the wordmark

The "← Monster Paws" link above browse, detail and `/claim` read as "back to the
list", though it went home. It is replaced by the wordmark (`SiteLogo`), which is
the web's own convention for "home". A site Back button was tried the same day
and removed. The browser's own Back is the one readers already use.

## Amendment (2026-10-26): a filter change applies itself

The 2026-10-04 filters recount as you pick but wait for "Show me". Logan,
2026-10-26: a change to a dropdown should change the list. With JavaScript, a
change to Kind, State or Sort now navigates to the filtered URL by itself
(`BrowseFilterForm`, `src/ui/browse-filters.tsx`):

- **One history entry per change** (Logan's pick over replacing the entry):
  Back undoes the last change, and every URL still opens exactly the list it
  names.
- **400 ms after the last change**, so arrowing through a closed menu —
  Windows fires a change per key — is one navigation where the arrows stop.
- **Focus stays on the menu.** The form stays mounted and its picks follow
  the URL during render; it is no longer re-keyed by the URL's filters, which
  remounted it after every change and threw keyboard focus off the menu.
- **The old list is dimmed and marked busy** while the new one loads, so it
  never passes for the new filter's (`BrowseResults`).
- **Without JavaScript nothing changes:** it is still a plain GET form, and
  "Show me" applies it. The button is hidden only once the page has
  hydrated, so no visitor is left without a way to apply a pick.

A change still starts at the first animal (no `after`), still clears the
other menu's pick when it would empty the page, and a filtered view is still
the per-request query it was (ADR-0024), now one per change instead of one
per "Show me".

## Amendment (2026-10-26): age, sex, a zip radius and the shelter view; no breed

Logan asked which filters are worth building. Measured on the 63,198 visible
animals that day:

| Field | Filled | Shape |
| --- | --- | --- |
| sex | 98% | Female 31,094, Male 30,811 |
| age group | 95% | Baby 13,874, Young 16,158, Adult 25,827, Senior 4,059 |
| breed | 99% | 222 dog breeds alone, overlapping and free-form |
| zip | 99% five-digit | the **shelter's**: 1,292 zips over 1,429 shelters |

Decided (Logan):

1. **Age and Sex are menus like Kind and State.** The facet grid grows to
   (species, state, age group, sex) — 1,553 cells — and each menu counts
   under the other three's picks (`facetOptions`). A pick that leaves another
   menu's choice empty clears it, repeated until nothing changes. Senior is
   one pick away, which serves bright line 1's inversion: long-stay and
   senior animals are the most celebrated, never the hardest to find.
2. **A zip and a radius** (10, 25, 50 or 100 miles; 25 by default) keep the
   animals whose **shelter** zip is within reach. Places come from the Census
   Bureau's 2025 ZCTA gazetteer (public domain, 33,791 zips, sha256
   `51516a42…7c84dbe` of the zip read 2026-10-26), generated into
   `src/core/zip-centroids.ts` by `scripts/zip-centroids.ts` — derived data,
   rerun on a newer file, never edited. A zip the Census does not map (a PO
   Box: 9.2% of visible animals, 162 zips) takes the place of the numerically
   nearest mapped zip sharing its first three digits — the same sectional
   center — and never a guess outside them. A zip we cannot place at all is
   said so on the page and limits nothing; a radius that reaches no shelter
   says so and suggests a wider one. The label says "near zip", and the
   distance is to the shelter, never the animal: a foster may live elsewhere.
   The zip lives in the URL only; nothing stores it. No "nearest first" yet:
   the keyset cursor orders by listing date, and a distance order is its own
   decision.
3. **The shelter view** is a URL parameter (`?shelter=`), not a menu — 1,429
   shelters would not fit one. An animal's page offers "See all N animals
   from {shelter}" when the shelter has more than that one, and the list
   shows a chip naming it with a ✕ that leaves it. It is the page a shelter
   can be sent: "here are your animals on Monster Paws".
4. **No breed filter.** The labels are shelters' guesses, written
   inconsistently, and a breed menu is mostly used to exclude — the
   pit-bull-type dogs that are the most common breed here and among the
   longest-waiting. A text search within Kind is the form to revisit if
   visitors ask for one.

The scope (shelter, radius) narrows the page, the facet grid and "Surprise
me" alike (`BrowseScope`), so no count is ever a count outside it; a pick is
kept when the whole visible set offers it, so narrowing to a zip with no dogs
shows "none near you", never every animal nearby. One URL builder,
`browseSearch`, writes every browse link. The new parameters join the
filtered views robots.ts keeps crawlers off (ADR-0024).

## Amendment (2026-11-04): sponsorable animals lead the plain list

Logan, 2026-11-04: "we want spencer pet rescues animals to be first in the
animals list. basically the default sorting now puts sponsorable animals before
all others on "/animals"". It was read back to him as "any sort or filter a
visitor picks stays as it is", and he didn't object. It goes live with Spencer's
grant in oplog 0029: "go live together".

### Decisions
1. **The plain default list puts sponsorable animals first**, each group in
   today's order (`listed_at desc, id desc`). By rule and never by a shelter's
   name, so the next shelter that opens gets the same.
2. **Any sort or filter a person picks stays as it is.** Longest waiting, the
   four menus, a zip radius and the shelter view read today's query, and
   "Surprise me" stays uniform.
3. **Sponsorable means what the Sponsor button means.** `sponsorableShelterIds`
   reads the claimed rows in one query and keeps those passing `mayOffer`, the
   same check `sponsorNonprofit` makes, and with no `donateConfig` the page
   passes none. A test runs both over every mix of claim, environment and grant.
4. **The group is part of the cursor.** A row in the leading group ends `,1`. An
   unmarked cursor means what it always meant and reads as a row in the rest, so
   links shared before this keep working. A marked cursor with no group left is
   page one, as any broken cursor is.
5. **Two reads, never a computed `order by`.** `shelter in (…)`, then the rest
   with null kept in it, each on its index. Ordering by a computed group scanned
   the whole visible set: 66 ms against today's 1.3 ms on the 60k dev corpus,
   where the two reads took about 1 ms and 0.06 ms.
6. **No sponsorable shelter is today's query exactly**, with today's cursors.

### Consequences (added)
- This doesn't rank animals (bright line 1). It's a fact about the shelter,
  whether a Sponsor button can be offered, and nobody can pay for it.
- The page still says "Newest listings first" and the Sort menu "Newest first"
  above animals who may be older, because this change adds no copy. Picking
  "Newest first" returns to the plain list, so there's no purely date-ordered
  list without a filter.
- **The order and the button change together.** Measured 2026-11-04: the build
  lists `/animals` and `/animals/[id]` as `ƒ`, and production answers both
  `private, no-cache, no-store` with `cf-cache-status: DYNAMIC`. So a claim row
  changes both on the next request, and a registry change at the deploy that
  carries it. The detail page's `revalidate = 3600` has no effect, so the hour in
  the 2026-10-01 amendment isn't what's live (`doc/issues.md`), and
  `loadSponsorable` still re-reads before any money moves.
- e2e's claimed shelter has no grant, so e2e sees no group. The order and cursor
  are pinned in `tests/animal-browse.test.ts` and the gate in
  `tests/donate-intent.test.ts`. No automated test proves the page hands the
  shelters to the query.

### Revisit triggers (added)
- Sponsorable animals fill the first pages and the list stops showing new faces,
  the reason the 2026-10-05 amendment chose newest first.
- Logan wants them first inside a filter: `leadingShelters` is the one place.

## Amendment (2026-11-04, later): a filter for animals that can be sponsored

Logan, the same day: "a navigation to "/animals" with no filters shows donatable
animals first. other filters keep doing what they do. we also probably need a
sponserable filter". The first two sentences are the amendment above.

### Decisions
1. **A "Can be sponsored" checkbox, `?sponsorable=1`**, is part of the scope, so it
   narrows the list, the menu counts and "Surprise me" alike. It joins the filtered
   views robots.ts keeps crawlers off (ADR-0024).
2. **The URL says only yes.** The shelters always come from
   `sponsorableShelterIds`, the Sponsor button's gate, so a visitor can't name
   any, and every animal under the filter has a button.
3. **It's offered only when a sponsorable shelter lists a visible animal.**
   Anywhere else there is no checkbox and a typed `?sponsorable=1` is dropped, so
   a filter never opens a page that is empty for a reason nobody can see.
4. **No count beside it.** The menus' counts are promises about the page they
   open, but a small number here would read as scarcity (bright line 3).
5. **It's a pick, so the list under it is plain date order** and the leading group
   doesn't apply. Every animal in it would be in that group anyway.
6. **"Sponsorable first" is a third sort, and "Newest first" is true again.**
   Logan's pick, "Add a third option". It's the default on the plain list once a
   shelter is offered and is never in a URL, so a link can't ask for it under a
   filter. On that list `?sort=newest` is written and reads as plain date order.
   Under a filter the menu is today's two options with today's URLs. This replaces
   the consequence above that there was no date-ordered list without a filter. A
   sort left at its default stays at the default, so taking off the last filter
   returns to the plain list and never to a pick nobody made.
7. **The top line says what the list does.** Under Sponsorable first: "Animals you
   can sponsor first, then the newest listings." Everywhere else it's today's line.
   Logan chose both this and "Can be sponsored", replacing the consequence above that
   the page keeps its old line.

### Consequences (added)
- A pick that leaves nothing, such as a state with no sponsorable animal, shows the
  page's "No animals match" line, as a zip with no dogs does. The form can't clear
  that pick itself, because its grid has no shelter in it, so the pick stays in its
  menu at 0 ("CA (0)"). With no option to select, the browser would show "Anywhere"
  over an empty page, which reads as nothing being sponsorable anywhere. The verify
  chat found this in `6fbce04`.
- A zip we can't place still limits nothing and still says so, but it stays in the
  query, so it counts as a filter: today's order, its menu, and a way to clear it.
- e2e has no sponsorable shelter, so it pins only the absent case.
  `tests/animals-page.test.ts` renders the real page and query with one, ticked box
  included, which closes the gap the amendment above names.

## Amendment (2026-12-07): the menus' counts are cached for five minutes

`/animals` took 6.5–19 s to answer in production, while a detail page took 0.4 s. Under `EXPLAIN ANALYZE` on
production, `loadFacetGrid` alone ran 7.9 s. It checks visibility for every visible animal (54,618) against
`animals`, whose 133,989 rows are all `status = available`, because a disappearance lives on its identity, and
the database has 189 MB of shared buffers. A plain visit ran it twice, once only to learn whether any
sponsorable animal was visible. A scoped visit ran it three times. The 30 ms this page's comment cited was
measured on the dev box. Logan, shown the cause: "do the two small fixes".

### Decisions
1. **Whether a sponsorable shelter lists a visible animal is `anyVisible`**: one row under the same predicate,
   never the grid's length.
2. **The facet grid is cached per scope, per process, for 5 minutes** (`cachedFacetGrid` through
   `staleWhileRevalidate`, `src/core/stale-cache.ts`). A stale grid answers at once and is refreshed behind
   the visitor, so only a scope's first request after a start waits. The cache keeps 64 scopes at most.
3. **Only the counts are cached.** The list, the detail page, "Surprise me" and the Sponsor button stay per
   request, so a disappearance or a shelter's opt-out still leaves the page at once. A count can be 5 minutes
   old, plus one refresh. In that window a menu can offer a value that just emptied, which opens "No animals
   match", or miss one that just arrived.
4. **The home page's button says "Fetching animals…" while its navigation is pending** (`PendingLabel`, on
   Next's `useLinkStatus`). Logan: "really needs some kind of loading indicator".

### Consequences (added)
- After a deploy, the first visitor to each scope still waits for the grid, about 8 s on production's database.
- The comment above saying a dynamic page is "never staler" now holds for the list only, not for its menus.

### Alternatives (added)
- **A `loading.tsx` for `/animals`.** Its fallback would also wrap `[id]`, where a stream starts with `200`, so
  hidden animals would answer a soft 404. And a filter change, which is a new page segment, would swap the
  filter form for the fallback where today it dims the list.
- **A larger managed database.** It costs money every month for a query that only changes once a night.
- **A table of the visible set, written by each poll.** It is a new ingest stage, so it's not a small fix.
- **Next's `"use cache"`.** It needs Cache Components, which is a migration of the whole app.

### Revisit triggers (added)
- The first visit after a deploy matters, for example a deploy during a traffic spike. Then warm the cache at
  start.
- A visitor is misled by a count that's minutes old.
- The page's own query turns out to be slow in production.

## Amendment (2026-12-07, later): nothing edits the page between us and the visitor

Better Stack held 868 browser reports of React's hydration error #418 in 30 days, 862 of them from animal
pages. A clean headless Chrome reproduced it on every page whose description holds an email address, in any
time zone. The cause is Cloudflare's Email Address Obfuscation, which was on by default for the zone. It
rewrote each email in our HTML into `<a href="/cdn-cgi/l/email-protection" class="__cf_email__">`, and its
decode script turned that back into a text node beside React's own. React then found text it never rendered.
Every such page threw away its server render, and every email in a quotation became an anchor. That breaks
decision 1 of the amendment of 2026-09-04 above, for the 20.5% of descriptions that hold an email. e2e never
saw it, because e2e doesn't run behind Cloudflare. Logan: "yeah lets see about fixing errors".

### Decisions
1. **Email Address Obfuscation is off for the zone** (oplog 0041). The token we hold can't create a rule
   scoped to a path, and the footer would be the only page text it protected.
2. **No edge feature edits our HTML.** The page React hydrates is the page the server sent. Scripts Cloudflare
   only adds, such as Web Analytics', stay allowed, because they sit outside React's tree. `doc/infra.md`
   records this beside the zone's other deliberate settings.
3. **The deploy smoke reads production's HTML for `__cf_email__`**, which is the one check that sees what
   Cloudflare serves.

### Consequences (added)
- `hello@monsterpaws.org` in the footer is readable to address scrapers. It forwards to Gmail, whose spam
  filtering is the defence now. Shelters' emails were already public on RescueGroups.
- Googlebot's renderer filed 687 of the 868 reports. Pages it renders now hydrate, so it sees the page as
  served.

## Amendment (2026-12-07, third): the zip radius reads an index and a cached zip list

With a zip in the filter, `/animals` still took 12–25 s for a first page and 4–12 s for each next page. Logan
noticed it paging through the list. Measured on production with a 25-mile radius around 60601, which reaches 12
shelter zips holding 309 animals:
- `loadShelterZips` took 6.5 s on every zip visit. It lists every shelter zip so the radius can be measured.
- The page's query took 3.2 s. It walked the newest-first index and discarded 42,472 rows to fill one page.
- The same walk ran again to probe for a previous page.
- The zip-scoped grid took 6.2 s on its first visit.

Logan, shown the two fixes: "yes please".

### Decisions
1. **The shelter zip list is cached like the grid** (`cachedShelterZips`, one key, 5 minutes, refreshed behind
   the visitor). It moves only when a poll lands.
2. **`animals_zip5_idx` indexes `left(postal_code, 5)`**, which is exactly the expression `scopeParts` filters
   on, so the planner reads the animals in the radius's zips and sorts them instead of walking every listing.
   Migration `0019` analyzes `animals` after building it, because Postgres gathers statistics on an expression
   only when the table is analyzed.
3. **The paging buttons say "Fetching…" while their page loads**, with the same `PendingLabel` as the home
   button. Logan: "the next and previous buttons ... needs somekind of loading indicator as well".

### Consequences (added)
- A shelter added by a poll can be missing from a radius for up to 5 minutes, just as a menu count can be.
- Every write to `animals` also updates one more index. The nightly poll's updates are a few thousand rows.

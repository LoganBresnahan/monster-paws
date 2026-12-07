# 0040: Deploy `637a2c0`: `/animals` without counting every animal on every visit, and the home button's "Fetching animals…"

Status: run
Planned: 2026-12-07 · Run: 2026-12-07 16:13 – 16:18 UTC
Why: ADR-0015 as amended 2026-12-07. Logan: "do the two small fixes, commit and deploy as you see fit".
`/animals` took 6.5–19 s, measured from outside on 2026-12-07, and `loadFacetGrid` ran 7.9 s under `EXPLAIN
ANALYZE` on production.
Commit deployed: `637a2c0` (`637a2c0701313cfe6a8af77852822422b45e42f3`). Rollback: `a933820`
(`a9338201cc5077bc39dd3ad3edf9776fc1ea99f2`). This entry follows in its own push, so the image tag is the code
commit. It holds `b56ee6d`, the change, and `637a2c0`, which fixes a test that had failed since 2026-12-01 because
its grant date passed; the ship bar found it.

What changes on the droplet: the app and worker images, nothing else. No migration (19 then and now), no `.env`
key, no database row. The worker's code is unchanged apart from the shared modules. The art worker on this box
keeps running from `~/monsterpaws-art-e05447a`: nothing it runs changed, and `SHELTERS` is unchanged.

## Prerequisites
- [x] The ship bar on `637a2c0`: vitest twice, typecheck clean, and `npm run e2e`, which builds and serves the
      production build. 1013/1013 twice, typecheck clean, e2e 60/60 (2.5 min)
- [x] CI green on `637a2c0`, with both images and the source maps published: run 47862182109, verify, images and
      sourcemaps all success
- [x] `pass` unlocked
- [x] Not within an hour of 07:00 or 08:30 UTC, and no roll in progress

## Steps

### 1. Record what is running: this is the rollback
    IP=$(DIGITALOCEAN_ACCESS_TOKEN="$(pass show digitalocean/api-token | head -n1)" doctl compute droplet get monsterpaws --format PublicIPv4 --no-header)
    ssh root@$IP 'cd monsterpaws && grep ^IMAGE_TAG .env && git log --oneline -1 &&
      docker compose -f docker-compose.prod.yml ps --format "{{.Service}} {{.Image}} {{.Status}}" && df -h / | tail -1 &&
      docker image ls --format "{{.Repository}}:{{.Tag}} {{.Size}}" | grep monster-paws'
    curl -fsS https://monsterpaws.org/api/health; echo

Verify: `IMAGE_TAG` is `a9338201cc5077bc39dd3ad3edf9776fc1ea99f2`; at least 4 GB free; health 200 on `a933820`.
Stop if: less than 4 GB free. Old images come off first, in their own entry, as 0031 did.
Rollback: n/a, the record.

### 2. Pull the release, one SSH session; nothing restarts
    ssh root@$IP 'cd monsterpaws && git pull --ff-only &&
      sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=637a2c0701313cfe6a8af77852822422b45e42f3/" .env &&
      docker compose -f docker-compose.prod.yml pull app worker &&
      docker compose -f docker-compose.prod.yml config --images && ls drizzle/*.sql | wc -l'

Verify: app and worker resolve to `637a2c0` and are pulled; 19 migrations; all three containers still run the old
images.
Rollback: `IMAGE_TAG` back to step 1's sha.

### 3. The timed roll, with probes that prove no request is lost
Caddy holds a request for up to 30 s while the app is replaced (ADR-0027 as amended 2026-11-03). The probes are
POSTs to a webhook path that answers 404 and writes nothing.

    : > roll.log; ( for i in $(seq 1 180); do curl -sS -m 40 -o /dev/null -w '%{http_code} %{time_total}\n' -X POST --data x \
        https://monsterpaws.org/api/webhooks/everyorg/wrong >> roll.log 2>&1 & sleep 0.5; done; wait ) & L=$!
    sleep 5; date -u +%T; ssh root@$IP 'cd monsterpaws && time docker compose -f docker-compose.prod.yml up -d app worker'; date -u +%T; wait $L
    cut -d' ' -f1 roll.log | sort | uniq -c; sort -k2 -n roll.log | tail -1
    curl -fsS https://monsterpaws.org/api/health; echo

Verify: every probe line says `404`, and the slowest is under 30 s; health 200 on `637a2c0`.
Stop if: any 5xx, or the worker restarting.
Rollback: `IMAGE_TAG` back to `a9338201cc5077bc39dd3ad3edf9776fc1ea99f2` and `up -d app worker`, after listing
`/spool`.

### 4. Live: the pages, the buttons, and how fast `/animals` answers now
An id for each check is read from the site itself, so it's an animal a visitor can see.

    first() { curl -s "https://monsterpaws.org/animals?$1" | grep -oE 'href="/animals/[0-9]+"' | grep -oE '[0-9]+' | head -1; }
    C=$(first shelter=rescuegroups%3Aorg%3A4821); S=$(first shelter=rescuegroups%3Aorg%3A11756); O=$(first state=NY)
    for p in / /animals "/animals?species=dog" "/animals/$C" "/animals/$C/sponsor" "/animals/$S/sponsor" "/animals/$O" /animals/127963; do
      curl -s -o /dev/null -w "$p %{http_code} %{time_starttransfer}s\n" https://monsterpaws.org$p; done
    curl -s -o /dev/null -w "another shelter's sponsor %{http_code}\n" https://monsterpaws.org/animals/$O/sponsor
    for i in 1 2 3 4 5; do curl -s -o /dev/null -w "/animals %{time_starttransfer}s\n" https://monsterpaws.org/animals; done
    curl -s https://monsterpaws.org/ | grep -c 'Fetching animals'

Verify:
- Everything answers 200, except another shelter's sponsor page and Save the Satos' purged
  `/animals/127963`, which answer 404.
- After the first visit, every `/animals` timing is under 2 s. The first visit may take the grid's cold ~8 s.
- The home page holds the button's busy label once.

Stop if: another shelter's sponsor page answers 200, or `/animals` isn't faster. Roll back.
Rollback: step 3's.

### 5. The day's watch
    ssh root@$IP 'cd monsterpaws && docker compose -f docker-compose.prod.yml logs --since 15m worker app 2>&1 | grep -iE "fatal|error|facet grid" | tail -20'
    node scripts/error-report-counts.mjs now-1h now

Verify: no `fatal`, no `facet grid refresh failed`, and no new error report since step 3.
Rollback: step 3's, on a new report that names this deploy.

## Run
**Before the entry.** The first ship bar, on `b56ee6d`, failed one test twice:
- `tests/keepsake.test.ts`, "tells a page the sweep's own answer", 1012/1013.
- Its grant date of 2026-12-01 had passed, so it would have failed CI too. `637a2c0` pins the gift's start
  date.
- The second ship bar was green.
- The first `npm run e2e` stopped in `next build` with Next's `SecurityFatalError` upgrade notice. The retry
  built and passed. `npm audit` lists moderate advisories for `next` 16.0.0–16.4.4, fixed in 16.5.1. That's
  not this entry's change.

**Step 1, 16:13:57 UTC.** `IMAGE_TAG=a9338201cc5077bc39dd3ad3edf9776fc1ea99f2`, and the checkout was at
`124bdb3`. App and worker had been up 4 weeks on `a933820`. 8.0 GB free (68%). Health 200 on `a933820`.

**Step 2, 16:14:13–16:15:10 UTC.** Fast-forwarded to `f34425e`. App and worker were pulled at `637a2c0`. 19
migrations. All three containers still ran the old images.

**Step 3, 16:15:33–16:15:47 UTC.** `up -d app worker` took 12.3 s. All 180 probes answered `404`, the slowest
in 10.7 s. Health 200 on `637a2c0`, uptime 72 s.

**Step 4, 16:17:06 UTC.** C.A.R.E. `108801`, Spencer `35652`, another shelter `133981`:

    / 200 0.16s
    /animals 200 0.45s
    /animals?species=dog 200 0.32s
    /animals/108801 200 0.22s
    /animals/108801/sponsor 200 0.40s
    /animals/35652/sponsor 200 0.43s
    /animals/133981 200 0.35s
    /animals/127963 404 0.31s
    another shelter's sponsor 404
    /animals 0.39s, 0.23s, 0.29s, 0.30s, 0.49s

That is 0.23–0.49 s, against 6.5–19 s before. The home page held "Fetching animals" once.

**Step 5, 16:17:21 UTC.**
- No `fatal`, `error` or `facet grid` line in 15 minutes of app and worker logs.
- The worker logged its usual `INGEST_POLL_SCHEDULE=off` line.
- `error-report-counts.mjs now-1h now` returned no rows.

The 30-day count did show 1,061 browser reports from the app since 2026-11-09. They aren't this deploy's:
868 are React error #418, a hydration mismatch, 862 of them on animal detail pages (`doc/issues.md`, UI).

## Follow-ups
- The `next` 16.5.1 security update, in its own entry, as oplogs 0002 and 0003 were.
- Old images on the droplet: `a933820` stays for rollback, and five older pairs could go in an 0031-style entry.

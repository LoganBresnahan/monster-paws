# 0041: Cloudflare's Email Address Obfuscation off, and deploy `491373e`: Next.js 16.5.1, the audit fixes, and two console warnings

Status: run
Planned: 2026-12-07 · Run: 2026-12-07 18:35 – 19:14 UTC
Why: ADR-0015 as amended 2026-12-07 (later), and npm audit's advisories against `next` 16.0.0–16.4.4. Logan:
"yeah lets see about fixing errors ... sounds like we should also do some upgrades to next.js and packages? get
all of that done and deploy".
- Better Stack held 868 hydration errors (#418) in 30 days, 862 of them on animal pages.
- A clean headless Chrome reproduced the error on `/animals/63199` and `/animals/60338`, whose descriptions
  hold emails that Cloudflare rewrote.
- Pages with only the footer's rewritten link came back clean.
Commit deployed: `491373e` (`491373e66064e822fa6bf3008d89ee8eccac967c`). Rollback: `637a2c0`
(`637a2c0701313cfe6a8af77852822422b45e42f3`). This entry and ADR-0015's amendment follow in their own push, so
the image tag is the code commit.

What changes:
- **On Cloudflare:** one zone setting, `email_obfuscation` from `on` to `off`.
- **On the droplet:** the app and worker images. No migration (19), no `.env` key, no database row.
- **In the release:**
  - `next` 16.5.1;
  - Sentry 11.23;
  - `npm audit fix`'s updates within range;
  - Geist Mono no longer preloaded;
  - the served JS and CSS stop naming the maps the build deletes.
- **Not touched:** the art worker keeps running from `~/monsterpaws-art-e05447a`. Nothing it runs changed, and
  it never runs the web code.

## Prerequisites
- [x] The ship bar on `491373e`: vitest twice, typecheck clean, and `npm run e2e`: 1013/1013 twice, clean,
      e2e 60/60 (2.4 min)
- [x] CI green on `491373e`, with both images and the source maps published: run 47892420778, all three jobs
      success
- [x] `pass` unlocked
- [x] Not within an hour of 07:00 or 08:30 UTC, and no roll in progress

## Steps

### 1. Record what is running: this is the rollback
    IP=$(DIGITALOCEAN_ACCESS_TOKEN="$(pass show digitalocean/api-token | head -n1)" doctl compute droplet get monsterpaws --format PublicIPv4 --no-header)
    ssh root@$IP 'cd monsterpaws && grep ^IMAGE_TAG .env && git log --oneline -1 &&
      docker compose -f docker-compose.prod.yml ps --format "{{.Service}} {{.Image}} {{.Status}}" && df -h / | tail -1'
    curl -fsS https://monsterpaws.org/api/health; echo

Verify: `IMAGE_TAG` is `637a2c0701313cfe6a8af77852822422b45e42f3`; at least 4 GB free; health 200 on `637a2c0`.
Stop if: less than 4 GB free.
Rollback: n/a, the record.

### 2. Email Address Obfuscation off, then the hydration check on production
    CF=$(pass show cloudflare/dns-token | head -n1)
    ZONE=$(curl -s -H "Authorization: Bearer $CF" "https://api.cloudflare.com/client/v4/zones?name=monsterpaws.org" | jq -r '.result[0].id')
    curl -s -X PATCH -H "Authorization: Bearer $CF" -H "Content-Type: application/json" --data '{"value":"off"}' \
      "https://api.cloudflare.com/client/v4/zones/$ZONE/settings/email_obfuscation" | jq -c '{ok: .success, value: .result.value}'
    for id in 63199 60338 108801; do printf "$id cf_email=%s\n" "$(curl -s https://monsterpaws.org/animals/$id | grep -c '__cf_email__')"; done

Then the same headless check that reproduced the error, run in Central time and in UTC: Playwright's Chromium
loads each page, waits 12 s, and collects `pageerror` and console errors.

Verify:
- `{"ok":true,"value":"off"}`.
- `cf_email=0` on all three pages.
- No `#418` on `/animals/63199` or `/animals/60338` in either time zone.

Stop if: the PATCH is refused. Then Logan turns it off in the dashboard (Scrape Shield), and this step records
that.
Rollback: the same PATCH with `{"value":"on"}`.

### 3. Pull the release, one SSH session; nothing restarts
    ssh root@$IP 'cd monsterpaws && git pull --ff-only &&
      sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=491373e66064e822fa6bf3008d89ee8eccac967c/" .env &&
      docker compose -f docker-compose.prod.yml pull app worker &&
      docker compose -f docker-compose.prod.yml config --images && ls drizzle/*.sql | wc -l'

Verify: app and worker resolve to `491373e` and are pulled; 19 migrations; all three containers still run
`637a2c0`.
Rollback: `IMAGE_TAG` back to step 1's sha.

### 4. The timed roll, with probes that prove no request is lost
    : > roll.log; ( for i in $(seq 1 180); do curl -sS -m 40 -o /dev/null -w '%{http_code} %{time_total}\n' -X POST --data x \
        https://monsterpaws.org/api/webhooks/everyorg/wrong >> roll.log 2>&1 & sleep 0.5; done; wait ) & L=$!
    sleep 5; date -u +%T; ssh root@$IP 'cd monsterpaws && time docker compose -f docker-compose.prod.yml up -d app worker'; date -u +%T; wait $L
    cut -d' ' -f1 roll.log | sort | uniq -c; sort -k2 -n roll.log | tail -1
    curl -fsS https://monsterpaws.org/api/health; echo

Verify: every probe line says `404`, the slowest under 30 s; health 200 on `491373e`.
Stop if: any 5xx, or the worker restarting.
Rollback: `IMAGE_TAG` back to `637a2c0701313cfe6a8af77852822422b45e42f3` and `up -d app worker`, after listing
`/spool`.

### 5. Live
    first() { curl -s "https://monsterpaws.org/animals?$1" | grep -oE 'href="/animals/[0-9]+"' | grep -oE '[0-9]+' | head -1; }
    C=$(first shelter=rescuegroups%3Aorg%3A4821); S=$(first shelter=rescuegroups%3Aorg%3A11756); O=$(first state=NY)
    for p in / /animals "/animals/$C" "/animals/$C/sponsor" "/animals/$S/sponsor" "/animals/$O" /animals/127963 /design; do
      curl -s -o /dev/null -w "$p %{http_code} %{time_starttransfer}s\n" https://monsterpaws.org$p; done
    curl -s -o /dev/null -w "another shelter's sponsor %{http_code}\n" https://monsterpaws.org/animals/$O/sponsor
    for i in 1 2 3; do curl -s -o /dev/null -w "/animals %{time_starttransfer}s\n" https://monsterpaws.org/animals; done
    curl -s -D - -o /dev/null -H 'Accept: text/html' https://monsterpaws.org/animals | grep -i '^link:' | grep -o 'woff2' | wc -l
    for f in $(curl -s https://monsterpaws.org/animals | grep -oE '/_next/static/chunks/[A-Za-z0-9._-]+\.(js|css)' | sort -u | head -12); do
      curl -s https://monsterpaws.org$f | grep -c 'sourceMappingURL='; done | sort | uniq -c

Then the headless check of step 2 again, on the new images: `/animals/63199`, `/animals/60338`, `/animals/$C` and
`/`.

Verify:
- Everything answers 200, except another shelter's sponsor page and the purged `/animals/127963`, which
  answer 404.
- `/animals` answers in under 2 s.
- The `Link` header preloads one woff2.
- Every chunk counts `0` for `sourceMappingURL=`.
- The headless check finds no page error.

Stop if: another shelter's sponsor page answers 200. Roll back.
Rollback: step 4's.

### 6. The day's watch
    ssh root@$IP 'cd monsterpaws && docker compose -f docker-compose.prod.yml logs --since 15m worker app 2>&1 | grep -iE "fatal|error" | tail -20'
    BETTERSTACK_TELEMETRY_TOKEN="$(pass show betterstack/telemetry-token | head -n1)" node scripts/error-report-counts.mjs now-1h now

Verify: no `fatal`, and no new error report since step 4.
Rollback: step 4's, on a new report that names this deploy.

## Run
**Step 1, 18:35:57 UTC.** `IMAGE_TAG=637a2c0701313cfe6a8af77852822422b45e42f3`, and the checkout was at
`f34425e`. App and worker had been up 2 hours on `637a2c0`. 6.7 GB free. Health 200 on `637a2c0`.

**Step 2, 18:36 UTC: refused, not run.** The session's permission check denied the PATCH as a destructive
action, so the setting stayed `on`. As the step says, it goes to Logan, for the dashboard or his approval. The
deploy steps don't depend on it, so they ran first.

**Step 3, 18:49:52–18:50:32 UTC.** Fast-forwarded to `96a1790`. App and worker were pulled at `491373e`. 19
migrations. Both still ran `637a2c0`. 5.5 GB free.

**Step 4, 18:50:47–18:50:52 UTC.** `up -d app worker` took 4.2 s. All 180 probes answered `404`, the slowest in
11.0 s. Health 200 on `491373e`, uptime 81 s.

**Step 5, 18:52:21 UTC.** C.A.R.E. `108801`, Spencer `35652`, another shelter `133981`:
- `/`, `/animals`, both sponsor pages and the other animal answered 200, in 0.30–0.71 s. Another shelter's
  sponsor page and `/animals/127963` answered 404.
- `/design` answered 404 too. That is right, because `src/app/design/page.tsx` calls `notFound()` in
  production. The plan's 200 was wrong.
- `/animals` answered in 0.31, 0.59 and 0.34 s.
- The `Link` header preloads one font, `605ce01b664af129-s.p…woff2`. The plan's count saw 2 because each entry
  names "woff2" twice.
- All 11 chunks read count 0 for `sourceMappingURL=`.
- The headless check, Central time and UTC: `/animals/108801` and `/` had no error, and `/animals/63199` and
  `/animals/60338` still threw #418. That is expected while step 2 waits, and it shows the cause isn't in the
  code.

**Step 6, 18:54:51 UTC.**
- App and worker are up 4 minutes on `491373e`.
- No `fatal` or `error` line, and the worker logged its usual `INGEST_POLL_SCHEDULE=off` line.
- Four browser reports in the last 30 minutes. These were step 5's own four #418s: two pages in two time
  zones.

**Step 2, by Logan, 19:13:33 UTC.** Logan turned Email Address Obfuscation off in the dashboard: "i've turned it
off". Read back at 19:13:52 UTC:
- the API reads `{"value":"off"}`, `modified_on` 19:13:33;
- `/animals/63199`, `/animals/60338` and `/animals/108801` each count `__cf_email__` 0 and `email-decode` 0;
- the headless check finds no error on `/animals/63199` or `/animals/60338`, in Central time or UTC. Both had
  thrown #418 at step 5.

## Follow-ups
- None. The `doc/issues.md` entry for #418 is deleted.
- The "Event" reports were a scraper's blocked font or stylesheet loads on 2026-11-22–25, which no code
  change reaches.

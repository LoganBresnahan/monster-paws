# 0041: Cloudflare's Email Address Obfuscation off, and deploy `491373e`: Next.js 16.5.1, the audit fixes, and two console warnings

Status: planned
Planned: 2026-12-07 · Run: —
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
- [ ] CI green on `491373e`, with both images and the source maps published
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

## Follow-ups

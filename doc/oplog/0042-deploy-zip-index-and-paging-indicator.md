# 0042: Deploy `6bc44e0`: the zip radius's index and cached zip list, and the paging buttons' "Fetching…"

Status: run
Planned: 2026-12-07 · Run: 2026-12-07 20:42 – 20:58 UTC
Why: ADR-0015 as amended 2026-12-07 (third). Logan: "yes please", to both zip fixes and deploying them with the
paging indicator. On 2026-12-07 a page with a zip took 12–25 s first and 4–12 s after.
Commit deployed: `6bc44e0` (`6bc44e05fd68c6450f04100e8f9a426ef5e513d6`). Rollback: `491373e`
(`491373e66064e822fa6bf3008d89ee8eccac967c`). This entry follows in its own push.

What changes on the droplet:
- the app and worker images;
- migration `0019`, which builds `animals_zip5_idx` on `left(postal_code, 5)` and analyzes `animals`. It adds no
  table, column or row.

The index build blocks writes to `animals` for its few seconds, and only the nightly poll writes there.
Webhooks and donations don't touch it. The art worker on this box keeps running from
`~/monsterpaws-art-e05447a`: nothing it runs changed.

## Prerequisites
- [x] The ship bar on `6bc44e0`: vitest twice, typecheck clean, and `npm run e2e`: 1013/1013 twice, clean,
      e2e 60/60 (2.5 min)
- [x] Migration `0019` rehearsed: applied to the dev database, 116,463 animals, with `npm run db:migrate` on
      2026-12-07. The index was there afterwards, and the zip query's plan read it.
- [x] CI green on `6bc44e0`, with both images and the source maps published: run 47914478355, all three jobs
      success
- [x] `pass` unlocked
- [x] Not within an hour of 07:00 or 08:30 UTC, and no roll in progress

## Steps

### 1. Record what is running: this is the rollback
    IP=$(DIGITALOCEAN_ACCESS_TOKEN="$(pass show digitalocean/api-token | head -n1)" doctl compute droplet get monsterpaws --format PublicIPv4 --no-header)
    ssh root@$IP 'cd monsterpaws && grep ^IMAGE_TAG .env && git log --oneline -1 &&
      docker compose -f docker-compose.prod.yml ps --format "{{.Service}} {{.Image}} {{.Status}}" && df -h / | tail -1'
    curl -fsS https://monsterpaws.org/api/health; echo

Verify: `IMAGE_TAG` is `491373e66064e822fa6bf3008d89ee8eccac967c`; at least 4 GB free; health 200 on `491373e`.
Stop if: less than 4 GB free.
Rollback: n/a, the record.

### 2. Pull the release, one SSH session; nothing restarts
    ssh root@$IP 'cd monsterpaws && git pull --ff-only &&
      sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=6bc44e05fd68c6450f04100e8f9a426ef5e513d6/" .env &&
      docker compose -f docker-compose.prod.yml pull app worker &&
      docker compose -f docker-compose.prod.yml config --images && ls drizzle/*.sql | wc -l'

Verify: app and worker resolve to `6bc44e0` and are pulled; 20 migration files; all three containers still run
`491373e`.
Rollback: `IMAGE_TAG` back to step 1's sha.

### 3. Migrate, while the old images serve
    ssh root@$IP 'cd monsterpaws && docker compose -f docker-compose.prod.yml run --rm --no-deps worker npx drizzle-kit migrate 2>&1 | tail -2;
      docker run -i --rm --env-file .env -v "$PWD/do-ca.crt:/ca.crt:ro" -e PGSSLROOTCERT=/ca.crt postgres:16-alpine sh -c "psql \"\$DATABASE_URL\" -At"' <<'SQL'
    SELECT count(*) FROM drizzle.__drizzle_migrations;
    SELECT indexdef FROM pg_indexes WHERE indexname = 'animals_zip5_idx';
    EXPLAIN SELECT id FROM animals WHERE status = 'available' AND left(postal_code, 5) IN ('60008','60077','60078','60153','60162','60534','60559','60611','60618','60647','60659','60680') AND listed_at IS NOT NULL ORDER BY listed_at DESC, id DESC LIMIT 27;
    SQL
    curl -fsS https://monsterpaws.org/api/health; echo

Verify:
- 20 migrations, read back, since npm notices can hide the success line (oplog 0023).
- The index's definition reads `left(postal_code, 5)`.
- The plan names `animals_zip5_idx`.
- Health still 200 on `491373e`.

Stop if: the migration fails. The transaction rolls back, and the old images keep serving.
Rollback: forward only, because the old code runs with the index in place. `DROP INDEX animals_zip5_idx` would
undo it.

### 4. The timed roll, with probes that prove no request is lost
    : > roll.log; ( for i in $(seq 1 180); do curl -sS -m 40 -o /dev/null -w '%{http_code} %{time_total}\n' -X POST --data x \
        https://monsterpaws.org/api/webhooks/everyorg/wrong >> roll.log 2>&1 & sleep 0.5; done; wait ) & L=$!
    sleep 5; date -u +%T; ssh root@$IP 'cd monsterpaws && time docker compose -f docker-compose.prod.yml up -d app worker'; date -u +%T; wait $L
    cut -d' ' -f1 roll.log | sort | uniq -c; sort -k2 -n roll.log | tail -1
    curl -fsS https://monsterpaws.org/api/health; echo

Verify: every probe line says `404`, the slowest under 30 s; health 200 on `6bc44e0`.
Stop if: any 5xx, or the worker restarting.
Rollback: `IMAGE_TAG` back to `491373e66064e822fa6bf3008d89ee8eccac967c` and `up -d app worker`, after listing
`/spool`. The index stays.

### 5. Live: zip pages, their next pages, and the paging buttons
    B=https://monsterpaws.org
    for q in "zip=60601&miles=25" "zip=90210&miles=25" "zip=10001&miles=50"; do
      curl -s -o p1.html -w "$q p1 %{time_starttransfer}s " "$B/animals?$q"
      N=$(grep -oE 'href="/animals\?[^"]*after=[^"]*"' p1.html | head -1 | sed 's/href="//; s/"$//; s/&amp;/\&/g')
      [ -n "$N" ] && curl -s -o /dev/null -w "p2 %{time_starttransfer}s" "$B$N"; echo; done
    first() { curl -s "$B/animals?$1" | grep -oE 'href="/animals/[0-9]+"' | grep -oE '[0-9]+' | head -1; }
    C=$(first shelter=rescuegroups%3Aorg%3A4821); O=$(first state=NY)
    for p in / /animals "/animals/$C" "/animals/$C/sponsor" /animals/127963; do curl -s -o /dev/null -w "$p %{http_code} %{time_starttransfer}s\n" $B$p; done
    curl -s -o /dev/null -w "another shelter's sponsor %{http_code}\n" $B/animals/$O/sponsor

Then in Playwright's Chromium: open `/animals?zip=10001&miles=50`, hold the next page's request for 3 s, and
click "Next 24 animals →". Read the link's status text and its box before the page arrives.

Verify:
- Zip pages answer in under 3 s, and their next pages in under 2 s.
- The pages answer as in 0041: 200, except `/animals/127963` and another shelter's sponsor page, which answer
  404.
- The held click shows "Fetching…", and the button keeps its size.

Stop if: a zip page is no faster. Read its plan before rolling back, since the index may be unused.
Rollback: step 4's.

### 6. The day's watch
    ssh root@$IP 'cd monsterpaws && docker compose -f docker-compose.prod.yml logs --since 15m worker app 2>&1 | grep -iE "fatal|error" | tail -20'
    BETTERSTACK_TELEMETRY_TOKEN="$(pass show betterstack/telemetry-token | head -n1)" node scripts/error-report-counts.mjs now-1h now

Verify: no `fatal`, and no new error report since step 4.
Rollback: step 4's, on a new report that names this deploy.

## Run
**Step 1, 20:42:43 UTC.** `IMAGE_TAG=491373e66064e822fa6bf3008d89ee8eccac967c`, and the checkout was at
`96a1790`. App and worker had been up 2 hours on `491373e`. 5.5 GB free. Health 200 on `491373e`.

**Step 2, 20:52:48–20:53:24 UTC.** Fast-forwarded to `b47e14a`. Both images were pulled at `6bc44e0`. 20
migration files. Both containers still ran `491373e`. 4.4 GB free.

**Step 3, 20:53:31–20:54:03 UTC.** `drizzle-kit migrate` ran. The SSH session's stdin went to `docker compose
run`, which attaches it, rather than to psql, so the read-back printed nothing. It was read again in a session of
its own, read-only:
- 20 migrations;
- `CREATE INDEX animals_zip5_idx ON public.animals USING btree ("left"(postal_code, 5))`;
- `animals` analyzed at 20:53:51 UTC;
- the plan reads `Index Scan using animals_zip5_idx`, then a top-N sort, estimating 739 rows where the walk had
  estimated 8,162.

Health stayed 200 on `491373e` throughout. Next time, use `run -T`, so the step reads back in one session.

**Step 4, 20:54:24–20:54:27 UTC.** `up -d app worker` took 2.5 s. All 180 probes answered `404`, the slowest in
8.4 s. Health 200 on `6bc44e0`, uptime 82 s.

**Step 5, 20:56:01 UTC.**

    zip=60601&miles=25 p1 8.54s p2 0.36s
    zip=90210&miles=25 p1 1.13s p2 0.36s
    zip=10001&miles=50 p1 0.74s p2 0.36s
    zip=60601&miles=25 p1 0.29s p2 0.26s

These were 12–25 s and 4–12 s before. The first 8.5 s filled the process's empty zip-list cache, which happens
once per start; the same query a minute later took 0.29 s.

`/`, `/animals`, `/animals/108801` and its sponsor page answered 200 in 0.26–0.39 s. `/animals/127963` and
another shelter's sponsor page answered 404.

Playwright, holding the next page's request 3 s: the held click on "Next 24 animals →" read `Fetching…` as its
status. Its box was 202×52 before and during. The page navigated to the `after=` URL. The script then timed out
waiting for `load`, which this machine never reaches on production pages: `static.cloudflareinsights.com`, where
Cloudflare's analytics module comes from, doesn't answer from here (curl timed out at 15 s). The site's own
behaviour isn't involved.

**Step 6, 20:57:37 UTC.** App and worker are up 3 minutes on `6bc44e0`. No `fatal`, `error` or `refresh failed`
line. No error report in the last 20 minutes.

## Follow-ups
- Old images off the droplet, on Logan's word ("yeah do the image cleanup afterwards"): oplog 0043.

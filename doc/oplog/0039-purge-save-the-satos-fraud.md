# 0039: Purge Save the Satos' 33 fake listings and the hijacked versions of its real ones

Status: run
Planned: 2026-12-07 · Run: 2026-12-07 15:51 UTC
Why: ADR-0038, on RescueGroups' notice of 2026-12-05 (info@rescuegroups.org to hello@, "Urgent: please remove
fraudulent listings for Save the Satos"). Read in production on 2026-12-07 in read-only transactions:
- The nightly of Dec 4 took in 20 of the 33 fake ids, and Dec 5's took the other 13.
- All 33 were visible until Dec 6's poll disappeared them at 07:38 UTC, each with its `org_url` set to the
  scammer's Google Form.
- 13 versions of 11 real Save the Satos animals, fetched Dec 4–5, embed the hijacked org profile. Each of those
  animals has a clean version from Dec 6 after it.
- No donation, contact, outreach row or embedding touches any of this.
Commit deployed: n/a

## Prerequisites
- [x] Logan's word: "purge" (2026-12-07), choosing ADR-0038's option over hiding only
- [x] Outside the nightly window and the 08:30 UTC backup: 12-07's log says `== exit 0` at 07:37 UTC
- [x] `pass` unlocked, for `doctl`
- [x] `HIJACK` set by hand in the shell: a case-insensitive regex built from the address, phone number and
      form-link host in RescueGroups' message, using `[^0-9]` and `[.]` rather than backslashes. It is never
      written into this file, because ADR-0038 keeps the hijacker's details out of this public repo.
- [x] The vault holds the 2026-12-07 pg_dump, which is the pre-purge copy:
      `rclone_r2 vault lsl r2:monsterpaws-vault/pgdump/` (infra.md, Recurring ops)

## Steps

### 1. Delete in one transaction, which aborts unless every count is exactly what was read
This is one SSH session. The fake ids come from RescueGroups' list, and the 13 version ids from the 2026-12-07
read. The script runs these checks before any delete:
- every fake animal is Save the Satos', already disappeared, and has no other source;
- every version carries the hijack and has a later clean version;
- the counts are 33 animals, 33 + 13 payloads and 66 + 11 events.

After the deletes it checks:
- each table shrank by exactly what was planned: `event_log` 77, `raw_payloads` 46, `animals` 33, and
  `animal_identities` and `animal_display` 33 each;
- nothing of the org's still matches `HIJACK`.

    IP=$(DIGITALOCEAN_ACCESS_TOKEN="$(pass show digitalocean/api-token | head -n1)" doctl compute droplet get monsterpaws --format PublicIPv4 --no-header)
    { printf '%s\n' "\\set hijack '$HIJACK'"; cat <<'SQL'; } | ssh root@$IP 'cd monsterpaws && docker run -i --rm --env-file .env -v "$PWD/do-ca.crt:/ca.crt:ro" -e PGSSLROOTCERT=/ca.crt postgres:16-alpine sh -c "psql \"\$DATABASE_URL\" -v ON_ERROR_STOP=1 -At -F \" \""'
    BEGIN;
    CREATE TEMP TABLE pat ON COMMIT DROP AS SELECT :'hijack'::text AS re;
    CREATE TEMP TABLE fake_ext (ext text PRIMARY KEY) ON COMMIT DROP;
    INSERT INTO fake_ext VALUES ('22962707'),('22962730'),('22962800'),('22962955'),('22962956'),('22962963'),('22962967'),('22962969'),('22963001'),('22963169'),('22963269'),('22963275'),('22963280'),('22963284'),('22963287'),('22963296'),('22963301'),('22963302'),('22963309'),('22963347'),('22966033'),('22966040'),('22966066'),('22966079'),('22966108'),('22966361'),('22966364'),('22966376'),('22966402'),('22966404'),('22966413'),('22966427'),('22966561');
    CREATE TEMP TABLE bad_versions (id bigint PRIMARY KEY) ON COMMIT DROP;
    INSERT INTO bad_versions VALUES (223164),(223217),(223322),(223377),(223409),(223415),(223416),(223436),(223660),(228346),(223661),(223673),(228371);
    CREATE TEMP TABLE fake_animals ON COMMIT DROP AS
      SELECT DISTINCT i.animal_id AS id FROM animal_identities i JOIN fake_ext f ON f.ext = i.external_id WHERE i.source = 'rescuegroups';
    CREATE TEMP TABLE counts_before ON COMMIT DROP AS SELECT
      (SELECT count(*) FROM event_log) AS ev, (SELECT count(*) FROM raw_payloads) AS raw, (SELECT count(*) FROM animals) AS an,
      (SELECT count(*) FROM animal_identities) AS ident, (SELECT count(*) FROM animal_display) AS disp;
    DO $$
    DECLARE n bigint[]; pattern text := (SELECT re FROM pat);
    BEGIN
      IF pattern IS NULL OR length(pattern) < 12 THEN RAISE EXCEPTION 'HIJACK is empty'; END IF;
      n := ARRAY[
        (SELECT count(*) FROM fake_animals),
        (SELECT count(*) FROM animals a JOIN fake_animals f USING (id) WHERE a.shelter_external_id = 'rescuegroups:org:10580'),
        (SELECT count(*) FROM animal_identities WHERE animal_id IN (SELECT id FROM fake_animals)),
        (SELECT count(*) FROM animal_identities WHERE animal_id IN (SELECT id FROM fake_animals) AND disappeared_at IS NULL),
        (SELECT count(*) FROM raw_payloads WHERE source = 'rescuegroups' AND external_id IN (SELECT ext FROM fake_ext)),
        (SELECT count(*) FROM raw_payloads r JOIN bad_versions b USING (id)
           WHERE r.source = 'rescuegroups' AND r.payload::text ~* pattern
             AND r.external_id IN (SELECT i.external_id FROM animal_identities i JOIN animals a ON a.id = i.animal_id
                                   WHERE a.shelter_external_id = 'rescuegroups:org:10580' AND i.source = 'rescuegroups')
             AND r.external_id NOT IN (SELECT ext FROM fake_ext)
             AND EXISTS (SELECT 1 FROM raw_payloads r2 WHERE r2.source = r.source AND r2.external_id = r.external_id
                           AND r2.fetched_at > r.fetched_at AND r2.payload::text !~* pattern)),
        (SELECT count(*) FROM event_log WHERE subject_type = 'animal' AND subject_id IN (SELECT id::text FROM fake_animals)),
        (SELECT count(*) FROM event_log WHERE subject_type = 'animal' AND data->>'rawId' IN (SELECT id::text FROM bad_versions)),
        (SELECT count(*) FROM embeddings WHERE subject_type = 'animal' AND subject_id IN (SELECT id::text FROM fake_animals)),
        (SELECT count(*) FROM donation_intents WHERE animal_source = 'rescuegroups' AND animal_external_id IN (SELECT ext FROM fake_ext))];
      IF n <> ARRAY[33,33,33,0,33,13,66,11,0,0]::bigint[] THEN RAISE EXCEPTION 'counts before: %, expected {33,33,33,0,33,13,66,11,0,0}', n; END IF;
    END $$;
    DELETE FROM event_log WHERE subject_type = 'animal' AND subject_id IN (SELECT id::text FROM fake_animals);
    DELETE FROM event_log WHERE subject_type = 'animal' AND data->>'rawId' IN (SELECT id::text FROM bad_versions);
    DELETE FROM embeddings WHERE subject_type = 'animal' AND subject_id IN (SELECT id::text FROM fake_animals);
    DELETE FROM raw_payloads WHERE source = 'rescuegroups' AND external_id IN (SELECT ext FROM fake_ext);
    DELETE FROM raw_payloads WHERE id IN (SELECT id FROM bad_versions);
    DELETE FROM animals WHERE id IN (SELECT id FROM fake_animals);
    DO $$
    DECLARE n bigint[]; b record; pattern text := (SELECT re FROM pat);
    BEGIN
      SELECT * INTO b FROM counts_before;
      n := ARRAY[
        b.ev - (SELECT count(*) FROM event_log), b.raw - (SELECT count(*) FROM raw_payloads), b.an - (SELECT count(*) FROM animals),
        b.ident - (SELECT count(*) FROM animal_identities), b.disp - (SELECT count(*) FROM animal_display),
        (SELECT count(*) FROM animal_identities WHERE source = 'rescuegroups' AND external_id IN (SELECT ext FROM fake_ext)),
        (SELECT count(*) FROM raw_payloads r WHERE r.source = 'rescuegroups' AND r.payload::text ~* pattern
           AND r.external_id IN (SELECT i.external_id FROM animal_identities i JOIN animals a ON a.id = i.animal_id
                                 WHERE a.shelter_external_id = 'rescuegroups:org:10580' AND i.source = 'rescuegroups')),
        (SELECT count(*) FROM animals a WHERE a.shelter_external_id = 'rescuegroups:org:10580' AND a::text ~* pattern),
        (SELECT count(*) FROM animal_display d JOIN animals a ON a.id = d.animal_id WHERE a.shelter_external_id = 'rescuegroups:org:10580' AND d::text ~* pattern)];
      IF n <> ARRAY[77,46,33,33,33,0,0,0,0]::bigint[] THEN RAISE EXCEPTION 'counts after: %, expected {77,46,33,33,33,0,0,0,0}', n; END IF;
      RAISE NOTICE 'purged: %', n;
    END $$;
    COMMIT;
    SQL

Verify:
- It prints `NOTICE:  purged: {77,46,33,33,33,0,0,0,0}` and `COMMIT`.
- Any `RAISE EXCEPTION` rolls the whole transaction back, and its counts go to Logan before anything else runs.

Rollback: none, because deleting is forward only. The 2026-12-07 08:30 UTC pg_dump in the vault holds the
pre-purge rows, and ADR-0038 decision 4 says a restore from it re-runs this purge.

### 2. Read back what the site shows, no database write
    for id in 127963 130848; do curl -s -o /dev/null -w "/animals/$id %{http_code}\n" https://monsterpaws.org/animals/$id; done
    curl -s 'https://monsterpaws.org/animals?shelter=rescuegroups%3Aorg%3A10580' | grep -c 'href="/animals/[0-9]'
    curl -s 'https://monsterpaws.org/animals?shelter=rescuegroups%3Aorg%3A10580' | grep -ci 'forms[.]gle'

Verify: both fake pages answer 404. The shelter's view still links its real animals, the same 11 (its count is
read from the page's own text). No form link appears.

## Run
**Prerequisites, 15:45 UTC.** The vault listed `pgdump/2026-12-07.sql.gz`, 372,513,320 bytes, written at 08:30
UTC. A read-only check with the same `HIJACK` matched exactly the rows planned:
- 46 of the org's 68 `raw_payloads`;
- 33 `animals` rows and 33 `animal_display` rows;
- all 13 of the pinned versions.

The script was rehearsed on the dev database. As written, it aborted at the first check with all-zero counts.
With that check off and ending in `ROLLBACK`, it aborted at the last check, so every statement parsed and ran.

**Step 1, 15:51:01–15:51:13 UTC, one SSH session.** The script piped was byte-identical to the rehearsed one
(`cmp`). The output:

    DELETE 66
    DELETE 11
    DELETE 0
    DELETE 33
    DELETE 13
    DELETE 33
    NOTICE:  purged: {77,46,33,33,33,0,0,0,0}
    DO
    COMMIT

**Step 2, 15:52 UTC.** `/animals/127963` and `/animals/130848` answered 404. The shelter's view linked 11
distinct animals and held no form link.

**Reply, 15:58 UTC.** Sent from Logan's Gmail in RescueGroups' thread. It says what was deleted, that the real
listings show the corrected details, and that copies remain only in the nightly backups. It also says the fakes
were visible from Dec 4 to Dec 6, that no donation was made to the shelter's animals through us, and that we
hotlink photos and so held no images.

## Follow-ups
- None. Backups keep the rows until deleted for another reason (ADR-0038 decision 4).

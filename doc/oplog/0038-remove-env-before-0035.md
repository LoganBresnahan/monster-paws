# 0038: Remove `.env.before-0035` from the droplet

Status: run
Planned: 2026-11-15 · Run: 2026-11-15 15:21 UTC
Why: oplog 0035's follow-up. The copy holds every production secret, and the deploy it was kept for has held six days. Rolling back 0035 now means setting `IMAGE_TAG` back to `221b6cdb5c97a8b731011b62807f1f11623f937f`, which 0035 records, so the copy no longer has a job
Commit deployed: n/a

## Prerequisites
- [x] Logan's word: "do it" (2026-11-15), after reading what the file holds
- [x] `pass` unlocked, for `doctl`
- [x] Outside the nightly window and the 08:30 UTC backup: 11-15's log says `== exit 0` at 07:39 UTC

## Steps

### 1. Delete the copy, but only if it matches the live `.env` apart from `IMAGE_TAG`
This is one SSH session. Nothing prints a value: the comparison prints only its verdict, and only the names of any keys that differ.

    IP=$(DIGITALOCEAN_ACCESS_TOKEN="$(pass show digitalocean/api-token | head -n1)" doctl compute droplet get monsterpaws --format PublicIPv4 --no-header)
    ssh root@$IP 'cd monsterpaws && ls -l .env .env.before-0035 | awk "{print \$1, \$NF}" &&
      grep ^IMAGE_TAG= .env.before-0035 && grep ^IMAGE_TAG= .env &&
      if diff <(grep -v ^IMAGE_TAG= .env) <(grep -v ^IMAGE_TAG= .env.before-0035) > /dev/null; then
        echo "same apart from IMAGE_TAG"; rm .env.before-0035; else
        echo "DIFFERS: kept"; diff <(grep -v ^IMAGE_TAG= .env | sed "s/=.*//") <(grep -v ^IMAGE_TAG= .env.before-0035 | sed "s/=.*//"); fi;
      ls -a | grep "^\.env"'

Verify:
- The copy's mode is `-rw-------`.
- Its `IMAGE_TAG` is `221b6cd…` and the live one is `a933820…`.
- `same apart from IMAGE_TAG` prints.
- The last listing names `.env` and no `.env.before-0035`.

If it prints `DIFFERS: kept`, nothing is deleted, and the key names it prints go to Logan before anything else happens. Any other `.env.*` in the listing is reported to him, not removed.
Rollback: none. Deleting is forward only, and the live `.env` holds every value the copy did.

## Run
**Step 1, 15:21:54 UTC, one SSH session.**
- Both `.env` and `.env.before-0035` were `-rw-------`.
- The copy's `IMAGE_TAG` was `221b6cdb5c97a8b731011b62807f1f11623f937f`, and the live one was `a9338201cc5077bc39dd3ad3edf9776fc1ea99f2`.
- It printed `same apart from IMAGE_TAG`, and the copy was deleted.
- The listing afterwards: `.env`, `.env.backup`, `.env.before-0001` and `.env.example`.

## Follow-ups
- `.env.before-0001` is the launch's copy of `.env`, from oplog 0001's step 3 (2026-10-27, mode 600). No entry has said to delete it. It holds the secrets as they stood before launch, so removing it is Logan's call, in an entry of its own.
- `.env.backup` stays: it's the live file `scripts/backup-db.sh` reads the vault key from. `.env.example` is the template.

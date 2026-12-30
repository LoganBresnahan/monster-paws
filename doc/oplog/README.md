# Op log — what we did to production

One entry per production operation (ADR-0023). Written **before** the work,
filled in **during** it, and **never edited after** — a correction or a
follow-up is a new entry that cites the old one.

Not this directory: how to do an operation *today* is `doc/infra.md`; *why*
is an ADR; the daily numbers brief is `doc/ops/` (ADR-0010 as amended).

## Entries

| # | Operation | Status | Run on |
| --- | --- | --- | --- |
| [0001](0001-production-launch.md) | Production launch, browse first: database, animal pages, the crew, worker, error reporting | run | 2026-10-27 |
| [0002](0002-next-security-hotfix.md) | Security hotfix: Next.js 16.2.12 → 16.3.8 on the live landing page, image tag pinned | run | 2026-09-30 |
| [0003](0003-next-16-4-3-hotfix.md) | Security hotfix: Next.js 16.3.8 → 16.4.3, the starter SVGs removed | run | 2026-10-27 |
| [0004](0004-deploy-previews-footer-outreach-schema.md) | Deploy `c45e085`: link previews, the profiles in the footer, the outreach schema (migrations 0012–0014) | run | 2026-10-27 |
| [0005](0005-poll-from-home-2026-10-28.md) | Poll from home: today's production poll through the tunnel, RescueGroups still refusing the droplet — crashed 1 h 29 min in, not rerun | run | 2026-10-28 |
| [0006](0006-poll-via-bridge-first-run.md) | Poll via the bridge, the first run by hand: the poll on the droplet, only RescueGroups' requests through home (ADR-0033) — the bridge proved, the poll out of memory at ~45k | run | 2026-10-28 |
| [0007](0007-deploy-poll-fixes-schedule-off.md) | Deploy `40cb846`: the poll fits the droplet, the droplet's schedule off (`INGEST_POLL_SCHEDULE=off`), the footer's six profiles | run | 2026-10-28 |
| [0008](0008-poll-via-bridge-on-40cb846.md) | Poll via the bridge on `40cb846`: the poll that turns health green — complete, 64,111 in 27 min | run | 2026-10-28 |
| [0009](0009-nightly-bridge-poll.md) | The nightly bridge poll: the restricted key, the droplet half, the Windows task (ADR-0033 decision 7) | run | 2026-10-28 |
| [0010](0010-arm-poll-heartbeat-and-health-monitor.md) | The first unattended night read (64,089, complete); the poll heartbeat 499765 and the health monitor 4995794 armed | run | 2026-10-29 |
| [0011](0011-models-bucket-first-objects.md) | The models bucket's first objects: the anatomy LoRA's checkpoints 1000, 1500 and 2000 to `monsterpaws-models` (ADR-0004 as amended 2026-10-29) | run | 2026-10-29 |
| [0012](0012-rerun-failed-nightly-2026-10-30.md) | A keyless check of whether RescueGroups still resets the droplet (the key now "public"); rerun the nightly that failed at 07:06 UTC with `terminated` after 131 pages; both Better Stack incidents resolved — the droplet still reset; the rerun's SSH connection dropped after 104 pages, so the fix comes first | run | 2026-10-30 |
| [0013](0013-rerun-nightly-with-retry.md) | Rerun the nightly with the retry (ADR-0033 as amended 2026-10-30): `scripts/poll-nightly.sh` by hand, the whole run up to three times; both Better Stack incidents resolved — complete on the first attempt, 64,400 in 26 min, health green | run | 2026-10-30 |
| [0014](0014-models-bucket-checkpoints-1250-1750.md) | Checkpoints 1250 and 1750 of the anatomy LoRA to `monsterpaws-models` (ADR-0004 as amended 2026-10-29) | run | 2026-10-30 |
| [0015](0015-models-bucket-run-2-checkpoints.md) | Checkpoints 1500, 2000, 2500 and 3000 of the anatomy LoRA's run 2 to `monsterpaws-models` (ADR-0004 as amended 2026-10-29) | run | 2026-11-01 |
| [0016](0016-bridge-ssh-drops-droplet-side.md) | Why the bridge's SSH connection drops: the droplet's sshd, docker and kernel lines for both drops (2026-10-30 14:21, 2026-11-02 07:09), and Better Stack's 11-02 incident; reads only (ADR-0033 as amended 2026-10-30) | run | 2026-11-02 |
| [0017](0017-staging-hooks-tunnel.md) | The staging webhook's tunnel: `staging-hooks.monsterpaws.org` to the dev server in `monsterpaws-dev`, one path, never the droplet (ADR-0027 as amended 2026-11-02) | run | 2026-11-02 |
| [0018](0018-bot-fight-mode-off.md) | Bot Fight Mode off for the zone, because it challenged Every.org's webhook; the click came before this entry was committed; two real staging deliveries landed (ADR-0027 as amended 2026-11-02) | run | 2026-11-02 |
| [0019](0019-deploy-donate-loop-production-webhook.md) | Deploy `cc8ca32`: the donate loop, the production webhook on the main domain, the error-report fix; opens nothing for a real donor; the first real gift recorded | run | 2026-11-02 |
| [0020](0020-purge-old-error-reports.md) | Old error reports purged, by lowering `errors_retention` to 1 day and restoring it; stopped at the scratch application, which refused 1 day. Nothing removed | abandoned | 2026-11-02 |
| [0021](0021-remove-test-gifts.md) | Remove Logan's test gifts, and close `/test-gift` | run | 2026-11-04 |
| [0022](0022-purge-old-error-reports-7-days.md) | Old error reports purged, by lowering `errors_retention` to 7 days; stopped at the scratch application, because the setting must be 90. Nothing removed | abandoned | 2026-11-03 |
| [0023](0023-deploy-webhook-hold-and-spool.md) | Deploy `12c451f`: Caddy holds a request during a roll, deliveries the database can't take go to a spool volume, migration `0016` (ADR-0027 as amended 2026-11-03) | run | 2026-11-04 |
| [0025](0025-deploy-site-and-share-page.md) | Deploy `0989a18`: the site's demo pages, the share page and the keepsake schema, with nothing painted | run | 2026-11-04 |
| [0026](0026-media-public-write-key-first-publish.md) | `monsterpaws-media` goes public through `media.monsterpaws.org`, and one crew pet's set is published for the Meta demo's share page (ADR-0036) | run | 2026-11-04 |
| [0027](0027-home-worker-role-and-tunnel-key.md) | The art worker's way in: the `home_worker` role and a restricted tunnel key | run | 2026-11-04 |
| [0028](0028-painting-chain-keys-and-sweep.md) | The painting chain's keys and the keepsake sweep on, with no shelter to paint for | run | 2026-11-04 |
| [0029](0029-spencer-grant-and-go-live.md) | Deploy `221b6cd`: Spencer's grant, the Sponsor button opens, and the first real donation | run | 2026-11-04 |
| [0030](0030-deploy-wording-before-the-outreach-wave.md) | Deploy `83b2bc9`: the wording and fixes, before the claimed-shelter wave | run | 2026-11-04 |
| [0031](0031-remove-old-images.md) | Remove old images from the droplet, before oplog 0029 pulls another | run | 2026-11-04 |
| [0032](0032-deploy-cat-town-opt-out.md) | Deploy `dea83ba`: Cat Town's opt-out, ahead of the go-live | run | 2026-11-04 |
| [0033](0033-minimum-tls-and-short-hsts.md) | Cloudflare's minimum TLS to 1.2, and a one-day HSTS | planned | — |
| [0034](0034-rerun-nightly-2026-11-08.md) | Rerun the nightly of 2026-11-08, which failed on two SSH drops and a RescueGroups 500 — complete on the third attempt after two more drops, 63,014 in 22 min, health green | run | 2026-11-08 |
| [0035](0035-care-grant-sponsor-opens.md) | Deploy `a933820`: C.A.R.E.'s grant, and the Sponsor button opens on its animals — open, and Logan's two donations painted and delivered | run | 2026-11-09 |
| [0036](0036-art-worker-back-after-wsl-update.md) | The art worker and its tunnel back up, after Windows Update's WSL 3.0.5.0 shut the box's VM down on 2026-11-10 — up at 16:23 UTC, and no painting was waiting | run | 2026-11-11 |
| [0037](0037-art-worker-heartbeat.md) | The art worker's heartbeat armed, and the worker moved onto `dabbae7`, which pings it (ADR-0010 as amended 2026-11-11) — heartbeat `530311` up, the worker on `~/monsterpaws-art-e05447a` | run | 2026-11-11 |
| [0038](0038-remove-env-before-0035.md) | Remove `.env.before-0035` from the droplet, only if it matches the live `.env` apart from `IMAGE_TAG` — matched and removed; `.env.before-0001` found, left for Logan | run | 2026-11-15 |
| [0039](0039-purge-save-the-satos-fraud.md) | Purge Save the Satos' 33 fake listings and the hijacked versions of its real ones, on RescueGroups' fraud notice (ADR-0038) — 77 events, 46 payloads and 33 animals deleted, and RescueGroups told | run | 2026-12-07 |
| [0040](0040-deploy-faster-animals.md) | Deploy `637a2c0`: `/animals` without counting every animal on every visit, and the home button's "Fetching animals…" (ADR-0015 as amended 2026-12-07) — rolled in 12.3 s with 180 probes and no 5xx, `/animals` 0.23–0.49 s from 6.5–19 s | run | 2026-12-07 |
| [0041](0041-email-obfuscation-off-and-deploy-next-16-5-1.md) | Cloudflare's Email Address Obfuscation off, and deploy `491373e`: Next.js 16.5.1, the audit fixes, two console warnings (ADR-0015 as amended 2026-12-07, later) — the setting off by Logan in the dashboard after the session's check refused it; #418 gone on both pages that threw it | run | 2026-12-07 |
| [0042](0042-deploy-zip-index-and-paging-indicator.md) | Deploy `6bc44e0`: the zip radius's index (migration 0019) and cached zip list, and the paging buttons' "Fetching…" (ADR-0015 as amended 2026-12-07, third) — zip pages 0.3–1.1 s from 12–25 s, next pages about 0.3 s | run | 2026-12-07 |
| [0043](0043-remove-old-images-after-0042.md) | Remove six old image pairs from the droplet, keeping `6bc44e0` and `491373e` — 12 GB free, from 4.4 GB | run | 2026-12-07 |
| [0044](0044-art-worker-back-after-memory-restart.md) | The art worker and its tunnel back up, after WSL ran out of memory and Logan restarted the box on 2026-12-29 — down 1 h 10 min, up at 17:01 UTC, and no painting was waiting; written after the run | run | 2026-12-29 |
| [0045](0045-art-worker-back-after-disk-compaction.md) | The art worker and its tunnel back up, after Logan restarted WSL on 2026-12-30 to compact its virtual disk — down 25 min, up at 15:47 UTC, and no painting was waiting | run | 2026-12-30 |

## Entry format

File: `NNNN-slug.md`, next free number, never reused.

```markdown
# NNNN: <operation, in words>

Status: planned | run | abandoned
Planned: YYYY-MM-DD · Run: YYYY-MM-DD HH:MM UTC (or —)
Why: <ADR-NNNN, roadmap item>
Commit deployed: <sha, or n/a>

## Prerequisites
- [ ] each thing that must be true before step 1, checked on the day

## Steps
### 1. <step>
    <exact commands — $IP never the address, $(pass show …) never a value>
Verify: <what proves it worked>
Rollback: <how to undo it, or "none — forward only" and why>

## Run
<added on the day: what happened at each step, output trimmed and redacted,
timings, anything that differed from the plan>

## Follow-ups
<new entries or roadmap carry-ins this produced>
```

Rules:
- A step with no **Verify** is not ready to run.
- Output pasted into **Run** is redacted first: no IP, no hostname of the
  database, no token, no connection string.
- Once `Status: run`, the file is frozen. Fix a mistake in a new entry.
- A procedure that appears in three entries graduates into `infra.md` or a
  skill (ADR-0023).
- An entry records one run and is never a template. A step that runs a
  procedure `infra.md` holds names it there, and copies nothing from an older
  entry, whose text may not be what ran: 0029's vault copy wasn't, and 0035
  copied it.

# 0044: The art worker and its tunnel back up, after WSL ran out of memory and Logan restarted the box

Status: run
Planned: not planned — written after the run, see Run · Run: 2026-12-29 17:00–17:03 UTC
Why: production's donations are painted only by the art worker on this box (ADR-0004 as amended 2026-10-05). At about 15:28 UTC on 2026-12-29 a script in the general Ubuntu distro used up the RAM and swap every distro shares (the `memory-fixer` chat's account; this distro's journal logs memory pressure from 15:28:17). Logan restarted the box for it: the VM went down at 15:51:51 UTC, and he installed the waiting Windows updates in the same restart, so they are not the cause. The tunnel and the worker don't come back by themselves (`doc/infra.md`, After a restart of this box)
Commit deployed: n/a — the worker restarts from the export it last ran, `~/monsterpaws-art-e05447a` (oplog 0037), whose `SHELTERS` equals topdog's

## Prerequisites
- [x] Logan's word: "yes pass is unlocked now", to restarting the dev database, the tunnel and the production art worker
- [x] `pass` unlocked: `pass show digitalocean/api-token | wc -c` printed 72
- [x] Outside the nightly window: 12-29's log says `== exit 0` at 07:36:56 UTC

## Steps
Every step is `doc/infra.md`, After a restart of this box, run as it stands there; nothing here copies it.

### 1. The list's step 1: the local database and Mailpit
Verify: `docker ps` shows both up.
Rollback: none needed — local only.

### 2. The list's step 2: `/gpu-health`
Verify: every roundtrip ok, 0 leaked, no crash event.
Rollback: none — a read, and the smoke's few seconds on the card.

### 3. The list's step 3: nothing already running, the hosts line, the export
Verify: no `ALREADY RUNNING`, both greps print 1, and the export printed is `~/monsterpaws-art-e05447a`.
Rollback: none — reads.

### 4. The list's step 4: the tunnel, from that export
Verify: the list's check prints `home_worker`.
Rollback: signal the tunnel's process by its exact PID from `ps`; never `pgrep -f`.

### 5. The list's step 5: the art worker, from that export, one worker
Verify: the list's three lines in this start's part of the log, the session's processes, and heartbeat `530311` up.
Rollback: the list's stop by session.

### 6. How many paintings were waiting
Verify: a read-only count, as `home_worker`, of keepsakes with no `art` fact, and production's `keepsake.sweep` lines since 15:00 UTC.
Rollback: none — reads.

## Run
- **This entry was written after the run**, not committed as `planned` before it (ADR-0023). The session started the worker straight from the list, and saw the rule only afterwards.
- **Step 1** (17:00): both containers up.
- **Step 2** (17:00): fit. Every roundtrip ok, 0 leaked, ~74.6 TFLOPS warm, no 6008/41/WHEA in 48 hours, 35.7 GB of Windows memory free. The Arc driver is still 32.0.101.9034, and WSL still 3.0.5.0.
- **Step 3** (17:00): nothing was running, both greps printed 1, and no new export was made.
- **Step 4** (17:00:33): the tunnel was started, ahead of step 2's smoke, and the check printed `home_worker`.
- **Step 5** (17:01:41): the log shows `art store bound to database defaultdb`, `art.generate registered (WORKER_MODE=art)` and `art heartbeat every 5 minutes; first beat sent`. `var/art-worker.sid` is 3438, and its session lists `npm run worker`, `sh -c tsx …`, tsx's node, the worker's node and esbuild. `var/art-worker-export` already named this export.
- **The heartbeat did its job**: `530311` opened an incident at 15:41:58 UTC while memory was short, which closed 45 s later, and another at 16:03:18, 12 minutes after the VM went down, which resolved at 17:01:45. The worker was down for 1 h 10 min.
- **Step 6** (17:02, after the start rather than before it): 7 keepsakes, the newest from 2026-11-09, and none without art. No `art.generate` job queued, and no `keepsake.sweep` line since 15:00 UTC. No painting had been waiting.

## Follow-ups
- The general Ubuntu's chats and their jobs are now held to 20 GB of the VM's 32 (set by the `memory-fixer` chat on 2026-12-29, which says Logan approved it), first set at 24 GB the same day. A painting needs about 10 GB in the VM and 22 GB free on Windows (`doc/infra.md`, Home GPU), and 20 GB leaves about 11 GB in the VM for this distro, Docker and the system. No painting has run under it yet. If one waits or is killed for memory, note the time.
- `doc/infra.md`'s restart list didn't say that running it needs an entry here, or that the waiting paintings are counted first, as oplog 0036 did. Its step 0 says both now, added in this entry's commit (Logan: "yes please").

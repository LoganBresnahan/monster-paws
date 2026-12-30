# 0045: The art worker and its tunnel back up, after Logan restarted WSL to compact its virtual disk

Status: planned
Planned: 2026-12-30 · Run: —
Why: production's donations are painted only by the art worker on this box (ADR-0004 as amended 2026-10-05). Logan shut WSL down on purpose at 2026-12-30 15:22:35 UTC to compact a virtual disk, and the tunnel and the worker don't come back by themselves (`doc/infra.md`, After a restart of this box)
Commit deployed: n/a — the worker restarts from the export it last ran, `~/monsterpaws-art-e05447a` (oplog 0044), whose `SHELTERS` equals topdog's

## Prerequisites
- [x] Logan's word: "lets get monster paws stuff back up" (2026-12-30)
- [ ] `pass` unlocked: `pass show digitalocean/api-token | wc -c` prints more than 0
- [x] Outside the nightly window: 12-30's log says `== exit 0` at 07:22:43 UTC

## Steps
Every step is `doc/infra.md`, After a restart of this box, run as it stands there; nothing here copies it.

### 1. The list's step 1: the local database and Mailpit
Verify: `docker ps` shows both up.
Rollback: none needed — local only.

### 2. The list's step 2: `/gpu-health`
Verify: every roundtrip ok, 0 leaked, no crash event.
Rollback: none — a read, and the smoke's few seconds on the card.

### 3. The list's step 0, its count: the paintings waiting, since 15:15 UTC
Verify: `log read`, and the last line's `stalled` if there is one.
Rollback: none — a read.

### 4. The list's step 3: nothing already running, the hosts line, the export
Verify: no `ALREADY RUNNING`, both greps print 1, and the export printed is `~/monsterpaws-art-e05447a`.
Rollback: none — reads.

### 5. The list's step 4: the tunnel, from that export
Verify: the list's check prints `home_worker`.
Rollback: signal the tunnel's process by its exact PID from `ps`; never `pgrep -f`.

### 6. The list's step 5: the art worker, from that export, one worker
Verify: the list's three lines in this start's part of the log, the session's processes, and heartbeat `530311` up. If step 3 counted paintings waiting, an `art.generate` line `"status":"painted"` for each, within the hour.
Rollback: the list's stop by session.

## Run

## Follow-ups

# 0043: Remove six old image pairs from the droplet, after oplog 0042

Status: run
Planned: 2026-12-07 · Run: 2026-12-07 20:58:43 – 20:59:05 UTC
Why: oplog 0042 left 4.4 GB free (82%). The droplet holds eight app and worker pairs, and infra.md's Recurring
ops says to keep the running one and the one before it. Logan: "yeah do the image cleanup afterwards".

What changes: twelve images deleted by exact tag. Nothing restarts, and no file, volume, log or `.env` is touched.
Rolling back past `491373e` would pull its image from GHCR again, which still holds every sha.

**Keep, from the 20:58 UTC read:**
- `6bc44e0`, running;
- `491373e`, the rollback;
- `caddy:2-alpine`, running;
- `postgres:16-alpine`, which oplogs read through;
- `postgres:16.4-alpine` and `rclone/rclone:1.68.2`, which `scripts/backup-db.sh` runs at 08:30 UTC.

**Remove:** the app and worker images of `637a2c0`, `a933820`, `221b6cd`, `dea83ba`, `83b2bc9` and `0989a18`.

## Prerequisites
- [x] Read 2026-12-07 20:58 UTC: `/` 25G, 20G used, 4.4G free, 82%. Docker: 25 images, 13.62 GB, 11.33 GB
      reclaimable. Compose names only `${IMAGE_TAG}` and `caddy:2-alpine`. The backup names the two images
      above.
- [x] Not within an hour of 07:00 or 08:30 UTC.

## Steps

### 1. Remove them by exact tag
`docker rmi` refuses an image a container uses, so a mistake here fails loudly. Every tag is spelled out in full,
so nothing kept can match.

    IP=$(DIGITALOCEAN_ACCESS_TOKEN="$(pass show digitalocean/api-token | head -n1)" doctl compute droplet get monsterpaws --format PublicIPv4 --no-header)
    ssh root@$IP 'df -h / | tail -1; for s in 637a2c0701313cfe6a8af77852822422b45e42f3 a9338201cc5077bc39dd3ad3edf9776fc1ea99f2 221b6cdb5c97a8b731011b62807f1f11623f937f dea83ba2f2726b96e7922afe4ce5843be4d4f345 83b2bc901e68e87b251d3f1a8e98ba228b5481d7 0989a18cf020f1211dde8a2d8dd2e24c1ef4ea2a; do
        docker rmi ghcr.io/loganbresnahan/monster-paws-app:$s ghcr.io/loganbresnahan/monster-paws-worker:$s > /dev/null && echo "removed $s"; done;
      df -h / | tail -1; docker images --format "{{.Repository}}:{{.Tag}}"; cd monsterpaws && docker compose -f docker-compose.prod.yml ps --format "{{.Service}} {{.Status}}"'
    curl -fsS https://monsterpaws.org/api/health; echo

Verify:
- six `removed` lines;
- free space about 13 GB or more;
- exactly the six kept images listed;
- all three containers up;
- health 200 on `6bc44e0`.

Stop if: a kept image is gone. Pull it again before anything else.
Rollback: `docker pull` the image by its tag. GHCR holds every sha.

## Run
**Step 1, 20:58:43–20:59:05 UTC, one SSH session.**
- Before: 25G, 20G used, 4.4G free, 82%.
- Six `removed` lines: `637a2c0`, `a933820`, `221b6cd`, `dea83ba`, `83b2bc9` and `0989a18`.
- After: 25G, 13G used, 12G free, 53%. That's a little under the 13 GB estimated, because the removed images
  shared layers with the kept ones.
- Images left: `6bc44e0` and `491373e`, app and worker, plus `postgres:16-alpine`, `caddy:2-alpine`,
  `rclone/rclone:1.68.2` and `postgres:16.4-alpine`.
- All three containers are up, app and worker for 4 minutes. Health 200 on `6bc44e0`.

## Follow-ups
- None. The next deploy's predecessor goes the same way (infra.md, Recurring ops).

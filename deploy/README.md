# Deploying the LAR stack

Written for whoever is standing the application up on a Linux server.

The repository holds two compose files, and the difference matters:

| File | Purpose |
|---|---|
| `docker-compose.yml` | **Development only.** Vite dev server, `node --watch`, source bind-mounted from the host. Must never face the internet. |
| `docker-compose.prod.yml` | **Production.** Client compiled to static files and served by nginx, no source mounts, no watch mode, every port bound to `127.0.0.1`. |

Nothing in the production stack is reachable from outside the host. A reverse
proxy on the host terminates TLS and routes to it.

```
internet ──▶ nginx :443 ──┬── /      ──▶ 127.0.0.1:3000   client (static)
                          └── /api   ──▶ 127.0.0.1:4000   API
                                              │
                                              └──▶ postgres (compose network)
```

## 1. Check what the server already runs

Skip this and you will collide with whatever is already there.

```bash
docker ps -a        # existing containers
sudo ss -tlnp       # what holds which port
df -h /             # the client build needs ~2 GB headroom
```

If 3000, 4000 or 5432 are taken, pick free ports in step 3 — `CLIENT_PORT`,
`SERVER_PORT`, `DB_PORT` — and change the two `proxy_pass` lines in
`deploy/nginx/lar.conf` to match.

## 2. Install Docker

```bash
sudo apt update && sudo apt install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"      # log out and back in for this to apply
```

## 3. Clone and configure

```bash
git clone https://github.com/Anzilna/BLR-Bank-Loan-Request.git
cd BLR-Bank-Loan-Request
cp .env.example .env
```

Edit `.env`. These must be set:

```bash
# Generate a fresh secret ON THE SERVER. Never reuse one from a laptop or
# another environment — a leaked signing key lets anyone mint a valid session
# for any user, including an administrator.
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

| Variable | Value |
|---|---|
| `JWT_SECRET` | the generated string (32+ characters, or the API refuses to start) |
| `DB_PASSWORD` | a strong, unique password — not the example one |
| `VITE_API_URL` | `/api` — **not** the localhost default, or every request fails in the browser |
| `SEED_ON_START` | `true` for the first boot only |
| `SEED_ADMIN_USERNAME` | the first administrator's username |
| `SEED_ADMIN_PASSWORD` | must satisfy the password policy; the seed rejects it otherwise |
| `TRUST_PROXY` | `1` when behind nginx, so the login throttle sees real client addresses |
| `CLIENT_PORT` / `SERVER_PORT` | free ports on this host |

## 4. Start it

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f server
```

Wait for `LAR API listening on port 4000`. Then check it from the host:

```bash
curl -s localhost:4000/api/health     # {"status":"ok","database":"connected"}
curl -sI localhost:3000               # 200
```

**Set `SEED_ON_START=false` in `.env` once the first boot has seeded**, then
`docker compose -f docker-compose.prod.yml up -d server`. Otherwise a restart
reintroduces reference values a bank has deliberately removed.

## 5. Reverse proxy and TLS

A certificate authority will not issue for a bare IP address, so this step
needs a domain pointed at the server.

```bash
sudo apt install -y nginx certbot python3-certbot-nginx

sudo cp deploy/nginx/lar.conf /etc/nginx/sites-available/lar
sudo sed -i 's/lar.example.com/YOUR.DOMAIN/g' /etc/nginx/sites-available/lar
sudo ln -s /etc/nginx/sites-available/lar /etc/nginx/sites-enabled/lar
```

The 443 block will not load before a certificate exists, so comment it out for
the first run, then:

```bash
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d YOUR.DOMAIN      # rewrites the config and adds TLS
```

Certbot installs a renewal timer. Confirm it with `sudo certbot renew --dry-run`.

## 6. Close the ports you no longer need

Once traffic goes through the proxy, the application ports should not be
reachable from the internet at all. In the EC2 security group, keep only:

| Port | Source |
|---|---|
| 22 | your own address — never `0.0.0.0/0` |
| 80 | `0.0.0.0/0` (redirect + certificate renewal) |
| 443 | `0.0.0.0/0` |

**Delete any rules for 3000, 4000, 8080 and 5432.** The compose file binds
those to loopback, so such rules grant nothing — but they will quietly start
exposing the application the day someone changes a port binding.

## Routine operations

```bash
# Update to the latest code
git pull && docker compose -f docker-compose.prod.yml up -d --build

# Back up the database — do this before any upgrade
docker exec lar-postgres pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "lar-$(date +%F).sql.gz"

# Back up attachments
docker run --rm -v blr-bank-loan-request_uploads:/u -v "$PWD":/b alpine \
  tar czf "/b/uploads-$(date +%F).tar.gz" -C /u .

docker compose -f docker-compose.prod.yml logs -f --tail 100
docker compose -f docker-compose.prod.yml down        # keeps the data volumes
```

`down -v` deletes the volumes, and with them every loan request and
attachment. There is no undo.

## Before a bank uses this for real

- **No automated backups.** The commands above are manual. Schedule them, and
  test a restore — an untested backup is not a backup.
- **Attachments live on a local Docker volume.** They are lost with the host.
  Move them to object storage for anything beyond a single server.
- **One API container.** The login throttle keeps its counters in process
  memory, so running a second replica halves its effectiveness. Move that
  state to Redis before scaling out.
- **No monitoring or alerting** of any kind is configured.
- See the main README for outstanding application-level work (DocuSign,
  email delivery, the collateral margin formula awaiting confirmation).

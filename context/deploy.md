# Deploy: cc.kimse.me on the char-sheet server

> **Since 2026-11-19 (evening): behind Caddy.** Caddy (systemd service, enabled at boot) owns ports 443/80 and serves
> **https://cc.kimse.me** (-> Character Creator on 127.0.0.1:3100) and **https://dnd.kimse.me** (-> char-sheet on
> 127.0.0.1:3000, `TRUST_PROXY=1`). Old https://cc.kimse.me:8443 links redirect. Caddy gets and renews both
> certificates itself (Let's Encrypt, contact irmakh@gmail.com in /etc/caddy/Caddyfile). Config: /etc/caddy/Caddyfile.
> Plan and checks: `context/caddy_plan.md`. Backups taken before: ~/hdd1/dnd-new-bk-20261119-caddy, cc-data/cc.db.before-caddy,
> dnd-new/.env.before-caddy, cc/.env.before-caddy, ~/iptables.before-caddy.
>
> Rollback: `sudo systemctl disable --now caddy`, put both .env.before-caddy files back, restart char-sheet and cc in
> their screens (the old certbot certificates are valid until about 2027-02-17).
>
> Everything below the line describes the first deploy (own HTTPS on 8443) and is kept as history; the restart
> procedure for cc is unchanged.

---

> Decided 2026-11-19: Character Creator runs on the same server as char-sheet (89.168.88.208), as plain
> `node server.js` in its own GNU screen session, serving **HTTPS itself on port 8443** (char-sheet holds 443/80).
> Address: **https://cc.kimse.me:8443**. Certificate: Let's Encrypt, certbot standalone, issued while char-sheet is
> stopped for about a minute (the way char-sheet's `renew-cert.sh` works).
>
> **Status:** first deploy done 2026-11-19 by Claude with the user's explicit permission for those commands: port 8443 in
> iptables (rule 9, saved; the Oracle security list already allowed it), certificate issued (char-sheet down ~10 s),
> key group ssl-cert, `.env` from the example, `npm ci --omit=dev`, running in screen `cc`.
>
> **Who does what:** Claude uploads files with `tools/deploy/upload.sh` (pscp) when asked. **Every server command
> below is run by the user**; Claude never runs server commands (same rule as char-sheet).

## Layout on the server

| Path | What |
|---|---|
| `/home/ubuntu/hdd1/cc/` | the app (no GOTCHA files): `server.js`, `server/`, `public/`, `package*.json`, `.npmrc`, `app.yaml`, `.env` |
| `/home/ubuntu/hdd1/cc-data/cc.db` | the app database (outside the app folder: it holds imported book data) |
| `/etc/letsencrypt/live/cc.kimse.me/` | the certificate |

char-sheet stays at `/home/ubuntu/hdd1/dnd-new/` and is not changed (only stopped briefly for the certificate).

## First deploy (user, on the server)

1. **Open port 8443.**
   - Oracle Cloud console → the instance's VCN → Security List → add an ingress rule: TCP, source `0.0.0.0/0`,
     destination port `8443`.
   - On the server (Oracle's Ubuntu images block ports in iptables):
     ```
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 8443 -j ACCEPT
     sudo netfilter-persistent save
     ```
     (Check with `sudo iptables -L INPUT --line-numbers` that it sits next to the rule for 443.)
2. **Certificate for cc.kimse.me** (char-sheet down about a minute):
   - In char-sheet's screen session: Ctrl+C to stop it.
   - `sudo certbot certonly --standalone -d cc.kimse.me`
   - Start char-sheet again in its screen: `node server.js`.
3. **Let the app (user ubuntu) read the key:**
   ```
   sudo chmod 755 /etc/letsencrypt/live /etc/letsencrypt/archive
   sudo chgrp ssl-cert /etc/letsencrypt/archive/cc.kimse.me/privkey*.pem   # same group as dnd.kimse.me; ubuntu is in it
   sudo chmod 640 /etc/letsencrypt/archive/cc.kimse.me/privkey*.pem
   ```
   (certbot keeps this group and mode for renewed keys.)
4. **Install and configure:**
   ```
   cd /home/ubuntu/hdd1/cc
   cp env.production.example .env      # check the values
   npm ci --omit=dev
   ```
5. **Start it** in its own screen session:
   ```
   screen -S cc
   cd /home/ubuntu/hdd1/cc && node server.js
   ```
   Detach with Ctrl+A, then D. The log line should say `listening on https port 8443`.
6. **Check:** open https://cc.kimse.me:8443, sign in as DM, import XPHB on the Books page.

## Updates

- Claude: `tools/deploy/upload.sh` when asked. It uploads **the last commit** (`git archive HEAD`), refuses when the
  app files have uncommitted changes, never sends `.env` or the database, and afterwards lists files on the server
  that the commit no longer has (it never deletes them).
- User, before the restart:
  - if the upload listed old files, remove them in `/home/ubuntu/hdd1/cc` (for example `public/history.html`,
    `public/js/history.js`, removed on 2026-11-20);
  - if `package.json` changed, `npm ci --omit=dev` in `/home/ubuntu/hdd1/cc`;
  - if `env.production.example` has a new setting, add it to `.env` (2026-11-20: `HOST=127.0.0.1` and
    `CHARSHEET_PUBLIC_URL=https://dnd.kimse.me`).
- Restart (below, or with the service). The database is copied by cc itself before any upgrade
  (`cc.db.before-v<N>-<date>` next to it in `/home/ubuntu/hdd1/cc-data`, the last five kept).
- Check: `curl -s https://cc.kimse.me/api/health` shows the new version.

## Run as a service (proposed, the user's server step)

`tools/deploy/cc.service` starts cc at boot and restarts it after a crash (today it runs by hand in screen `cc`, so a
reboot or crash leaves it down). To switch, on the server:

1. Stop cc in its screen (Ctrl+C) and close that screen (`exit`).
2. `sudo cp /home/ubuntu/hdd1/cc/cc.service /etc/systemd/system/cc.service` (upload it first, or paste it), then
   `sudo systemctl daemon-reload && sudo systemctl enable --now cc`.
3. Check: `systemctl status cc` and `curl -s https://cc.kimse.me/api/health`.
4. From then on, restart with `sudo systemctl restart cc`; logs: `journalctl -u cc -e`.

## Certificate renewal

- Let's Encrypt certificates last 90 days. Renew both domains together while char-sheet is stopped:
  Ctrl+C char-sheet → `sudo certbot renew` → `node server.js` in char-sheet's screen.
- Character Creator picks up the renewed files by itself within 12 hours (no restart needed).

## Known issues

- **Login lockout:** every Character Creator login used to reach char-sheet from this server's own address, so 25
  failed logins from anyone could lock everyone out. Fixed in cc (2026-11-20, not released yet): cc passes each
  person's address in `X-Forwarded-For`, which char-sheet believes because it runs with `TRUST_PROXY=1`. No
  char-sheet change.
- **If Character Creator cannot reach char-sheet** (server calling its own public address): add
  `127.0.0.1 dnd.kimse.me` to `/etc/hosts` on the server; the certificate still matches the name.
- **certbot's automatic renewal** (the timer it installed) uses standalone mode, which needs port 80; char-sheet holds
  port 80, so the automatic run fails for both domains, as before for dnd.kimse.me. Renew by hand as above (or in
  char-sheet's renew-cert routine) before the 90 days run out: first cc.kimse.me expiry is around 2027-02-17.

## Restarting Character Creator only (done 2026-11-19 with the user's go)

- Upload with `tools/deploy/upload.sh`; if `package.json` changed, `npm ci --omit=dev` in `/home/ubuntu/hdd1/cc`.
- In screen `cc`: `screen -S cc -p 0 -X stuff $'\003'`, wait until its node process is gone, then
  `screen -S cc -p 0 -X stuff 'node server.js\n'`. Never touch char-sheet's screen (`*.pts-0.instance-…`).
- Tell the two node processes apart by the screen they run in (works: cc screen pid from `screen -ls` → its shell
  `pgrep -P <screen>` → cc node `pgrep -P <shell> -f "node server.js"`), not by `/proc/<pid>/cwd` (readlink on it printed
  nothing on this server): the cc one is the child of the `cc` screen's shell (`ps -o pid,ppid,cmd`).
- Check: `curl -s https://cc.kimse.me/api/health` (the old `:8443` address only redirects now), and that
  char-sheet's node pid is unchanged.

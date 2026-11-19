# Plan: Caddy in front of char-sheet and Character Creator (both on port 443)

> Status: **DONE 2026-11-19 16:53 UTC** by Claude with the user's permission (both apps down ~15 s). Verified: both
> domains 200 with Caddy's certificates (to 2027-02-17, auto-renewed), http->https, :8443 redirect, char-sheet WebSocket
> 101, cc -> char-sheet internal OK, ports 3000/3100 closed from outside, HSTS sent. Not yet done: the cc change that
> forwards each user's address to char-sheet (request 1), and step 7 clean-up (certbot timer).

## Goal

- `https://cc.kimse.me` (no `:8443`) and `https://dnd.kimse.me`, both on port 443.
- Certificates for both domains obtained **and renewed automatically** by Caddy (no more stopping char-sheet).
- Visitors' real addresses still reach both apps (login lockouts must keep working per person).

## Now → after

```
NOW                                         AFTER
internet ─443/80─▶ char-sheet (own TLS)     internet ─443/80─▶ Caddy ─┬─ dnd.kimse.me ─▶ char-sheet  127.0.0.1:3000 (HTTP)
internet ─8443──▶ cc (own TLS)                                       └─ cc.kimse.me  ─▶ cc          127.0.0.1:3100 (HTTP)
                                                                     cc.kimse.me:8443 ─▶ redirect to https://cc.kimse.me
```

## What the code already supports (checked 2026-11-19)

- **char-sheet:** `TRUST_PROXY=1` in its `.env` makes it take the visitor's address from `X-Forwarded-For`
  (`lib/login-guard.js clientIp`, `server.js` line ~722). Without `SSL_KEY`/`SSL_CERT` it serves plain HTTP on `PORT`
  and does not start its port-80 redirect server. **No char-sheet code change needed.**
- **Character Creator:** without `SSL_KEY`/`SSL_CERT` it serves plain HTTP on `PORT`; `COOKIE_SECURE=1` keeps its
  session cookie HTTPS-only behind the proxy. **No change needed** for the switch itself.
- **Caddy** (2.5 and later) replaces an `X-Forwarded-For` header sent by a visitor with the visitor's real address,
  so the first address char-sheet reads cannot be forged through Caddy. Verified after the switch (step 6).

## Bonus: fixes cc's char-sheet request 1 (login lockout) too

With char-sheet trusting forwarded addresses, cc (which calls char-sheet directly on `127.0.0.1:3000`, not through
Caddy) can send each user's real address in `X-Forwarded-For`. Then char-sheet locks out the person who mistyped,
not everyone using cc. That needs a small **cc** change (forward the signed-in user's address on login calls), which
Claude makes and tests before the switch. Condition: port 3000 must never be reachable from the internet (step 1).

## Steps

### 0. Before (no downtime)

1. Backups: `cp -a ~/hdd1/dnd-new ~/hdd1/dnd-new-bk-<date>`; copy `~/hdd1/cc-data/cc.db`; save both `.env` files as
   `.env.before-caddy`; `sudo iptables-save > ~/iptables.before-caddy`.
2. cc change: forward the user's address to char-sheet on login (tests, deploy to cc as usual).

### 1. Check the firewall (no downtime)

- `sudo iptables -L INPUT -v -n --line-numbers`: confirm the broad `ACCEPT all` rules (2, 4, 6) are bound to the
  loopback/VPN interfaces only, so ports 3000 and 3100 stay closed to the internet. The Oracle security list must not
  allow them either.

### 2. Install Caddy (no downtime)

Official package repository (Ubuntu):
```
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
sudo systemctl disable --now caddy      # keep it off until the switch (ports 80/443 are still char-sheet's)
```

### 3. Caddy configuration (no downtime)

`/etc/caddy/Caddyfile`:
```
{
	email <the user's email for Let's Encrypt notices>
}

dnd.kimse.me {
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:3000 {
		flush_interval -1          # char-sheet's live updates (SSE) pass through at once
	}
}

cc.kimse.me {
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:3100
}

# Old links keep working.
cc.kimse.me:8443 {
	redir https://cc.kimse.me{uri} permanent
}
```
Check it: `caddy validate --config /etc/caddy/Caddyfile`. WebSockets (char-sheet's table) pass through without
extra settings. Request bodies are not limited, so char-sheet's large uploads keep working.

### 4. The switch (char-sheet and cc down ~1–2 minutes)

1. char-sheet `.env`: comment out `SSL_KEY` and `SSL_CERT`, set `PORT=3000`, add `TRUST_PROXY=1`.
   Restart char-sheet in its screen (Ctrl+C, `node server.js`).
2. cc `.env`: remove `SSL_KEY`/`SSL_CERT`, set `PORT=3100`, `COOKIE_SECURE=1`,
   `CHARSHEET_URL=http://127.0.0.1:3000`. Restart cc in screen `cc`.
3. `sudo systemctl enable --now caddy`, then `journalctl -u caddy -f` until both certificates are obtained.

### 5. Firewall after

- Keep 80 and 443 open (Caddy). Keep 8443 for the redirect, or remove its rule later.

### 6. Verify

- `https://dnd.kimse.me` and `https://cc.kimse.me` open with valid certificates; `https://cc.kimse.me:8443` redirects.
- char-sheet: sign in, the table's live updates (WebSocket/SSE), a large upload.
- cc: sign in through char-sheet, list characters, a preview + send on a test character.
- Real addresses: char-sheet's maintenance page (login activity) shows the real visitor address, not 127.0.0.1;
  a request with a forged `X-Forwarded-For` header through Caddy still shows the real address.
- From outside: `curl http://89.168.88.208:3000` and `:3100` must fail (closed).

### 7. Clean up (later)

- certbot's certificates and timer are no longer used: `sudo systemctl disable --now certbot.timer`
  (keep `/etc/letsencrypt` for a while as a fallback). `renew-cert.sh` in char-sheet becomes obsolete.
- Update `context/deploy.md` and char-sheet's notes (it now runs behind Caddy).

## Rollback (about 1 minute)

`sudo systemctl stop caddy`; put both `.env.before-caddy` files back; restart char-sheet and cc in their screens.
Everything is back as it is now (the certbot certificates are still valid until about 2027-02).

## Risks

- **Downtime** during step 4 (1–2 minutes; pick a time nobody is playing).
- **char-sheet now depends on Caddy running** (systemd starts it at boot; the two Node apps still start by hand in
  screen, as now).
- If Let's Encrypt cannot reach the server during step 4, Caddy retries; the rollback brings the old setup back.

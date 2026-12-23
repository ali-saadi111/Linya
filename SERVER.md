# Linya on your server

You need a Linux server with Docker, a domain that points to it, and a Gemini key from a project with billing on.

```bash
git clone https://github.com/ali-saadi111/Linya.git && cd Linya
./start.sh
```

It asks for your address and your key, creates the rest, and prints your links. Run it again after any change.

**Updating:** run `git pull && ./start.sh`. It keeps your domain, your key, the accounts, the used minutes and the collected emails.

**Firewall:** open TCP 80 and 443, TCP and UDP 3478, and UDP 49160 to 49660. The last ones are for calls on mobile networks. Group calls need more of them, so the range is wider than in version 2.

## If the server already has nginx

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;       # without these two lines calls can't connect
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

HTTPS is required. Without it browsers block the microphone.

## Behind a Cloudflare tunnel

For a server that can't open ports, such as one at home. You don't need `start.sh` or any open port here.

1. In Cloudflare, create a tunnel that runs on this server. Point its public hostname at `http://localhost:3000`.
2. In Cloudflare, open Realtime, TURN and create a key. It carries the voices when a network blocks a direct connection.
3. Run `cp .env.example .env && chmod 600 .env` and fill in:

```
GEMINI_API_KEY=...
OWNER_CODE=...                  # any long random text, for example from: openssl rand -hex 10
IP_HEADER=cf-connecting-ip      # gives each visitor their own daily limit instead of one for all
CLOUDFLARE_TURN_KEY_ID=...
CLOUDFLARE_TURN_TOKEN=...
```

Leave out the comments after the values. Then start it:

```bash
docker build -t linya .
docker run -d --name linya --restart unless-stopped --env-file .env -v linya-data:/app/.data -p 127.0.0.1:3000:3000 linya
docker logs linya    # "relay: Cloudflare is ready" and two "translator:" lines mean it works
```

To update, run `git pull`, build again, `docker rm -f linya`, and use the same `docker run` line. The data stays in the `linya-data` volume.

If the tunnel itself runs in Docker, start it with `--network host`, or `localhost` means its own container.

## Without Docker

Node.js 22.13 or newer: `npm ci && npm run build && npm start`, with the values from `.env.example` in `.env`. Calls on mobile networks also need a coturn relay with the same `TURN_SECRET`.

## Useful

- Log: `docker compose logs -f linya`. The lines starting with `translator:` say which model is used and what Google answered.
- Open your owner link once, then `/admin`. There you see the accounts, the used hours and the emails people left. You can give someone unlimited time, or make a link for a new password: Linya doesn't send emails.
- Everything is in one database, `.data/linya.db`. A copy is made every day in `.data/copies`, and the last seven are kept.
- Take a backup off the server now and then: `docker compose cp linya:/app/.data ./backup`
- To put a copy back: `docker compose stop linya`, replace `linya.db` with the copy, delete `linya.db-wal` and `linya.db-shm`, then start it again.
- `MONTHLY_HOURS` in `.env` stops the translation when the month's hours are used up, for everyone, also for people with no time limit. It counts call time, not people: an hour with six people in four languages is one hour here, but costs more at Google than an hour with two.
- Use one copy at a time: calls live in the memory of one program.

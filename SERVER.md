# Linya on your server

You need a Linux server with Docker, a domain that points to it, and a Gemini key from a project with billing on.

```bash
unzip linya-server.zip && cd linya
./start.sh
```

It asks for your address and your key, creates the rest, and prints your links. Run it again after any change.

**Updating from an earlier version?** Unzip over the old folder (answer `A` when it asks to replace files) and run `./start.sh`. It removes files that are no longer used, and keeps your domain, your key, the used minutes and the collected emails. If nginx is in front, compare its settings with the ones below.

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

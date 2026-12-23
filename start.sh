#!/usr/bin/env bash
# Sets Linya up and starts it. Run it again after changing .env or updating the files.
set -euo pipefail
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Docker is missing. Install it from https://docs.docker.com/engine/install/ and run this again."; exit 1; }
# Files of the first version that no longer belong here and would break the build.
rm -f 'images/family.jpg' 'images/work.jpg' 'SERWER.md' 'add-key.bat' 'app/api/local-reset/route.ts' 'app/api/rooms/[id]/join/route.ts' 'app/api/rooms/[id]/leave/route.ts' 'app/api/rooms/[id]/session/route.ts' 'app/api/rooms/route.ts' 'app/api/session/route.ts' 'app/api/waitlist/route.ts' 'app/app/page.tsx' 'app/auth/callback/route.ts' 'app/auth/signout/route.ts' 'app/call/page.tsx' 'app/plans/page.tsx' 'components/CallRoom.tsx' 'components/CreateCall.tsx' 'components/Header.tsx' 'components/HeroCall.tsx' 'components/HowItWorks.tsx' 'components/LanguageCheck.tsx' 'components/Left.tsx' 'components/LoginForm.tsx' 'components/Plans.tsx' 'components/ShareGuide.tsx' 'components/Subtitles.tsx' 'components/Translator.tsx' 'components/VoiceLine.tsx' 'lib/access.ts' 'lib/config.ts' 'lib/engine.ts' 'lib/invite-text.ts' 'lib/live.ts' 'lib/minutes.ts' 'lib/next-path.ts' 'lib/peer.ts' 'lib/person.ts' 'lib/server.ts' 'lib/supabase/client.ts' 'lib/supabase/server.ts' 'proxy.ts' 'scripts/test-db.mjs' 'supabase/schema.sql'
find app lib components scripts supabase -type d -empty -delete 2>/dev/null || true

touch .env; chmod 600 .env
get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
put() { local rest; rest=$(grep -vE "^$1=" .env || true); { [ -n "$rest" ] && printf '%s\n' "$rest"; printf '%s=%s\n' "$1" "$2"; } > .env.new; mv .env.new .env; chmod 600 .env; }
rand() { od -An -tx1 -N "$1" /dev/urandom | tr -d ' \n'; }

domain=$(get DOMAIN)
if [ -z "$domain" ] || [ "$domain" = "linya.twojadomena.pl" ]; then read -rp "Your address, for example call.example.com: " domain; fi
domain=${domain#http://}; domain=${domain#https://}; domain=${domain%%/*}; put DOMAIN "$domain"
if [ -z "$(get GEMINI_API_KEY)" ]; then read -rsp "Your Gemini key (it stays hidden while you paste): " key; echo; put GEMINI_API_KEY "$key"; fi
[ -n "$(get TURN_SECRET)" ] || put TURN_SECRET "$(rand 24)"
[ -n "$(get OWNER_CODE)" ] || put OWNER_CODE "$(rand 10)"
[ -n "$(get MONTHLY_HOURS)" ] || put MONTHLY_HOURS 10
[ -n "$(get FREE_MINUTES)" ] || put FREE_MINUTES 5

# The relay must use this server's own address, not one of Docker's internal ones.
ip=$({ ip -4 route get 1.1.1.1 2>/dev/null || true; } | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1 || true); ip=${ip:-$(hostname -I | awk '{print $1}')}
put RELAY_IP "$ip"
if echo "$ip" | grep -qE '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.)'; then
  public=$(curl -4 -fsS --max-time 8 https://api.ipify.org || true) # behind another address, as at Amazon or Google
  [ -n "$public" ] && put RELAY_PUBLIC "--external-ip=$public/$ip"
else put RELAY_PUBLIC ""; fi

# Use the web server that is already here, if there is one.
if docker compose ps --services --status running 2>/dev/null | grep -qx caddy || ! { ss -ltn 2>/dev/null || netstat -ltn; } | grep -qE '[:.](80|443)[[:space:]]'; then docker compose --profile https up -d --build; own=1
else docker compose up -d --build; own=0; fi

echo; echo "Checking the translator..."; sleep 12
docker compose logs --no-log-prefix linya | grep "^translator:" | tail -2 || true
echo
echo "Linya:       https://$domain"
echo "For you:     https://$domain/?owner=$(get OWNER_CODE)   (open once, no time limit)"
echo "Accounts:    https://$domain/admin   (after the link above: no time limit for others, new passwords)"
echo "Compare:     https://$domain/check   (which model hears your language best)"
echo "Firewall:    open 3478 (TCP and UDP) and 49160-49660 (UDP)$([ $own = 1 ] && echo ', 80 and 443 (TCP)')"
[ $own = 1 ] || echo "Web server:  this server already uses port 80 or 443. Add the nginx lines from SERVER.md to your site."

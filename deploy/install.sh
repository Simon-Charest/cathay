#!/usr/bin/env bash
# Installs or updates Cathay on a Debian or Ubuntu server that uses nginx.
#
# scripts/deploy.ps1 uploads the game and runs this as root:
#
#   sudo bash deploy/install.sh --domain game.example.com --port 8000
#
# It is safe to run again for every update. It:
#   1. copies the game to /opt/cathay and runs it as the "cathay" service, under
#      its own user, on 127.0.0.1:PORT. If the new version does not start, the
#      previous one is put back;
#   2. gets a Let's Encrypt certificate, which certbot then renews by itself;
#   3. sets up the nginx site, and its line in the stream router if there is one.
#
# The high scores are in /var/lib/cathay, which updates never replace. If there
# are none yet, the ones sent with the game (data/high_score.txt) are used.

set -euo pipefail

domain=""
port=""
app_dir=/opt/cathay
service=cathay
service_file=/etc/systemd/system/cathay.service
webroot=/var/www/letsencrypt
score_dir=/var/lib/cathay
score_file="$score_dir/high_score.txt"

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nError: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
    case "$1" in
        --domain) domain="${2:?--domain needs a name}"; shift 2 ;;
        --port) port="${2:?--port needs a number}"; shift 2 ;;
        *) die "Unknown option: $1" ;;
    esac
done

[[ "$domain" =~ ^[A-Za-z0-9.-]+$ ]] || die "Give the name of the site with --domain"
[[ "$port" =~ ^[0-9]+$ ]] || die "Give a port number with --port"
[ "$(id -u)" -eq 0 ] || die "Run this as root, with sudo"

# nginx receives HTTPS on this local port when a stream router owns port 443.
tls_port=$((port + 1))
cert_dir="/etc/letsencrypt/live/$domain"
source_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$source_dir/src/server.js" ] && [ -f "$source_dir/data/strings.json" ] || die "The game was not found in $source_dir"

# --- Checks, before anything is changed --------------------------------------

say "Checking the server"

node_bin=""
for candidate in /usr/bin/node /usr/local/bin/node; do
    if [ -x "$candidate" ]; then
        node_bin="$candidate"
        break
    fi
done
[ -n "$node_bin" ] || die "Node.js 18 or later must be installed in /usr/bin or /usr/local/bin"
node_major="$("$node_bin" -p 'process.versions.node.split(".")[0]')"
[ "$node_major" -ge 18 ] || die "Node.js 18 or later is needed, but $node_bin is version $node_major"

systemctl is-active --quiet nginx || die "nginx is not running on this server"

if [ ! -f "$cert_dir/fullchain.pem" ] && ! getent hosts "$domain" >/dev/null; then
    die "$domain does not resolve yet. Create a DNS record that points to this server, then deploy again."
fi

port_open() {
    (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

# On the first installation, another program may already use one of the ports.
if [ ! -f "$service_file" ]; then
    for number in "$port" "$tls_port"; do
        if port_open "$number"; then
            die "Port $number is already used by another program. Choose another APP_PORT in .env."
        fi
    done
fi

# --- The game ----------------------------------------------------------------

say "Installing the game in $app_dir"

if ! id -u "$service" >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin "$service"
fi

rm -rf "$app_dir.new"
mkdir -p "$app_dir.new/data"
cp -r "$source_dir/public" "$source_dir/src" "$source_dir/package.json" "$app_dir.new/"
cp "$source_dir/data/names.json" "$source_dir/data/strings.json" "$app_dir.new/data/"
chown -R root:root "$app_dir.new"
chmod -R u=rwX,go=rX "$app_dir.new"

cat > "$service_file" <<EOF
# Written by Cathay's deploy/install.sh. The next deployment overwrites changes.
[Unit]
Description=Cathay web game
After=network.target

[Service]
User=$service
WorkingDirectory=$app_dir
ExecStart=$node_bin $app_dir/src/server.js
Environment=HOST=127.0.0.1
Environment=PORT=$port
Environment=HIGH_SCORE_FILE=$score_file
StateDirectory=cathay
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

if [ ! -e "$score_file" ] && [ -f "$source_dir/data/high_score.txt" ]; then
    echo "   No high scores here yet: using the ones sent with the game"
    install -d -m 0755 -o "$service" -g "$service" "$score_dir"
    install -m 0644 -o "$service" -g "$service" "$source_dir/data/high_score.txt" "$score_file"
fi

rm -rf "$app_dir.old"
if [ -d "$app_dir" ]; then mv "$app_dir" "$app_dir.old"; fi
mv "$app_dir.new" "$app_dir"

systemctl daemon-reload
systemctl enable --quiet "$service"
systemctl restart "$service"

is_healthy() {
    "$node_bin" -e "
        fetch('http://127.0.0.1:$port/api/high-scores')
            .then((response) => process.exit(response.ok ? 0 : 1))
            .catch(() => process.exit(1));
    "
}

started=0
for _ in $(seq 25); do
    if is_healthy; then
        started=1
        break
    fi
    sleep 0.2
done

if [ "$started" -ne 1 ]; then
    journalctl -u "$service" -n 20 --no-pager || true
    if [ -d "$app_dir.old" ]; then
        rm -rf "$app_dir"
        mv "$app_dir.old" "$app_dir"
        systemctl restart "$service" || true
        die "The new version did not start, so the previous one was put back."
    fi
    die "The game did not start."
fi

rm -rf "$app_dir.old"
echo "   The game answers on 127.0.0.1:$port"

# --- nginx -------------------------------------------------------------------

# On some servers, an nginx stream router owns port 443 and sends each site name
# to its own local port. The site then needs a line in the router's map.
stream_conf=""
stream_proxy_protocol=""
for file in /etc/nginx/streams-enabled/*.conf /etc/nginx/stream.conf /etc/nginx/conf.d/*.conf /etc/nginx/nginx.conf; do
    [ -f "$file" ] || continue
    if grep -qE '^[[:space:]]*ssl_preread[[:space:]]+on' "$file" &&
        grep -qE 'map[[:space:]]+[$]ssl_preread_server_name' "$file"; then
        stream_conf="$file"
        if grep -qE '^[[:space:]]*proxy_protocol[[:space:]]+on' "$file"; then
            stream_proxy_protocol=" proxy_protocol"
        fi
        break
    fi
done

if [ -d /etc/nginx/sites-available ]; then
    site_conf=/etc/nginx/sites-available/cathay
else
    site_conf=/etc/nginx/conf.d/cathay.conf
fi

ipv6=0
if [ -f /proc/net/if_inet6 ]; then ipv6=1; fi

# Writes the nginx site: with "http" to get the certificate, then with "https".
write_site() {
    local mode=$1
    local proxy="    location / {
        proxy_pass http://127.0.0.1:$port;
        proxy_set_header Host \$host;
    }"

    {
        echo "# Written by Cathay's deploy/install.sh. The next deployment overwrites changes."
        echo "server {"
        echo "    listen 80;"
        if [ "$ipv6" -eq 1 ]; then echo "    listen [::]:80;"; fi
        echo "    server_name $domain;"
        echo ""
        echo "    location /.well-known/acme-challenge/ {"
        echo "        root $webroot;"
        echo "    }"
        echo ""
        if [ "$mode" = https ]; then
            echo "    location / {"
            echo "        return 301 https://\$host\$request_uri;"
            echo "    }"
        else
            echo "$proxy"
        fi
        echo "}"

        if [ "$mode" = https ]; then
            echo ""
            echo "server {"
            if [ -n "$stream_conf" ]; then
                echo "    listen 127.0.0.1:$tls_port ssl$stream_proxy_protocol;"
            else
                echo "    listen 443 ssl;"
                if [ "$ipv6" -eq 1 ]; then echo "    listen [::]:443 ssl;"; fi
            fi
            echo "    server_name $domain;"
            echo ""
            echo "    ssl_certificate $cert_dir/fullchain.pem;"
            echo "    ssl_certificate_key $cert_dir/privkey.pem;"
            echo "    ssl_protocols TLSv1.2 TLSv1.3;"
            echo ""
            echo "$proxy"
            echo "}"
        fi
    } > "$site_conf.new"

    # Put the previous site back if nginx refuses this one, so that the other
    # sites of the server keep working.
    rm -f "$site_conf.before"
    if [ -f "$site_conf" ]; then cp -p "$site_conf" "$site_conf.before"; fi
    mv "$site_conf.new" "$site_conf"
    if [ -d /etc/nginx/sites-enabled ]; then
        ln -sf "$site_conf" /etc/nginx/sites-enabled/cathay
    fi

    if ! nginx -t -q; then
        rm -f "$site_conf"
        if [ -f "$site_conf.before" ]; then
            mv "$site_conf.before" "$site_conf"
        else
            rm -f /etc/nginx/sites-enabled/cathay
        fi
        die "nginx refused the site, so its previous configuration was put back."
    fi

    rm -f "$site_conf.before"
}

add_to_stream_router() {
    local escaped="${domain//./\\.}"
    local entry="        $domain 127.0.0.1:$tls_port;  # added by Cathay's deploy/install.sh"

    if grep -qE "^[[:space:]]*$escaped[[:space:]]+127\\.0\\.0\\.1:$tls_port;" "$stream_conf"; then
        return
    fi

    echo "   Adding $domain to the stream router in $stream_conf"
    # Kept outside the nginx folders, so that nginx never loads the copy.
    local backup
    backup="$(mktemp)"
    cp -p "$stream_conf" "$backup"
    sed -i "/^[[:space:]]*$escaped[[:space:]]/d" "$stream_conf"
    sed -i "/map[[:space:]]*[$]ssl_preread_server_name/a\\
$entry" "$stream_conf"

    if ! grep -qF "$domain 127.0.0.1:$tls_port;" "$stream_conf" || ! nginx -t -q; then
        cp -p "$backup" "$stream_conf"
        rm -f "$backup"
        die "The stream router could not be changed, so $stream_conf was put back."
    fi
    rm -f "$backup"
}

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
    ufw allow 80/tcp >/dev/null
    ufw allow 443/tcp >/dev/null
fi

if [ ! -f "$cert_dir/fullchain.pem" ]; then
    say "Getting a certificate for $domain"
    if ! command -v certbot >/dev/null 2>&1; then
        apt-get update -qq
        DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot
    fi
    mkdir -p "$webroot"
    write_site http
    systemctl reload nginx
    certbot certonly --webroot -w "$webroot" -d "$domain" \
        --non-interactive --agree-tos --register-unsafely-without-email \
        --deploy-hook "systemctl reload nginx" ||
        die "No certificate. Check that $domain points to this server and that port 80 reaches it."
fi

say "Setting up nginx"
write_site https
if [ -n "$stream_conf" ]; then add_to_stream_router; fi
systemctl reload nginx

say "Cathay is installed for https://$domain/"

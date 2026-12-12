# Faintly

Share text, code or logs through a temporary three-word link. No account required.
The service still uses the 0xbin repository, deployment names and client commands.

- **New paste** opens the editor at `/app` on the hosted service. Self-hosted instances open the editor directly at `/`. Use **?** for a short walkthrough.
- Choose **1h**, **1d** (default), **3d** or **Once**. Once requires an explicit reveal and expires unopened after three days.
- Unlisted pastes are readable by anyone with the link. Use the lock to encrypt sensitive text in your browser. Share the complete link including the key after `#`.
- Choose **Markdown** in the language menu for a rendered preview. Switch views with Ctrl+Shift+V or use the draggable split on wide screens. Shared Markdown opens rendered. Copy and download preserve the source. HTML and remote images stay inactive.
- **Create** copies the link and opens the viewer. A view-once link is consumed even if the key turns out to be wrong.
- **Faintly Live** (LiveBin) lets people edit together for up to 24 hours. The server can read room text even with a room password.

## Development

Prerequisites:

- Go 1.26
- Node.js 24 or newer and npm
- GNU Make

Install frontend dependencies and run the repository checks:

```text
npm --prefix web ci
make format
make lint
make test
make test-race
make test-e2e
make build
```

### Contributing

Keep changes focused and cover changed behavior with tests. Browser checks need
Chromium. Use synthetic examples and keep real paste contents and keys out of
logs, fixtures and screenshots. See [security reporting](SECURITY.md),
[product requirements](docs/PRD.md), [architecture](spec.md),
[HTTP API](docs/openapi.yaml) and [LiveBin protocol](docs/live-sharing-websocket.md).

The MIT-licensed word lists were independently curated from common English
words, inspired by [LocalSend](https://github.com/localsend) aliases without
copying its vocabulary. Review changes carefully. Tests verify 128 adjectives,
128 nouns and 2,097,152 unique adjective-adjective-noun paths.

## Command-line client

The separate Rust [`0xbin-cli`](https://github.com/0atxl/0xbin-cli) project is
a client for this service. It uses `https://0xbin.app` by default and can also
target a self-hosted instance.

Install it with Cargo:

```text
cargo install zeroxbin-cli
```

On Arch Linux, install the AUR package with an AUR helper:

```text
yay -S 0xbin-cli
# or: paru -S 0xbin-cli
```

The package is in the AUR, not an official Arch repository, so
`pacman -S 0xbin-cli` is not available. See the
[CLI release page](https://github.com/0atxl/0xbin-cli/releases) for release
archives and checksums.

## Self-hosting

0xbin runs as one container and stores its SQLite database in `/data`. Set the
public URL before starting so copied links use the correct host.

```text
cp .env.example .env
# Edit OXBIN_BASE_URL in .env for your public HTTPS URL.
docker compose up --build -d
```

Open `http://localhost:8080` for a local instance. Confirm service health with:

```text
curl --fail http://127.0.0.1:8080/health/live
curl --fail http://127.0.0.1:8080/health/ready
```

The named `0xbin-data` volume persists pastes and durable live-room state
through container recreation. Durable live state includes room documents,
expiry, lock state, and the hash of the creator capability. Active
participants, cursors, reconnect timers, and ordinary password-access sessions
remain process-local and are rebuilt or renewed after restart. For a bind mount
instead, replace the Compose volume with a host directory that is writable by
the container's non-root user. Run only one 0xbin container per SQLite data
directory; live rooms do not support multi-instance coordination.

Set `OXBIN_LIVE_ENABLED=false` before startup when the installation should
serve only ordinary pastes. This omits the live routes, hub, and frontend entry
point rather than running an unused collaboration service.

Set `OXBIN_CREATION_ENABLED=false` and recreate the container to stop new paste
and live-room creation during an incident. Existing paste reads, burn consumes,
and live sessions remain available. Configuration changes in `.env` take effect
after `docker compose up -d` recreates the container.

Compose publishes port 8080 on host loopback by default. Set
`OXBIN_HOST_BIND=0.0.0.0` only when the container should accept direct LAN or
public-host connections. When a reverse proxy connects through Docker, set
`OXBIN_TRUSTED_PROXIES` to that exact bridge gateway CIDR so rate limits use the
forwarded client address. Leave it empty for direct access.

### Reverse proxying live rooms

The live editor uses `GET /api/v1/live/{slug}/ws`. A reverse proxy must pass
through the WebSocket `Upgrade` and `Connection` headers, preserve the
`Origin` and room-session cookie, avoid response buffering on the WebSocket
route, and allow an idle timeout longer than the configured heartbeat interval
(the default heartbeat is 20 seconds; a 60-second or longer proxy timeout is
recommended). Keep the proxy and application on the same public HTTPS origin
so the `Secure`, `HttpOnly`, `SameSite=Strict` room cookie and origin check
continue to work.

Do not cache `/api/v1/live/*` responses or the HTML application shell, and do
not strip `Set-Cookie` from live create or unlock responses. The application
serves HTML with `Cache-Control: no-store`; each HTML build references
content-hashed JavaScript and CSS assets that may safely use a long immutable
cache lifetime. Deploy the binary and its embedded frontend together so a
reload cannot combine a new shell with an old, incompatible bundle.

### Upgrade and restart

```text
git pull
docker compose up --build -d
```

Database migrations run automatically at startup. Keep the volume mounted;
without it, all pastes and durable live-room state disappear when the container
is removed.

The current live identity/authority schema was revised in place before its
first public release. A database created by an earlier development build of
LiveBin is not an upgrade source: stop the service and create a fresh local
database instead. This exception applies only to the unreleased development
baseline; published migrations must never be rewritten.

On an ordinary restart, live documents, expiry, creator authority, and room
lock state survive. Presence and cursors disappear until browsers reconnect.
A normal browser profile reuses its room-scoped participant identity and last
nickname from local storage; a protected room may ask for its shared password
again because the ordinary access session is process-local. The separate
creator-capability cookie remains authoritative through room expiry when it is
still present. Clearing site data loses both participant continuity and creator
authority, and neither has a recovery flow.

## SQLite

0xbin uses the pure-Go `modernc.org/sqlite` driver, so local and container
builds do not require CGo. The embedded schema uses SQLite `STRICT` tables,
which require SQLite 3.37 or newer. Atomic consume operations use SQLite
`RETURNING`, available since SQLite 3.35. The bundled driver must therefore
provide SQLite 3.37 or newer.

## Licence

0xbin is released under the [MIT License](LICENSE).

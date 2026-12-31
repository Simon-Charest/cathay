# Cathay

A Node.js port of Cathay, a TI-99/4A Extended BASIC game by Barry Gibbins at Merlin Programs.
It needs Node.js 18 or later and has no other dependencies.

| Command | What it does |
| --- | --- |
| `npm start` | Plays in the terminal |
| `npm run web` | Starts the web version at http://127.0.0.1:3000 |
| `npm test` | Runs the unit tests, without a browser or sound (Node.js 20 or later) |

## Folders

- `public/`: the web site
- `public/game/`: the game rules, shared by the web and terminal versions
- `src/`: the terminal version and the web server
- `deploy/`: the installer that runs on the web server
- `tests/`: the unit tests
- `data/`: `names.json`, the original program, and `high_score.txt` once a
  score is saved

## Changing the names

Edit `data/names.json`: the hero, the princess, the temples, priests, masters,
mystics and dungeons. Titles such as Princess or Temple are added by the game.

You can also add or remove names. Each temple needs three priests and one master
of its own. `npm test` tells you if something is wrong with the file.

## Deploying

1. Create a DNS record for the site that points to the server.
2. Copy `.env.example` to `.env` and fill it in, except `PASSWORD`. The
   settings are explained in `scripts/deploy.ps1`. Git ignores `.env`: keep
   everything about the server there, and nowhere else.
3. Connect to the server once with `ssh`, and accept its key.
4. Run `.\scripts\create-deploy-user.ps1` once. It creates `LOGIN_NAME` on the
   server, using `ADMIN`, and saves a random password in `.env`.
5. Run `.\scripts\deploy.ps1`. Run it again for every update.

The script runs the unit tests, commits and pushes every change to GitHub,
uploads the game and runs `deploy/install.sh` on the server. That sets up the
`cathay` service, the nginx site and the HTTPS certificate. Use
`-Message "..."` to describe the changes. The server needs Debian or Ubuntu,
nginx, and Node.js 18 or later.

The high scores of the site are kept on the server, in
`/var/lib/cathay/high_score.txt`. The first deployment starts them with the ones
in `data/high_score.txt`. After that, each deployment replaces the local file
with the server's, so scores made on this computer are lost.

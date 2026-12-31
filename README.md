# Cathay

A Node.js port of Cathay, a TI-99/4A Extended BASIC game by Barry Gibbins at Merlin Programs.
It needs Node.js 18 or later and has no other dependencies.

## Gameplay

You have 128 days to find Princess Cixi and free her from the outlaws' dungeon.

You start in a temple, on a hidden map of 13 x 8 squares with 5 temples,
5 mystics, 2 dungeons and 25 bands of outlaws. Priests and masters are your helpers.

### Moving and looking
- W, A, S and D move you one square. The arrow keys look at a square without going there.
- Each costs a day.
- Looking tells you what is there, including the number of outlaws.

### Temples
- (A)dvice reveals a hidden temple, mystic or dungeon. It works once per temple.
- Every choice costs a day, even (L)eave.
- Each temple has only 3 priests and 1 master to offer, so you'll have to visit at least two temples. (H)elp gives you one helper at a time.

### Priests and masters
- Each priest or master counts as one helper against outlaws.
- You need both travelling with you: 3 priests and 1 master to defeat a mystic, 5 priests and 2 masters to open a dungeon.
- There are 15 priests but only 5 masters, so you lose if 11 priests or 4 masters die.
- In a battle you win, priests die first. If you lose the battle, all your helpers die.

### Fighting

#### Outlaws
- Outlaws come in bands of 5 to 20.
- You need at least a quarter as many helpers as outlaws to survive, and more than a third to lose nobody.
- There's always some luck: even with plenty of helpers, there's a 10% chance of losing the fight. You escape, but all your helpers die.
- With 7 helpers, you can take on any band, apart from that 10% risk.
- Winning a fight takes 2 to 4 days, on top of the day to move there.

#### Mystics
- Defeating a mystic takes 2 to 13 days.
- Without enough helpers, you have a 50% chance of being killed. Otherwise, you are sent somewhere else on the map.

### Dungeons
- The wrong dungeon costs time: there are two, and only one holds Princess Cixi. Opening the wrong one costs 2 to 4 days, but you keep your helpers.

### Score

| Event | Points |
| --- | --- |
| Rescue the princess | 1000, plus 70 per day left |
| Visit a temple or a dungeon for the first time | 300 |
| Defeat a mystic | 175 |
| A master joins you | 125 |
| A priest joins you | 75 |
| Each outlaw killed | 20 |
| Enter an empty square | 6 |
| A priest dies in a battle you win | -96 |
| A battle you win but lose helpers in (usually) | -175 |

The 20 best scores are kept. A * marks the games where the princess was rescued.

## Commands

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
- `data/`: `names.json`, `strings.json`, and `high_score.txt` once a score is saved. The original
  program is not published

## Languages

The game is in English and Canadian French. On the web site, the flag at the top
right, or the T key, changes the language at any time. The terminal version uses the computer's
language, or the one you choose: `npm start -- fr` or `npm start -- en`.

All the texts are in `data/strings.json`, in both languages:

- `*stars*` surround the titles and names shown in another colour.
- `{name}` is replaced by a value, and `{days:day|days}` by a singular or plural.
- `(A)dvice` means that the A key makes this choice. The keys must be the same in
  every language, so choose words that contain the letter: `(A)vis`.

To add a language, copy the whole `"en"` part, give it a language code such as
`"es"`, translate it, and add its flag to `public/flags/`. `npm test` checks that
nothing is missing, that the lines fit on a phone and that the keys are the same.

The flags are public domain drawings from Wikimedia Commons.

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

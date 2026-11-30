# VG3D (Voxel Gun 3D)

A blocky, pixel-art, first-person zombie shooter that runs in a browser, on a
phone (landscape, touch controls) or a computer (mouse and keyboard). No
install and no network: every texture, model and sound is generated in code.

## Playing it

**`dist/Private.html` is the whole game in one file.** Download it and open it
in a browser. On a phone: **Files → Downloads → tap `Private.html`**, then turn
the phone sideways.

The game opens on a **code lock**. Only a SHA-256 hash of the code is stored,
never the code itself, so it can't be read out of the files. It keeps casual
visitors out, but it is not real security: this repository is public, so the
game's source can be read on GitHub.

## Accounts

After the code, **sign up** with a player name (3-12 letters or numbers), a
**Gmail** address and a password (at least 4 characters), or **log in** with
your player name or your Gmail. You stay logged in until you press LOG OUT on
the menu. Each player keeps their own best score, coins, level, guns and stars.

There is no internet server behind the game, so accounts are saved in the
browser on that device: they don't carry over to another phone or browser,
and clearing the browser's data deletes them. The game never contacts Google
and doesn't check that the Gmail is really yours; one Gmail can only be used
for one account. Passwords are never saved, only a salted hash of each one,
and the Gmail address is saved only as a hash plus a hidden-letters hint.

## Arena - Military map

Survive waves of zombies inside a walled army base at night: green grass, grey
concrete walls all round, watchtowers with floodlights, a hangar, tents, a
truck, a parked tank, sandbag nests and crates you can jump onto. Each early
wave brings in new zombie types, so you have met all eight by wave 5. After
that the waves get bigger and tougher, with a Double Head Tank every fifth
wave. Kills sometimes drop ammo boxes and med kits.

You carry one gun in each of six slots (keys 1-6), chosen in the Armory:

| # | Gun | Slot | What it does |
| - | --- | ---- | ------------ |
| 1 | SMG | Primary | Fast automatic fire (starter) |
| 1 | Shotgun | Primary | 8 pellets per shot, best up close (starter) |
| 1 | Assault Rifle | Primary | Hard-hitting automatic fire (Gun Shop, 300 coins) |
| 2 | Voxelgun | Backup | Fires glowing cubes; never runs out of ammo |
| 3 | Combat Knife | Melee | Quick slashes; you run faster with it out |
| 4 | Flamethrower | Special | Short cone of fire that sets zombies alight |
| 5 | Sniper | Sniper | Scope in; each shot goes through up to 3 zombies |
| 6 | Flare Gun | Heavy | Lobs a flare that explodes and keeps burning |

| Zombie | How it fights |
| ------ | ------------- |
| Normal | Shambles at you with its arms out |
| Headless | Faster, flails wildly, no head to shoot |
| Crawling | Drags itself along the ground |
| Headless Crawling | A quicker crawler |
| Slime Slug | Slow, glows, spits slime from range (slows you down) |
| Spider | Very fast, pounces from a few metres away |
| Black Pigeon | Circles overhead and dive-bombs you |
| Double Head Tank | Huge and slow, slams the ground; its heads can be shot off |

Every zombie flashes red when it is hit, and each type has its own death
animation.

## Coins and levels

Every wave you clear pays coins (20, plus 5 for each wave number: wave 1 pays
25, wave 2 pays 30, and so on). Everything that scores points also earns XP,
and every **level up pays 100 coins**. Level 1 to 2 takes 300 XP, and each
level after that takes 150 more. Your level and XP bar show under your health
in game and next to your name on the menu.

## Armory

Open the **ARMORY** from the menu. On the left your soldier holds the gun you
are looking at; drag across him to turn him round. Every gun card shows which
slot it goes in: PRIMARY, BACKUP, MELEE, SPECIAL, SNIPER or HEAVY.

- **AVAILABLE GUNS**: the guns you own. **EQUIP** puts a gun in its slot (a
  green bar marks the equipped ones), and **UPGRADE** raises it from 1 star to
  2 (150 coins) and 3 (400 coins).
- **GUN SHOP**: guns to buy. The Assault Rifle costs 300 coins; buying it
  equips it as your Primary straight away.

| Gun | 2 stars | 3 stars |
| --- | ------- | ------- |
| SMG | +30% damage, 40 round mag | +65% damage, 48 rounds, faster |
| Shotgun | +27% damage, 8 shells | +55% damage, 10 shells, faster |
| Assault Rifle | +27% damage, 36 round mag | +55% damage, 40 rounds, faster |
| Voxelgun | +30% damage, 16 round mag | +65% damage, 20 rounds, faster |
| Combat Knife | +35% damage | +80% damage, longer reach, faster |
| Flamethrower | hotter flames, longer burn | hottest flames, more range |
| Sniper | +30% damage, 6 round mag | +70% damage, hits 4 zombies, faster |
| Flare Gun | +33% damage, bigger blast | +75% damage, huge blast, 2 flares |

## Controls

| | Phone | Computer |
| - | ----- | -------- |
| Move | Left thumb stick | WASD / arrows |
| Look | Drag on the right side | Mouse |
| Fire | FIRE button (drag it to aim while firing) | Left click |
| Jump | Arrow button | Space |
| Reload | Circle-arrow button | R |
| Scope (sniper) | Scope button | Right click (or F) |
| Switch gun | Tap the weapon bar | 1-6, mouse wheel, Q for last |
| Pause | Pause button | Esc |

**Settings**: look speed, volume, graphics (low / medium / high), field of
view, invert look, FPS counter.

## Working on it

```
cd private
npm install
npm run build                            # -> ../dist/Private.html
PRIVATE_CODE=<the code> npm test         # headless browser smoke test
PRIVATE_CODE=<the code> MODE=file TOUCH=1 npm test   # the built file, as a phone
```

For the source version, serve the repository root over http (for example
`python3 -m http.server`) and open `/private/index.html`.

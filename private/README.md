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
and clearing the browser's data deletes them.

Some phone browsers block saving altogether for a downloaded file, usually
when it is opened from the Files app. The game then says **SAVING IS OFF**:
everything still works (coins, XP, levels, guns and upgrades add up as you
play), but it all resets when you close the game. Opened from a web address
instead, the game can save normally. The game never contacts Google
and doesn't check that the Gmail is really yours; one Gmail can only be used
for one account. Passwords are never saved, only a salted hash of each one,
and the Gmail address is saved only as a hash plus a hidden-letters hint.

## Arena - Military map

Survive waves of zombies inside a walled army base at night: green grass, grey
concrete walls all round, watchtowers with floodlights, a hangar, tents, a
truck, a parked tank, sandbag nests and crates you can jump onto. Each early
wave brings in new zombie types, so you have met all eight by wave 5. After
that the waves get bigger and tougher, with a Double Head Tank every fifth
wave. Kills sometimes drop ammo boxes and health packs, and clearing a wave
gives back 20 health and 25 armor.

You carry one gun in each of six slots (keys 1-6), chosen in the Armory:

| # | Gun | Slot | Rarity | What it does |
| - | --- | ---- | ------ | ------------ |
| 1 | SMG | Primary | Common | Fast automatic fire (starter) |
| 1 | Shotgun | Primary | Common | 8 pellets per shot, best up close (starter) |
| 1 | Assault Rifle | Primary | Uncommon | Hard-hitting automatic fire (Gun Shop, 300 coins) |
| 2 | Voxelgun | Backup | Common | Fires glowing cubes; never runs out of ammo |
| 3 | Combat Knife | Melee | Common | Quick slashes; you run faster with it out |
| 3 | Battle Shovel | Melee | Uncommon | Heavy chops that hit 2 zombies at once (Gun Shop, 200 coins, from level 2) |
| 4 | Flamethrower | Special | Common | Short cone of fire that sets zombies alight |
| 5 | Sniper | Sniper | Common | Scope in; each shot goes through up to 3 zombies |
| 6 | Flare Gun | Heavy | Common | Lobs a flare that explodes and keeps burning |

**Rarity.** Every gun and gadget has a rarity, from most common to rarest:
Common (grey), Uncommon (green), Rare (blue), Legendary (gold), Mythical
(pink) and Transcendent (cyan). All the starting guns are Common. The colour
shows as a stripe on the gun's Armory card, on its name, and on the gun's name
in game.

**Gadgets.** Besides the guns you carry two gadgets, each in its own slot,
used with its own button and then recharging. Like the guns, they start at 1
star and can be upgraded to 3 in the Armory:

| Gadget | Slot | Rarity | What it does | Recharge |
| ------ | ---- | ------ | ------------ | -------- |
| Grenade | Throwable | Common | Bounces, then explodes (at once if it hits a zombie); 140 damage | 10 s |
| Medkit | Tool | Common | Heals 50 health on the spot (not when you are at full health) | 25 s |

**Health and armor.** The red bar is your health and the blue bar under it is
your armor. Armor starts full (100) and takes the damage first; once it is
gone, your health takes it.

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
level after that takes 150 more. **Level 2 unlocks the Battle Shovel** in the
Gun Shop, where it costs 200 coins. Your level and XP bar show under your
health and armor in game, and next to your name on the menu.

## Armory

Open the **ARMORY** from the menu. On the left your soldier holds the gun or
gadget you are looking at; drag across him to turn him round. Every card shows
which slot it goes in (PRIMARY, BACKUP, MELEE, SPECIAL, SNIPER or HEAVY for
guns; THROWABLE or TOOL for gadgets) and has a stripe in its rarity colour.

- **AVAILABLE GUNS** (GUNS on small screens): the guns you own. **EQUIP** puts
  a gun in its slot (a green bar marks the equipped ones), and **UPGRADE**
  raises it from 1 star to 2 (150 coins) and 3 (400 coins).
- **GUN SHOP** (SHOP): guns to buy. The Assault Rifle costs 300 coins. The
  Battle Shovel costs 200 coins, but shows a lock and can't be bought until
  you reach level 2. Buying a gun equips it straight away.
- **GADGETS**: the Grenade and the Medkit, with their damage, healing and
  recharge times. **UPGRADE** works the same as for guns: 150 coins for the
  2nd star and 400 for the 3rd.

| Gun or gadget | 2 stars | 3 stars |
| --- | ------- | ------- |
| SMG | +30% damage, 40 round mag | +65% damage, 48 rounds, faster |
| Shotgun | +27% damage, 8 shells | +55% damage, 10 shells, faster |
| Assault Rifle | +27% damage, 36 round mag | +55% damage, 40 rounds, faster |
| Voxelgun | +30% damage, 16 round mag | +65% damage, 20 rounds, faster |
| Combat Knife | +35% damage | +80% damage, longer reach, faster |
| Battle Shovel | +30% damage | +70% damage, hits 3 zombies, faster |
| Flamethrower | hotter flames, longer burn | hottest flames, more range |
| Sniper | +30% damage, 6 round mag | +70% damage, hits 4 zombies, faster |
| Flare Gun | +33% damage, bigger blast | +75% damage, huge blast, 2 flares |
| Grenade | +25% damage, bigger blast | +57% damage, huge blast, recharges in 8 s |
| Medkit | heals 65, recharges in 22 s | heals 80, recharges in 18 s |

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
| Throw a grenade | Grenade button | G |
| Use the medkit | Medkit button | H |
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

The test runs the game at Low graphics (`QUALITY=medium` or `high` to change
that): the headless browser draws everything in software and can run short of
memory on a small machine at higher settings.

For the source version, serve the repository root over http (for example
`python3 -m http.server`) and open `/private/index.html`.

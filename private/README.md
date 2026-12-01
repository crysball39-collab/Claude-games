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

| # | Gun | Slot | Rarity | What it does | How you get it |
| - | --- | ---- | ------ | ------------ | -------------- |
| 1 | SMG | Primary | Common | Fast automatic fire | Starter |
| 1 | Shotgun | Primary | Common | 8 pellets per shot, best up close | Starter |
| 1 | Assault Rifle | Primary | Uncommon | Hard-hitting automatic fire | Gun Shop, 300 coins |
| 1 | Combat Rifle | Primary | Uncommon | Accurate automatic fire | Gun Shop, 320 coins, level 2 |
| 1 | AK-47 | Primary | Rare | Heavy-hitting, with more kick | Gun Shop, 400 coins, level 3 |
| 1 | SWAT Rifle | Primary | Rare | Fast, accurate and quiet (suppressed) | Gun Shop, 450 coins, level 3 |
| 2 | Voxelgun | Backup | Common | Fires glowing cubes; never runs out of ammo | Starter |
| 2 | Revolver | Backup | Common | 6 big shots, then reload; never runs out of ammo | Starter |
| 2 | Fast Death | Backup | Rare | A very fast pistol with 44 rounds a clip | Gun Shop, 400 coins, level 4 |
| 3 | Combat Knife | Melee | Common | Quick slashes; you run faster with it out | Starter |
| 3 | Battle Shovel | Melee | Uncommon | Heavy chops that hit 2 zombies at once | Gun Shop, 200 coins, level 2 |
| 3 | Pickaxe | Melee | Uncommon | Strong swings | Gun Shop, 300 coins, level 2 |
| 4 | Flamethrower | Special | Common | Short cone of fire that sets zombies alight | Starter |
| 5 | Sniper | Sniper | Common | Scope in; each shot goes through up to 3 zombies | Starter |
| 5 | Hunger Bow | Sniper | Uncommon | Hold fire to draw, let go to shoot; never reloads | Gun Shop, 200 coins, level 2 |
| 6 | Flare Gun | Heavy | Common | Lobs a flare that explodes and keeps burning | Starter |
| 6 | Hydra | Heavy | Rare | Each shot is a burst of 3 fireballs for 1 round; 6 a clip | Gun Shop, 350 coins, level 5 |

The Pickaxe starts as iron and Fast Death as steel; upgrading either one
turns it gold at 2 stars and diamond at 3, icon and all. The Hunger Bow hits
harder the further it is drawn: a green bar under the crosshair shows a full
draw.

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

## A secret

There is a secret hidden in the arena. Look closely at the hangar gate marked
**07**.

<details>
<summary>How it works (spoilers)</summary>

- A **codepad** with a pulsing red light sits on the hangar wall, to the right
  of the 07 gate. Shoot it **25 times** with any gun (melee hits count too) and
  it blows out: the waves stop, every zombie drops, and the gate rolls up.
- Walk into the dark gateway. You come out on a **brown dirt trail between the
  trees**, in rain and thunder.
- The trail opens into a **big clearing** where the path splits round a small
  circle and joins up again. **Cut-down aspen trees** stand all round it, their
  pale bark covered in **black eye markings**, and in the circle **an aspen log
  lies next to a lamppost**.
- Walk to the **door** on the far side and a cutscene plays: the music starts,
  **vines wrap the log, and it stands up**. It has two vine legs, a vine for one
  arm and **a small log on vines** for the other.
- Then it **chases you through 8 rooms** (the room number shows at the top):
  1. fallen logs to jump;
  2. rows of trunks to weave between;
  3. deep mud that slows you right down (a dry strip runs along the right);
  4. two doors, one of them locked (a lantern hangs over the one that opens,
     and it changes every time);
  5. thorn patches that slow and hurt you, with a winding way between them;
  6. trees that fall across the way as you come;
  7. logs that roll across the room;
  8. a barricade of crates and one last log.

  It is never far behind: run clean and it hangs back a little, but every
  mistake brings it closer. **If it catches you, you die.** It keeps pace with
  the gun you are carrying, so a heavy gun doesn't make it harder.
- After room 8, a cutscene: you **jump the broken bridge**; it leaps after you,
  falls short and drops into the chasm.
- Keep walking to the **white, glitching light shaped like a door**. Go through
  it for **+1000 coins**, and you are back in the arena, where the waves start
  again. The codepad stays broken until your next game.

The chase music is an original piece made in code for this chase: a fast,
pounding, bass-heavy horror theme in a dark minor key.

</details>

## Coins and levels

Every wave you clear pays coins (20, plus 5 for each wave number: wave 1 pays
25, wave 2 pays 30, and so on). Everything that scores points also earns XP,
and every **level up pays 100 coins**. Level 1 to 2 takes 300 XP, and each
level after that takes 150 more. Levels also unlock guns in the Gun Shop:
level 2 the Battle Shovel, Hunger Bow, Pickaxe and Combat Rifle; level 3 the
AK-47 and SWAT Rifle; level 4 Fast Death; level 5 the Hydra. Your level and XP
bar show under your health and armor in game, and next to your name on the
menu.

## Armory

Open the **ARMORY** from the menu. On the left your soldier holds the gun or
gadget you are looking at; drag across him to turn him round. Every card shows
which slot it goes in (PRIMARY, BACKUP, MELEE, SPECIAL, SNIPER or HEAVY for
guns; THROWABLE or TOOL for gadgets) and has a stripe in its rarity colour.

- **AVAILABLE GUNS** (GUNS on small screens): the guns you own. **EQUIP** puts
  a gun in its slot (a green bar marks the equipped ones), and **UPGRADE**
  raises it from 1 star to 2 (150 coins) and 3 (400 coins).
- **GUN SHOP** (SHOP): guns to buy, with their prices (see the table above).
  A gun that needs a higher level shows a lock and its level until you reach
  it. Buying a gun equips it straight away.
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
| Combat Rifle | +24% damage, 35 round mag | +52% damage, 40 rounds, faster |
| AK-47 | +25% damage, 35 round mag | +50% damage, 40 rounds, faster |
| SWAT Rifle | +25% damage, 36 round mag | +50% damage, 40 rounds, faster |
| Revolver | +29% damage | +60% damage, faster, quicker reload |
| Fast Death | gold, +25% damage | diamond, +56% damage, faster |
| Pickaxe | gold, +36% damage, faster | diamond, +79% damage, hits 2 zombies |
| Hunger Bow | +27% damage, quicker draw | +60% damage, quicker draw, goes through 2 |
| Hydra | +27% damage, bigger blast | +64% damage, huge blast, faster |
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
| Shoot the bow | Hold FIRE to draw, let go to shoot | Hold and let go of left click |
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

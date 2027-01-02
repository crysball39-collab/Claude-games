"""Builds dist/ZombieTitan.mcaddon from the two packs, and dist/PlayerAI_Bridge.mcpack (the
optional pack that lets Players chat through an AI, for dedicated servers).

    python3 tools/build.py              regenerate textures/animations/particles/sounds, then package
    python3 tools/build.py --no-gen     package the packs as they are

The .mcaddon is a zip with one folder per pack (ZombieTitan_BP/, ZombieTitan_RP/); the .mcpack
has its pack's files at the top. Entries are written in a fixed order with a fixed timestamp,
so rebuilding unchanged packs gives byte-identical files.
"""
import json
import os
import re
import subprocess
import sys
import zipfile
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PACKS = os.path.join(ROOT, "packs")
DIST = os.path.join(ROOT, "dist")
OUT = os.path.join(DIST, "ZombieTitan.mcaddon")
PACK_DIRS = ("ZombieTitan_BP", "ZombieTitan_RP")
BRIDGE = "PlayerAI_Bridge_BP"
BRIDGE_OUT = os.path.join(DIST, "PlayerAI_Bridge.mcpack")
# What's drawn, moves and sounds: each writes files of its own, so they're run side by side. (Where one needs what another has written, AFTER says so.)
DRAWN = (
    "gen_textures.py",
    "gen_models.py",  # skeleton geometry; gen_skeleton_art.py paints its UV layout
    "gen_skeleton_art.py",
    "gen_animations.py",
    "gen_skeleton_anims.py",
    "gen_particles.py",
    "gen_items_art.py",
    "gen_creeper_art.py",
    "gen_creeper_anims.py",
    "gen_spider_art.py",
    "gen_spider_anims.py",
    "gen_omegafish_art.py",
    "gen_omegafish_anims.py",
    "gen_gum_art.py",
    "gen_gum_anims.py",
    "gen_doors_art.py",
    "gen_hotel_art.py",
    "gen_doors_anims.py",
    "gen_doors_audio.py",
    "gen_floor1_art.py",
    "gen_floor1_blocks.py",
    "gen_floor1_anims.py",
    "gen_floor1_audio.py",
    "gen_player_art.py",
    "gen_player_anims.py",
    "gen_glowite_art.py",
    "gen_crab_art.py",
    "gen_crab_anims.py",
    "gen_nuke_art.py",
    "gen_radiation_art.py",  # it borrows the radiation sign from gen_nuke_art.py
    "gen_nuke_anims.py",
    "gen_nuke_audio.py",
    "gen_fallout_art.py",
    "gen_tower.py",
    "gen_tower_art.py",
    "gen_tower_anims.py",
    "gen_dread.py",
    "gen_dread_art.py",
    "gen_dread_anims.py",
    "gen_golem_art.py",
    "gen_golem_anims.py",
    "gen_necrotitan_art.py",  # after gen_tower_art.py and gen_golem_art.py: it borrows from them
    "gen_necrotitan_anims.py",  # after the art: it reads the model
    "gen_piglin_ship.py",  # with towerkit.py, as the towers
    "gen_magmatizm_art.py",
    "gen_magmatizm_anims.py",  # after the art: it reads the model, and writes the timings magmatizm.js goes by
    "gen_soul_magmatizm_art.py",
    "gen_soul_magmatizm_anims.py",
    "gen_osmatron_art.py",
    "gen_osmatron_anims.py",  # after the art: it reads the model, and writes the timings osmatron.js goes by
    "gen_asmodeus_audio.py",
    "gen_asmodeus_art.py", "gen_asmodeus_anims.py", "gen_asmodeus_brood.py", "gen_asmodeus_ui.py",
    "gen_gilded_art.py",
    "gen_slingshot_art.py", "gen_slingshot_audio.py",
    "gen_villager_art.py",
)
AFTER = {
    "gen_necrotitan_anims.py": "gen_necrotitan_art.py",
    "gen_soul_magmatizm_art.py": "gen_magmatizm_art.py",
    "gen_asmodeus_ui.py": "gen_asmodeus_art.py",
}
# These take the longest: they're begun first
LONGEST = ("gen_asmodeus_audio.py", "gen_magmatizm_art.py", "gen_asmodeus_art.py", "gen_necrotitan_art.py", "gen_floor1_art.py", "gen_osmatron_art.py")
# And then all the rest, which add to the same files (lists of textures, blocks, names, sounds), one after the other in this order
DATA = (
    "gen_sounds.py",
    "gen_items_data.py",
    "gen_creeper_data.py",
    "gen_spider_data.py",  # after gen_creeper_data.py: both add to item_texture.json and the render controllers
    "gen_omegafish_data.py",  # after gen_spider_data.py: it adds to the same files
    "gen_gum_data.py",
    "gen_doors_data.py",  # after gen_items_data.py: it adds to terrain_texture.json and blocks.json
    "gen_floor1_data.py",  # after gen_doors_data.py: it adds to the texture lists, blocks.json and the render controllers
    "gen_player_data.py",  # after the others: it adds to item_texture.json and the render controllers
    "gen_glowite_data.py",  # it adds to the texture lists, blocks.json, sounds.json and the language files
    "gen_crab_data.py",  # it adds to the same files as gen_glowite_data.py
    "gen_everest.py",  # it adds to item_texture.json and the language files
    "gen_nuke_data.py",  # it adds to the texture lists, blocks.json, both sound files and the language files
    "gen_fallout_data.py",  # after gen_nuke_data.py: it adds to the same files
    "gen_tower_data.py",  # after gen_fallout_data.py: it adds to the same files
    "gen_staff.py",  # after the tower's: it borrows from them, and adds to the same files
    "gen_dread_data.py",  # after gen_tower_data.py: it borrows from it, and adds to the same files
    "gen_dread_staff.py",  # after gen_staff.py and the Dread Tower's: it borrows from them, and adds to the same files
    "gen_golem_data.py",  # after gen_dread_staff.py: it adds to the same files
    "gen_necrotitan_data.py",  # after gen_golem_data.py: it borrows from it, and adds to the same files
    "gen_soul_lava.py",  # after gen_dread_art.py: it borrows from it; it adds to the same files as the others
    "gen_serpent.py",  # after gen_soul_lava.py: it borrows from it
    "gen_magmatizm_data.py",  # after gen_soul_lava.py and gen_serpent.py: it borrows from them, and adds to the same files
    "gen_soul_magmatizm_data.py",  # after gen_magmatizm_data.py: it's made out of what that writes
    "gen_enchants.py",  # it adds to the same files
    "gen_osmatron_blocks.py",  # it adds to the same files
    "gen_osmatron_data.py",  # after the other three and gen_magmatizm_art.py: it borrows from them, and adds to the same files
    "gen_asmodeus_blocks.py",  # after gen_osmatron_blocks.py: it borrows from it, and adds to the same files
    "gen_asmodeus_data.py",  # after the others of his and gen_osmatron_data.py: it borrows from them, and adds to the same files
    "gen_gilded_data.py",  # after every titan's: it adds a rule to their files, and to the same lists as the rest
    "gen_slingshot_data.py", "gen_pepper.py",  # they add to the same lists
    "gen_villager_data.py",  # it adds to the same lists
)
GENERATORS = DRAWN + DATA
SKIP = re.compile(r"(^|/)(\.|__pycache__|Thumbs\.db$)")
STAMP = (2026, 1, 1, 0, 0, 0)


def run(g):
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", g)], check=True, stdout=subprocess.DEVNULL)


def generate():
    print("running", len(DRAWN), "generators of pictures, moves and sounds")
    left = sorted(DRAWN, key=lambda g: LONGEST.index(g) if g in LONGEST else len(LONGEST))
    done, doing = set(), {}
    with ThreadPoolExecutor(max_workers=max(1, min(4, os.cpu_count() or 1))) as pool:
        while left or doing:
            for g in [g for g in left if AFTER.get(g) is None or AFTER[g] in done]:
                left.remove(g)
                doing[pool.submit(run, g)] = g
            for f in wait(doing, return_when=FIRST_COMPLETED).done:
                f.result()  # (if it failed, so does all of it)
                done.add(doing.pop(f))
    for g in DATA:
        print("running", g)
        run(g)


def check_json(path):
    text = open(path, encoding="utf-8").read()
    # UI files may carry // comments, which Minecraft accepts
    json.loads(re.sub(r"(?m)^\s*//[^\n]*$", "", text))


def pack_files(pack, inside):
    """(name in the zip, path) for each file of a pack; `inside` puts them under the pack's folder."""
    base = os.path.join(PACKS, pack)
    if not os.path.isfile(os.path.join(base, "manifest.json")):
        sys.exit(f"{pack} has no manifest.json")
    files = []
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames.sort()
        for name in sorted(filenames):
            path = os.path.join(dirpath, name)
            arc = os.path.relpath(path, PACKS if inside else base).replace(os.sep, "/")
            if SKIP.search(arc):
                continue
            if name.endswith(".json"):
                check_json(path)
            files.append((arc, path))
    return files


def write_zip(out, files):
    tmp = out + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for arc, path in files:
            info = zipfile.ZipInfo(arc, STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(path, "rb") as f:
                z.writestr(info, f.read())
    os.replace(tmp, out)
    print(f"wrote {os.path.relpath(out, ROOT)}: {len(files)} files, {os.path.getsize(out) // 1024} KB")


def package():
    os.makedirs(DIST, exist_ok=True)
    write_zip(OUT, [f for pack in PACK_DIRS for f in pack_files(pack, True)])
    write_zip(BRIDGE_OUT, pack_files(BRIDGE, False))


if __name__ == "__main__":
    if "--no-gen" not in sys.argv[1:]:
        generate()
    package()

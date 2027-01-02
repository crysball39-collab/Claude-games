"""Validates the packs' JSON against Mojang's official schemas (dev tool).

    git clone --depth 1 https://github.com/Mojang/bedrock-samples
    python3 tools/validate.py path/to/bedrock-samples/metadata/json_schemas

Also checks that every file parses, that textures/geometry/animations/sounds
referenced between files exist, that the mobs use only fields their format knows
(tools/known_fields.json, from gen_known_fields.py) and their archers can reach
somebody, that what they hold doesn't go through them (tools/clearance.py), and that
manifests line up.
"""
import glob
import json
import os
import re
import struct
import sys

from jsonschema import Draft7Validator
from referencing import Registry, Resource

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
BRIDGE = os.path.join(ROOT, "packs", "PlayerAI_Bridge_BP")


def bpm_module(manifest, name):
    """The version of a script module a manifest depends on."""
    return next((d.get("version") for d in manifest["dependencies"] if d.get("module_name") == name), None)

problems = []


def load(path):
    s = open(path, encoding="utf-8").read()
    s = re.sub(r"(?m)^\s*//[^\n]*$", "", s)        # whole-line comments (allowed in UI / vanilla files)
    return json.loads(s)


def problem(msg):
    problems.append(msg)
    print("  PROBLEM:", msg)


def schema_registry(schema_dir):
    resources = []
    for p in glob.glob(os.path.join(schema_dir, "**", "*.json"), recursive=True):
        try:
            d = json.load(open(p))
        except Exception:
            continue
        if isinstance(d, dict) and "$id" in d:
            # $ids look like "/server/entity/1.26.50/ActorDocument.json"; give them a base URI
            uri = "https://schemas.local" + d["$id"]
            resources.append((uri, Resource.from_contents(d)))
    return Registry().with_resources(resources)


def vanilla_ids(schema_dir):
    """Animation, controller and geometry ids from the vanilla resource pack in bedrock-samples."""
    rp = os.path.abspath(os.path.join(schema_dir, "..", "..", "resource_pack"))
    ids = set()
    if not os.path.isdir(rp):
        return None
    for p in glob.glob(os.path.join(rp, "animations", "*.json")):
        try:
            ids |= set(load(p).get("animations", {}).keys())
        except Exception:
            pass
    for p in glob.glob(os.path.join(rp, "animation_controllers", "*.json")):
        try:
            ids |= set(load(p).get("animation_controllers", {}).keys())
        except Exception:
            pass
    for p in glob.glob(os.path.join(rp, "render_controllers", "*.json")):
        try:
            ids |= set(load(p).get("render_controllers", {}).keys())
        except Exception:
            pass
    for p in glob.glob(os.path.join(rp, "models", "**", "*.json"), recursive=True):
        try:
            d = load(p)
        except Exception:
            continue
        for g in d.get("minecraft:geometry", []):
            ids.add(g["description"]["identifier"])
        ids |= {k.split(":")[0] for k in d if k.startswith("geometry.")}
    return ids


def ambiguous(err):
    """Some alternatives in Mojang's schemas overlap: a Block Descriptor lists the same one twice, and
    any filter passes both as a test and as a group. What fits more than one of a oneOf is no error of
    the pack's; nor is what fits an alternative but for such a thing further in."""
    if err.validator != "oneOf":
        return False
    if "is valid under each of" in err.message:
        return True
    tried = {}
    for e in err.context:
        tried.setdefault(e.schema_path[0], []).append(e)
    return any(all(ambiguous(e) for e in errs) for errs in tried.values())


def validate(registry, schema_id, instance, label):
    v = Draft7Validator({"$ref": "https://schemas.local" + schema_id}, registry=registry)
    errs = [e for e in v.iter_errors(instance) if not ambiguous(e)]
    errs.sort(key=lambda e: list(e.path))
    for e in errs[:12]:
        problem(f"{label}: {'/'.join(map(str, e.path))}: {e.message[:200]}")
    return not errs


def read_nbt(path):
    """A little-endian NBT file (a .mcstructure), as plain values."""
    data = open(path, "rb").read()
    at = 0

    def num(fmt):
        nonlocal at
        v = struct.unpack_from("<" + fmt, data, at)[0]
        at += struct.calcsize("<" + fmt)
        return v

    def string():
        nonlocal at
        n = num("H")
        at += n
        return data[at - n:at].decode("utf-8")

    def value(tag):
        nonlocal at
        if tag in (1, 2, 3, 4, 5, 6):
            return num("bhiqfd"[tag - 1])
        if tag == 8:
            return string()
        if tag == 9:
            kind, n = num("b"), num("i")
            if kind == 3:                      # (long lists of ints: the blocks themselves)
                at += 4 * n
                return list(struct.unpack_from("<%di" % n, data, at - 4 * n))
            return [value(kind) for _ in range(n)]
        if tag == 10:
            out = {}
            while (t := num("b")) != 0:
                name = string()
                out[name] = value(t)
            return out
        raise ValueError("NBT tag %d" % tag)
    tag = num("b")
    string()
    return value(tag)


def block_states(schema_dir):
    """Every block's states and the values they take: the game's own (from bedrock-samples) and ours."""
    known = {}
    vanilla = os.path.join(schema_dir, "..", "vanilladata_modules", "mojang-blocks.json")
    if os.path.exists(vanilla):
        d = json.load(open(vanilla))
        values = {}
        for prop in d["block_properties"]:
            values.setdefault(prop["name"], []).extend(v["value"] for v in prop["values"])
        for b in d["data_items"]:
            known[b["name"]] = {q["name"]: values[q["name"]] for q in b["properties"]}
    for p in glob.glob(os.path.join(BP, "blocks", "*.json")):
        desc = load(p)["minecraft:block"]["description"]
        known[desc["identifier"]] = {k: list(range(v["values"]["min"], v["values"]["max"] + 1)) if isinstance(v, dict) else v
                                     for k, v in desc.get("states", {}).items()}
    return known


def check_worldgen(reg, schema_dir):
    """The structures the world generator places: their files, and every block of their templates."""
    kinds = (("structures", "minecraft:jigsaw", "/client_server/world/1.21.20/JigsawStructure.json"),
             ("structure_sets", "minecraft:structure_set", "/client_server/world/1.21.20/Structure%20Set.json"),
             ("template_pools", "minecraft:template_pool", "/server/world/1.21.20/Template%20Pool.json"))
    found = {}
    for folder, key, schema in kinds:
        found[folder] = {}
        for p in sorted(glob.glob(os.path.join(BP, "worldgen", folder, "*.json"))):
            body = load(p)[key]
            label = "worldgen/%s/%s" % (folder, os.path.basename(p))
            ok = validate(reg, schema, body, label)
            print(" ", label, "ok" if ok else "")
            found[folder][body["description"]["identifier"]] = body
    pools, structures = found["template_pools"], found["structures"]

    # (the schemas let these two through whatever they say)
    def filters_ok(f):
        if isinstance(f, list):
            return bool(f) and all(map(filters_ok, f))
        if "test" in f:
            return f["test"] == "has_biome_tag" and isinstance(f.get("value"), str) and f.get("operator", "==") in ("==", "!=", "equals", "not")
        return len(f) == 1 and next(iter(f)) in ("all_of", "any_of", "none_of") and filters_ok(next(iter(f.values())))
    for ident, body in pools.items():
        for e in body["elements"]:
            if e["element"]["element_type"] == "minecraft:single_pool_element":
                validate(reg, "/server/world/1.21.20/SinglePoolElement.json", e["element"], f"template pool {ident}")
    for ident, body in structures.items():
        if not filters_ok(body["biome_filters"]):
            problem(f"structure {ident}: its biome_filters make no sense")
        if body["start_pool"] not in pools:
            problem(f"structure {ident} starts from unknown pool {body['start_pool']}")
        if not any(ident == s["structure"] for sets in found["structure_sets"].values() for s in sets["structures"]):
            problem(f"structure {ident} is in no structure set: it would never generate")
    for ident, body in found["structure_sets"].items():
        for s in body["structures"]:
            if s["structure"] not in structures:
                problem(f"structure set {ident} places unknown structure {s['structure']}")
    placed = {"structures/" + e["element"]["location"] + ".mcstructure" for body in pools.values() for e in body["elements"] if "location" in e["element"]}
    for rel in sorted(placed):
        if not os.path.exists(os.path.join(BP, rel)):
            problem(f"no template {rel}")
    known = block_states(schema_dir)
    for p in sorted(glob.glob(os.path.join(BP, "structures", "**", "*.mcstructure"), recursive=True)):
        rel, before = os.path.relpath(p, BP), len(problems)
        d = read_nbt(p)
        w, h, l = d["size"]
        blocks, over = d["structure"]["block_indices"]
        palette = d["structure"]["palette"]["default"]["block_palette"]
        if len(blocks) != w * h * l or len(over) != w * h * l:
            problem(f"{rel}: {len(blocks)} blocks for a size of {w} x {h} x {l}")
        if min(blocks) < -1 or max(blocks) >= len(palette):
            problem(f"{rel}: a block outside its palette")
        for b in palette:
            if b["name"] not in known:
                problem(f"{rel}: unknown block {b['name']}")
                continue
            states = known[b["name"]]
            for k, v in b["states"].items():
                if k not in states:
                    problem(f"{rel}: {b['name']} has no state {k}")
                elif v not in states[k]:
                    problem(f"{rel}: {b['name']}: {k} is never {v!r}")
            for k in states:
                # (states that came with 26.50: a template saved before leaves them to the game, or to a script)
                newer = k == "minecraft:corner" or k.startswith("minecraft:connection_")
                if k not in b["states"] and not (newer and b["version"] < (1 << 24 | 26 << 16 | 50 << 8)):
                    problem(f"{rel}: {b['name']} lacks its state {k}")
        for at, extra in d["structure"]["palette"]["default"]["block_position_data"].items():
            x, y, z = int(at) // (h * l), int(at) // l % h, int(at) % l
            e = extra["block_entity_data"]
            if (e["x"], e["y"], e["z"]) != (x, y, z) or palette[blocks[int(at)]]["name"] != "minecraft:jigsaw":
                problem(f"{rel}: data for a block that isn't at {x}, {y}, {z}")
        print("  template", rel, "ok" if len(problems) == before else "")


def names_in(value):
    """The name of every field written in a component, however far down."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield k
            yield from names_in(v)
    elif isinstance(value, list):
        for v in value:
            yield from names_in(v)


# (a filter can stand in almost any component, and the documentation doesn't list its fields there)
FILTER_FIELDS = {"test", "subject", "operator", "value", "domain", "all_of", "any_of", "none_of", "filters"}


# the game's own files that are in the pack with something added to them (gen_villager_data.py), and the game's, that they're made from (tools/vanilla)
GROWN = {"entities/villager_v2.json": "villager_v2.json", "entities/iron_golem.json": "iron_golem.json", "entity/villager_v2.entity.json": "villager_v2.entity.json"}


def original(name):
    """One of the game's own files (they have comments in them)."""
    text = open(os.path.join(ROOT, "tools", "vanilla", name), encoding="utf-8-sig").read()
    text = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m.group(1) or "", text, flags=re.S)
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", text))


def lost(theirs, ours, path=""):
    """What the game's file says that ours doesn't."""
    if isinstance(theirs, dict) and isinstance(ours, dict):
        return [x for k, v in theirs.items() for x in (lost(v, ours[k], path + "/" + k) if k in ours else [path + "/" + k])]
    if isinstance(theirs, list) and isinstance(ours, list):
        return [] if theirs == ours or theirs == ours[:len(theirs)] else [path]
    return [] if theirs == ours else [path]


def check_grown(vanilla):
    """The game's villager and iron golem have things added to them, and nothing of theirs is changed or gone. And they're made from what the game has now: an old copy
    of a file makes a mob that the game can't show any more (that's how the player went invisible in 1.13)."""
    for ours, theirs in GROWN.items():
        pack = BP if ours.startswith("entities/") else RP
        game, own = original(theirs), load(os.path.join(pack, ours))
        gone = lost(game, own)
        if ours.startswith("entity/"):
            # (1.8.0 had its controllers in a list of their own; from 1.10.0 on they're played by name, which is what lets the game's stand back while the script's play)
            d = own["minecraft:client_entity"]["description"]
            played = {name for x in d["scripts"]["animate"] for name in ([x] if isinstance(x, str) else x)}
            asked = {c: w for x in d["render_controllers"] for c, w in (x.items() if isinstance(x, dict) else [(x, "1.0")])}
            old = game["minecraft:client_entity"]["description"]
            if own["format_version"] == "1.10.0" and all(any(d["animations"].get(n) == c for n in played) for x in old["animation_controllers"] for c in x.values()) \
                    and all(c in asked for c in old["render_controllers"]):
                gone = [g for g in gone if g not in ("/format_version", "/minecraft:client_entity/description/animation_controllers", "/minecraft:client_entity/description/render_controllers")]
        for g in gone:
            problem(f"{ours}: the game's own file has {g}, ours hasn't, or not the same")
        if vanilla:
            now = os.path.join(vanilla, "behavior_pack" if pack == BP else "resource_pack", ours)
            if open(now, encoding="utf-8-sig").read() != open(os.path.join(ROOT, "tools", "vanilla", theirs), encoding="utf-8-sig").read():
                problem(f"tools/vanilla/{theirs} isn't what bedrock-samples has now: take the new one, and build again")
    print("  grown:", ", ".join(GROWN), "have all that the game's have")


def check_mobs():
    """The game passes over a field its format doesn't know without a word, and the mob does something
    else than it was meant to: so every field has to be one that format knows. And an archer needs a
    reach, a time between shots and something to shoot, or it walks into you and never does."""
    book = json.load(open(os.path.join(ROOT, "tools", "known_fields.json")))
    known = {k: set(v) | FILTER_FIELDS for k, v in book["components"].items()}
    docs = {os.path.basename(p)[:-5]: load(p) for p in sorted(glob.glob(os.path.join(BP, "entities", "*.json")))}
    shots = {d["minecraft:entity"]["description"]["identifier"] for d in docs.values() if "minecraft:projectile" in d["minecraft:entity"]["components"]}
    archers, checked = [], 0
    for name, d in docs.items():
        entity = d["minecraft:entity"]
        whole = entity["components"]
        grown = GROWN.get(f"entities/{name}.json")
        # (of the game's own mobs, only what's added to them is looked at: they're of a newer format, that knows all the older one does)
        game = original(grown)["minecraft:entity"] if grown else {"components": {}, "component_groups": {}}
        if not grown and d["format_version"] != book["format"]:
            problem(f"{name}: format {d['format_version']}, but known_fields.json is of {book['format']}")
        for where, comps in [("", {k: v for k, v in whole.items() if k not in game["components"]})] + [
                (f" ({g})", c) for g, c in entity.get("component_groups", {}).items() if g not in game["component_groups"]]:
            for k, v in comps.items():
                checked += 1
                if k not in known:
                    problem(f"{name}{where}: format {book['format']} knows no component {k}")
                    continue
                for f in sorted(set(names_in(v)) - known[k] - ({"min", "max"} if "duration_range" in v else set())):
                    problem(f"{name}{where}: {k} has no field {f} in format {book['format']}")
            bow = comps.get("minecraft:behavior.ranged_attack")
            if bow is None:
                continue
            archers.append(name + where)
            if not bow.get("attack_radius", 0) > 0:
                problem(f"{name}{where}: its bow has no reach (attack_radius): it would walk into you and never shoot")
            low, high = (bow.get("attack_interval", bow.get("attack_interval_" + end, 0)) for end in ("min", "max"))
            if not (isinstance(low, (int, float)) and isinstance(high, (int, float)) and 0 < low <= high):
                problem(f"{name}{where}: no sensible time between its shots ({low!r} to {high!r})")
            shot = {**whole, **comps}.get("minecraft:shooter", {}).get("def", "")
            if not shot.startswith("minecraft:") and shot not in shots:
                problem(f"{name}{where}: shoots {shot!r}, which is no projectile")
    print("  mobs:", checked, "components of", len(docs), "entities; archers:", ", ".join(archers))


# what a resource pack may bring beside the game's own: the game adds these to its own list, entry by entry
ADDED_TO = {"manifest.json", "pack_icon.png", "blocks.json", "sounds.json", "sounds/sound_definitions.json", "textures/item_texture.json",
            "textures/terrain_texture.json", "textures/flipbook_textures.json", "ui/hud_screen.json"}


def check_untouched(vanilla_rp):
    """Nothing of the game's own is replaced, but for its villager and iron golem (GROWN). A pack's copy of
    one of the game's files stays as it was when the game moves on: the pack once carried the player's
    (entity/player.entity.json), and after the update to 1.26.70 players were invisible and nothing they
    held was in their hand."""
    def ident_ok(what, ident, where):
        if os.path.relpath(where, RP).replace(os.sep, "/") in GROWN:
            return          # (check_grown looks at it)
        if ident.startswith("minecraft:") or not re.search(r"(^|[.:_])zt([.:_]|$)", ident):
            problem(f"{os.path.relpath(where, RP)}: replaces the game's own {what} {ident}")
    for p in glob.glob(os.path.join(RP, "entity", "*.json")):
        ident_ok("entity", load(p)["minecraft:client_entity"]["description"]["identifier"], p)
    for p in glob.glob(os.path.join(RP, "attachables", "*.json")):
        ident_ok("attachable", load(p)["minecraft:attachable"]["description"]["identifier"], p)
    for p in glob.glob(os.path.join(RP, "models", "**", "*.json"), recursive=True):
        for g in load(p)["minecraft:geometry"]:
            ident_ok("model", g["description"]["identifier"], p)
    for folder, key in (("animations", "animations"), ("animation_controllers", "animation_controllers"), ("render_controllers", "render_controllers")):
        for p in glob.glob(os.path.join(RP, folder, "*.json")):
            for ident in load(p)[key]:
                ident_ok(key[:-1].replace("_", " "), ident, p)
    for p in glob.glob(os.path.join(RP, "**", "*"), recursive=True):
        rel = os.path.relpath(p, RP).replace(os.sep, "/")
        if os.path.isfile(p):
            if vanilla_rp and rel not in ADDED_TO and rel not in GROWN and not rel.startswith("texts/") and os.path.exists(os.path.join(vanilla_rp, rel)):
                problem(f"{rel}: replaces the game's own file")
            # (it's been switched off: always 0 since 1.26.70)
            if p.endswith(".json") and re.search(r"\bq(uery)?\.is_first_person\b", open(p, encoding="utf-8").read()):
                problem(f"{rel}: query.is_first_person no longer works; the player's own animations have v.is_first_person, attachables c.is_first_person")


def main():
    # 1. everything parses
    for pack in (BP, RP):
        for p in glob.glob(os.path.join(pack, "**", "*.json"), recursive=True):
            try:
                load(p)
            except Exception as e:
                problem(f"{os.path.relpath(p, ROOT)} does not parse: {e}")

    if len(sys.argv) > 1:
        reg = schema_registry(sys.argv[1])
        print("schema check")
        for p in sorted(glob.glob(os.path.join(BP, "entities", "*.json"))):
            d = load(p)
            body = d["minecraft:entity"]
            ok = validate(reg, "/server/entity/1.21.90/ActorDocument.json", body, os.path.basename(p))
            print("  entity", os.path.basename(p), "ok" if ok else "")
        for p in sorted(glob.glob(os.path.join(BP, "items", "*.json"))):
            d = load(p)
            ok = validate(reg, "/server/item/1.26.30/ItemDocument.json", d["minecraft:item"], os.path.basename(p))
            print("  item", os.path.basename(p), "ok" if ok else "")
        for p in sorted(glob.glob(os.path.join(BP, "blocks", "*.json"))):
            d = load(p)
            ok = validate(reg, "/server/block/1.26.20/Blocks.json", d["minecraft:block"], os.path.basename(p))
            print("  block", os.path.basename(p), "ok" if ok else "")
        for p in sorted(glob.glob(os.path.join(RP, "particles", "*.json"))):
            d = load(p)
            ok = validate(reg, "/client/particles/1.21.10/Particle%20Effect%20Data.json", d["particle_effect"], os.path.basename(p))
            print("  particle", os.path.basename(p), "ok" if ok else "")
        check_worldgen(reg, sys.argv[1])

    print("fields")
    check_mobs()
    check_grown(os.path.abspath(os.path.join(sys.argv[1], "..", "..")) if len(sys.argv) > 1 else None)
    # nobody's own weapon goes through them (the Dread Knight's sword did, once)
    import clearance
    for name, deep, bone, when, fine in clearance.check():
        print("  %s: %s" % (name, "clear" if fine else "TOO DEEP"))
        if not fine:
            problem(f"{name} goes {deep:.1f} pixels into its own {bone} ({when})")
    # what fire can't burn, soul lava can't either (it's a script that burns things there)
    keeps = re.search(r"const KEEPS = /(.+)/;", open(os.path.join(BP, "scripts", "soul_lava.js")).read()).group(1)
    for p in sorted(glob.glob(os.path.join(BP, "items", "*.json"))):
        item = load(p)["minecraft:item"]
        ident = item["description"]["identifier"]
        proof = bool(item["components"].get("minecraft:fire_resistant", {}).get("value"))
        if proof != bool(re.search(keeps, ident)):
            problem(f"{ident}: fire {'does not burn it' if proof else 'burns it'}, but soul lava {'does' if proof else 'does not'} (soul_lava.js: KEEPS)")
    # every giant takes as much more from a Gilded weapon as gilded.js says: it's a rule in each one's own file
    times = float(re.search(r"titans: (\d+),", open(os.path.join(BP, "scripts", "gilded.js")).read()).group(1))
    giants = [p for p in sorted(glob.glob(os.path.join(BP, "entities", "*.json"))) if "titan" in load(p)["minecraft:entity"].get("components", {}).get("minecraft:type_family", {}).get("family", [])]
    for p in giants:
        rules = load(p)["minecraft:entity"]["components"]["minecraft:damage_sensor"]["triggers"]
        gilt = [i for i, r in enumerate(rules) if "zt:gilded_netherite_sword" in json.dumps(r)]
        fists = [i for i, r in enumerate(rules) if "zt:dark_fists" in json.dumps(r)]
        if len(gilt) != 1 or rules[gilt[0]].get("damage_multiplier") != times or (fists and gilt[0] > fists[0]):
            problem(f"{os.path.basename(p)}: a Gilded weapon should deal it {times:g} times as much")
    print("  %d giants take %g times as much from a Gilded weapon" % (len(giants), times))
    print("cross references")
    vanilla = vanilla_ids(sys.argv[1]) if len(sys.argv) > 1 else None

    def known_vanilla(ref):
        # without bedrock-samples, anything outside our zt namespace is taken to be vanilla
        return ref in vanilla if vanilla is not None else ".zt." not in ref
    # textures referenced by client entities, render setup and UI (ours, or vanilla ones such as the
    # charged-creeper swirl when bedrock-samples is at hand)
    vanilla_rp = os.path.abspath(os.path.join(sys.argv[1], "..", "..", "resource_pack")) if len(sys.argv) > 1 else None

    check_untouched(vanilla_rp if vanilla_rp and os.path.isdir(vanilla_rp) else None)

    ours = ("/zt", "zombie_titan", "skeleton_titan", "creeper_titan", "spider_titan", "_minion", "titan_arrow", "proto_ball")

    def tex_exists(ref):
        roots = [RP] + ([vanilla_rp] if vanilla_rp and not ref.startswith("textures/ui/zt") else [])
        if any(os.path.exists(os.path.join(root, ref + ext)) for root in roots for ext in (".png", ".tga")):
            return True
        # without bedrock-samples a vanilla texture (the player's skin, the charged-creeper swirl) can't be checked
        return not vanilla_rp and not any(o in ref for o in ours)

    geos, geo_bones = set(), {}
    for p in glob.glob(os.path.join(RP, "models", "entity", "*.json")):
        for g in load(p)["minecraft:geometry"]:
            geos.add(g["description"]["identifier"])
            geo_bones[g["description"]["identifier"]] = {b["name"].lower() for b in g.get("bones", [])}
    anims = {}
    for p in glob.glob(os.path.join(RP, "animations", "*.json")):
        anims.update(load(p)["animations"])
    ctrls = set()
    for p in glob.glob(os.path.join(RP, "animation_controllers", "*.json")):
        ctrls |= set(load(p)["animation_controllers"].keys())
    rcs = set()
    for p in glob.glob(os.path.join(RP, "render_controllers", "*.json")):
        rcs |= set(load(p)["render_controllers"].keys())
    items_tex = load(os.path.join(RP, "textures", "item_texture.json"))["texture_data"]
    for k, v in items_tex.items():
        if not tex_exists(v["textures"]):
            problem(f"item texture {k} -> {v['textures']} missing")
    bp_ids = {}
    for p in glob.glob(os.path.join(BP, "entities", "*.json")):
        d = load(p)["minecraft:entity"]["description"]
        bp_ids[d["identifier"]] = d
    for p in glob.glob(os.path.join(RP, "entity", "*.json")):
        d = load(p)["minecraft:client_entity"]["description"]
        ident = d["identifier"]
        if ident not in bp_ids:
            problem(f"client entity {ident} has no behaviour entity")
        for t in d.get("textures", {}).values():
            if not tex_exists(t):
                problem(f"{ident}: texture {t} missing")
        for g in d.get("geometry", {}).values():
            if g not in geos and not known_vanilla(g):
                problem(f"{ident}: geometry {g} missing")
        for name, a in d.get("animations", {}).items():
            # (the game's own villager names an animation that the game doesn't have, and never plays it)
            if a not in anims and a not in ctrls and not known_vanilla(a) and a != "animation.villager.get_in_bed_baby":
                problem(f"{ident}: animation {a} missing")
        for entry in d.get("animation_controllers", []):
            for a in entry.values():
                if a not in ctrls and not known_vanilla(a):
                    problem(f"{ident}: animation controller {a} missing")
        for rc in d.get("render_controllers", []):
            if isinstance(rc, str) and rc not in rcs and not known_vanilla(rc):
                problem(f"{ident}: render controller {rc} missing")
        egg = d.get("spawn_egg", {}).get("texture")
        if egg and egg not in items_tex and not ident.startswith("minecraft:"):
            problem(f"{ident}: spawn egg texture {egg} missing from item_texture.json")
        # properties used by molang must exist on the behaviour entity
        used = set()
        for p2 in glob.glob(os.path.join(RP, "**", "*.json"), recursive=True):
            pass
        bp_props = set(bp_ids.get(ident, {}).get("properties", {}).keys())
        text = json.dumps(d)
        for prop in re.findall(r"q(?:uery)?\.property\('([^']+)'\)", text):
            if prop not in bp_props:
                problem(f"{ident}: uses property {prop} it does not define")
    # an entity's own properties. (In 1.16.0 the ranges of two mobs' float properties were written in whole numbers, and none of
    # what those mobs' properties told the client came through in the real game: every number of a float's has to have its point)
    for ident, d in bp_ids.items():
        props = d.get("properties", {})
        if len(props) > 32:
            problem(f"{ident}: {len(props)} properties (32 at most)")
        for name, q in props.items():
            kind, span, start = q.get("type"), q.get("range"), q.get("default")
            if kind in ("float", "int"):
                want = float if kind == "float" else int
                if not (isinstance(span, list) and len(span) == 2 and all(type(v) is want for v in span) and span[0] < span[1]):
                    problem(f"{ident}: {name} is {kind}, but its range is {span}")
                elif type(start) is not want or not span[0] <= start <= span[1]:
                    problem(f"{ident}: {name} is {kind} from {span[0]} to {span[1]}, but starts as {start!r}")
            elif kind == "bool":
                if type(start) is not bool:
                    problem(f"{ident}: {name} is bool, but starts as {start!r}")
            elif kind != "enum" or start not in q.get("values", []):
                problem(f"{ident}: {name} is no kind of property, or starts as none of its values")
    # every property referenced by animation controllers / render controllers exists on some entity
    all_props = set()
    for d in bp_ids.values():
        all_props |= set(d.get("properties", {}).keys())
    for folder in ("animation_controllers", "render_controllers", "animations"):
        for p in glob.glob(os.path.join(RP, folder, "*.json")):
            for prop in re.findall(r"q(?:uery)?\.property\('([^']+)'\)", open(p).read()):
                if prop not in all_props:
                    problem(f"{os.path.basename(p)} uses unknown property {prop}")
    # animations: keyframes, channel shapes and balanced Molang
    def molang_ok(expr):
        if not isinstance(expr, str):
            return True
        depth = 0
        for ch in expr:
            depth += {"(": 1, ")": -1}.get(ch, 0)
            if depth < 0:
                return False
        bare = expr.replace("??", "")      # (the null-coalescing operator)
        return depth == 0 and bare.count("?") <= bare.count(":")

    # (as the game's own schema has it, persona_actor_animation: one thing in a file that isn't, and the game throws out all of it.
    # A value may be a single one; but a key frame is always a list of three, or an object with such lists in it)
    def value_ok(v):
        return not isinstance(v, bool) and (isinstance(v, (int, float)) or (isinstance(v, str) and bool(v.strip()) and molang_ok(v)))

    def three_ok(v):
        return isinstance(v, list) and len(v) == 3 and all(value_ok(x) for x in v)

    def channel_ok(ch):
        if not isinstance(ch, dict):
            return three_ok(ch) or value_ok(ch)
        for k, v in ch.items():
            if not re.fullmatch(r"\d+(\.\d+)?", k):
                return False
            if isinstance(v, dict):
                if not v or set(v) - {"pre", "post", "lerp_mode"} or v.get("lerp_mode", "linear") not in ("linear", "catmullrom") or not all(three_ok(v[x]) for x in ("pre", "post") if x in v):
                    return False
            elif not three_ok(v):
                return False
        return bool(ch)

    anim_keys = {"loop", "start_delay", "loop_delay", "anim_time_update", "blend_weight", "override_previous_animation", "bones", "particle_effects",
                 "sound_effects", "timeline", "animation_length"}
    for p in glob.glob(os.path.join(RP, "animations", "*.json")):
        for name, a in load(p)["animations"].items():
            if not name.startswith("animation.") or set(a) - anim_keys:
                problem(f"{os.path.basename(p)}: {name} has what no animation has: {sorted(set(a) - anim_keys)}")
            if a.get("loop", True) not in (True, False, "hold_on_last_frame"):
                problem(f"{os.path.basename(p)}: {name} loops {a['loop']!r}")
            for k in ("start_delay", "loop_delay", "anim_time_update", "blend_weight", "animation_length"):
                if k in a and not value_ok(a[k]):
                    problem(f"{os.path.basename(p)}: {name}'s {k} is malformed")
            for bone, chans in a.get("bones", {}).items():
                for cname, ch in chans.items():
                    if cname == "relative_to":
                        if ch != {"rotation": "entity"}:
                            problem(f"{os.path.basename(p)}: {name} {bone}.relative_to is malformed")
                    elif cname not in ("rotation", "position", "scale") or not channel_ok(ch):
                        problem(f"{os.path.basename(p)}: {name} {bone}.{cname} is malformed")
            for t, v in a.get("timeline", {}).items():
                float(t)
                for line in (v if isinstance(v, list) else [v]):
                    if not molang_ok(line) or not line.strip().endswith(";"):
                        problem(f"{os.path.basename(p)}: {name} timeline {t} is malformed")
    # particle textures
    for p in glob.glob(os.path.join(RP, "particles", "*.json")):
        t = load(p)["particle_effect"]["description"]["basic_render_parameters"]["texture"]
        if not tex_exists(t):
            problem(f"{os.path.basename(p)}: texture {t} missing")
    # UI textures
    ui = open(os.path.join(RP, "ui", "hud_screen.json")).read()
    for t in re.findall(r'"texture":\s*"([^"]+)"', ui):
        if not tex_exists(t):
            problem(f"hud_screen.json: texture {t} missing")
    # each titan bar only replaces boss bars whose name contains its marker text, and a custom
    # entity's bar is labelled "Unknown" unless minecraft:boss names it
    markers = set(re.findall(r"#bossName - '([^']+)'", ui))
    if not markers:
        problem("hud_screen.json: no boss name test found")
    boss_names = {}
    for p in glob.glob(os.path.join(BP, "entities", "*.json")):
        ent = load(p)["minecraft:entity"]
        if "minecraft:boss" in ent["components"]:
            boss_names[ent["description"]["identifier"]] = ent["components"]["minecraft:boss"].get("name", "")
    # (as the game works it out: "Necromancer" is in "Necromancer Titan", whose bar is another one)
    shown = re.findall(r'"source_property_name":\s*"([^"]*#bossName[^"]*)"', ui)
    for ident, name in boss_names.items():
        hits = 0
        for test in shown:
            asks = re.sub(r"\(#bossName - '([^']+)'\) = #bossName", lambda m: repr(m.group(1) not in name), test)
            if not re.fullmatch(r"(True|False|not|and|or|[() ])+", asks):
                problem(f"hud_screen.json: can't work out {test[:80]}")
                continue
            hits += bool(eval(asks))
        if hits != 1 or not any(m in name for m in markers):
            problem(f"{ident}: boss name {name!r} has {hits} bars in hud_screen.json (needs exactly 1)")
    for m in markers:
        if not any(m in n for n in boss_names.values()):
            problem(f"hud_screen.json tests for {m!r} but no boss is named that")
    # sounds used by scripts / entities exist
    sdefs = load(os.path.join(RP, "sounds", "sound_definitions.json"))["sound_definitions"]
    # ...and every sound file they play is a vanilla one (or ships in the pack)
    if vanilla_rp and os.path.isdir(vanilla_rp):
        vfiles = set()
        for v in load(os.path.join(vanilla_rp, "sounds", "sound_definitions.json"))["sound_definitions"].values():
            for snd in v.get("sounds", []):
                vfiles.add(snd if isinstance(snd, str) else snd["name"])
        for sid, v in sdefs.items():
            for snd in v.get("sounds", []):
                name = snd if isinstance(snd, str) else snd["name"]
                if name not in vfiles and not glob.glob(os.path.join(RP, name + ".*")):
                    problem(f"sound {sid} plays {name}, which is neither vanilla nor in the pack")
    scripts = "".join(open(p).read() for p in glob.glob(os.path.join(BP, "scripts", "*.js")))
    vanilla_ok = {"random.anvil_break", "random.explode", "mob.evocation_illager.cast_spell"}
    for sid in set(re.findall(r'"(zt\.[a-z_.]+)"', scripts)):
        if sid not in sdefs:
            problem(f"script plays undefined sound {sid}")
    # custom blocks (and their states, which scripts set by name)
    block_ids = set()
    custom_components = set()
    for p in glob.glob(os.path.join(BP, "blocks", "*.json")):
        b = load(p)["minecraft:block"]
        desc = b["description"]
        block_ids.add(desc["identifier"])
        block_ids |= set(desc.get("states", {}).keys())
        for comps in [b["components"]] + [perm["components"] for perm in b.get("permutations", [])]:
            custom_components |= {k for k in comps if not k.startswith("minecraft:")}
    # a block's custom components are bound in script (glowshroom.js names them)
    for name in sorted(custom_components):
        if f'"{name}"' not in scripts:
            problem(f"block custom component {name} is never registered in script")
    block_ids |= custom_components
    # items, recipes, blocks, attachables and loot tables point at things that exist
    item_ids = set()
    for p in glob.glob(os.path.join(BP, "items", "*.json")):
        it = load(p)["minecraft:item"]
        item_ids.add(it["description"]["identifier"])
        icon = it["components"].get("minecraft:icon")
        icon = icon if isinstance(icon, str) else (icon or {}).get("textures", {}).get("default")
        if icon and icon not in items_tex:
            problem(f"{os.path.basename(p)}: icon {icon} missing from item_texture.json")
    # particles, entities, items, blocks, entity events and dynamic properties used by scripts exist
    pids = {load(p)["particle_effect"]["description"]["identifier"] for p in glob.glob(os.path.join(RP, "particles", "*.json"))}
    events = set()
    for p in glob.glob(os.path.join(BP, "entities", "*.json")):
        events |= set(load(p)["minecraft:entity"].get("events", {}).keys())
    # (a script tells zt:act_0, zt:act_1... by their first part and a number: util.js: signal)
    events |= {re.sub(r"_\d+$", "", e) for e in events}
    dynamic = {"zt:run", "zt:keep", "zt:gap", "zt:fake", "zt:doors_mode", "zt:doors_death", "zt:doors_home", "zt:lobbies",
               # the Players: what they are and know, the world they share, their settings, their potions and work
               "zt:bot", "zt:bot_world", "zt:bot_placed", "zt:players", "zt:players_respawn", "zt:ai", "zt:potion", "zt:work",
               "zt:trades",
               # the Glowshroom caverns grown so far, and the Shroom Fortresses beside them
               "zt:glowshroom_caverns", "zt:shroom_fortresses",
               # the tag on players watching Crabulon's summoning
               "zt:crab_cutscene",
               # where the nukes went off and the ones on their way; a silo's target; the nukes' command
               "zt:nuke_sites", "zt:nuke_flights", "zt:target", "zt:nuke",
               # which of its abilities a player's Necromancer's Staff is on, their Dreaded Staff, their Soul of Fire, and of Blight
               "zt:staff_mode", "zt:dreaded_mode", "zt:soul_of_fire_mode", "zt:soul_of_blight_mode", "zt:soul_of_misery_mode", "zt:sling_ammo",
               # the arenas of the Osmatron Trials
               "zt:osmatron_arenas",
               # and Asmodeus's
               "zt:asmodeus_arenas",
               # how often the Necromancer Titan has raised his obelisks, whether he has called a titan back, and whose an obelisk is
               "zt:wards", "zt:called", "zt:of",
               # the Obsidian Piglin ships, which one a piglin's aboard, and the tag on their crews
               "zt:ships", "zt:ship", "zt:ship_crew",
               # the enchants a thing carries (enchants.js)
               "zt:enchants",
               # the chests of the Nether that have been looked at for a Gilded Upgrade Template (gilded.js)
               "zt:nether_chests",
               # the villagers: their settings and the command's name, what each has on its mind, and what a village keeps
               "zt:villagers", "zt:mind", "zt:village_",
               # script events to and from the Player AI Bridge pack
               "zt:ai_ping", "zt:ai_pong", "zt:ai_request", "zt:ai_reply"}
    dynamic |= {"zt:" + os.path.basename(p)[:-len(".mcstructure")] for p in glob.glob(os.path.join(BP, "structures", "zt", "*.mcstructure"))}
    for pid in set(re.findall(r'"(zt:[a-z_]*[a-z])"', scripts)):  # (ids built from a prefix like "zt:gum_" skipped)
        if pid.startswith("zt:") and pid not in pids and pid not in bp_ids and pid not in item_ids:
            if not pid.startswith("zt:as_") and pid not in ("zt:start_birth", "zt:end_birth", "zt:natural_spawns",
                                                            "zt:looted", "zt:soul_of_soul_fire_mode", "zt:df_mode", "zt:last_natural_spawn", "zt:gum_gum",
                                                            ) and pid not in all_props and pid not in block_ids \
                    and pid not in events and pid not in dynamic:
                problem(f"script references unknown id {pid}")
    ours = item_ids | block_ids | {d for d in bp_ids}
    for p in glob.glob(os.path.join(BP, "recipes", "*.json")):
        text = open(p).read()
        for ref in set(re.findall(r'"(zt:[a-z_]+)"', text)):
            r = load(p)
            ident = next(iter(v for k, v in r.items() if k.startswith("minecraft:recipe")))["description"]["identifier"]
            if ref != ident and ref not in ours:
                problem(f"{os.path.basename(p)}: unknown item {ref}")
            # a recipe named after nothing (a smelting route, an item back out of its block) still
            # has to make something that exists
            body = next(iter(v for k, v in r.items() if k.startswith("minecraft:recipe")))
            # (a list, where something's left over: the bucket)
            result = body.get("result") or {}
            made = body.get("output") or (result[0] if isinstance(result, list) else result).get("item")
            if ref == ident and ref not in ours and not ref.endswith("_to_obsidian") and \
                    not (made and (made in ours or not made.startswith("zt:"))):
                problem(f"{os.path.basename(p)}: recipe {ref} has no matching item")
    terrain = {}
    tp = os.path.join(RP, "textures", "terrain_texture.json")
    if os.path.exists(tp):
        terrain = load(tp)["texture_data"]
        for k, v in terrain.items():
            if not tex_exists(v["textures"]):
                problem(f"terrain texture {k} -> {v['textures']} missing")
    for p in glob.glob(os.path.join(BP, "blocks", "*.json")):
        block = load(p)
        comps = block["minecraft:block"]["components"]
        # block tags moved into minecraft:tags in format 1.26.20; older formats don't know it
        if "minecraft:tags" in comps and tuple(map(int, block["format_version"].split("."))) < (1, 26, 20):
            problem(f"{os.path.basename(p)}: minecraft:tags needs format_version 1.26.20 or later")
        for inst in comps.get("minecraft:material_instances", {}).values():
            if inst.get("texture") and inst["texture"] not in terrain:
                problem(f"{os.path.basename(p)}: texture {inst['texture']} missing from terrain_texture.json")
        loot = comps.get("minecraft:loot")
        if loot and not os.path.exists(os.path.join(BP, loot)):
            problem(f"{os.path.basename(p)}: loot table {loot} missing")
    block_geos = {}
    for p in glob.glob(os.path.join(RP, "models", "blocks", "*.json")):
        for g in load(p)["minecraft:geometry"]:
            block_geos[g["description"]["identifier"]] = {b["name"] for b in g.get("bones", [])}
    for p in glob.glob(os.path.join(BP, "blocks", "*.json")):
        b = load(p)["minecraft:block"]
        name = os.path.basename(p)
        for comps in [b["components"]] + [perm["components"] for perm in b.get("permutations", [])]:
            g = comps.get("minecraft:geometry")
            gid = g if isinstance(g, str) else (g or {}).get("identifier")
            if gid and not gid.startswith("minecraft:geometry.") and gid not in block_geos:
                problem(f"{name}: geometry {gid} missing from models/blocks")
            for bone in ((g or {}).get("bone_visibility", {}) if isinstance(g, dict) else {}):
                if gid in block_geos and bone not in block_geos[gid]:
                    problem(f"{name}: bone_visibility names {bone}, which {gid} doesn't have")
            for inst in comps.get("minecraft:material_instances", {}).values():
                if isinstance(inst, dict) and inst.get("texture") and inst["texture"] not in terrain:
                    problem(f"{name}: texture {inst['texture']} missing from terrain_texture.json")
            loot = comps.get("minecraft:loot")
            if loot and not os.path.exists(os.path.join(BP, loot)):
                problem(f"{name}: loot table {loot} missing")
    for p in glob.glob(os.path.join(BP, "items", "*.json")):
        it = load(p)["minecraft:item"]
        placer = it["components"].get("minecraft:block_placer")
        if placer:
            blk = placer["block"] if isinstance(placer["block"], str) else placer["block"].get("name")
            if blk.startswith("zt:") and blk not in block_ids:
                problem(f"{os.path.basename(p)}: places unknown block {blk}")
            if placer.get("replace_block_item") and blk != it["description"]["identifier"]:
                problem(f"{os.path.basename(p)}: replace_block_item needs the item named as its block {blk}")
    features = {}
    for p in glob.glob(os.path.join(BP, "features", "*.json")):
        d = load(p)
        kind, body = next((k, v) for k, v in d.items() if k.startswith("minecraft:"))
        ident = body["description"]["identifier"]
        features[ident] = body
        if os.path.basename(p) != ident.split(":")[1] + ".json":
            problem(f"features/{os.path.basename(p)} should be named after its identifier {ident}")
        # (a feature that scatters another names that one too)
        for ref in set(re.findall(r'"(zt:[a-z_]+)"', json.dumps(body))) - {ident, body.get("places_feature")}:
            if ref not in block_ids:
                problem(f"features/{os.path.basename(p)}: unknown block {ref}")
    for ident, body in features.items():
        if body.get("places_feature", ident) not in features:
            problem(f"features/{ident}: places unknown feature {body['places_feature']}")
    for p in glob.glob(os.path.join(BP, "feature_rules", "*.json")):
        body = load(p)["minecraft:feature_rules"]
        ident = body["description"]["identifier"]
        if os.path.basename(p) != ident.split(":")[1] + ".json":
            problem(f"feature_rules/{os.path.basename(p)} should be named after its identifier {ident}")
        if body["description"]["places_feature"] not in features:
            problem(f"feature_rules/{os.path.basename(p)}: places unknown feature {body['description']['places_feature']}")
    for p in glob.glob(os.path.join(BP, "entities", "*.json")):
        comps = load(p)["minecraft:entity"]
        text = json.dumps(comps)
        for table in set(re.findall(r'"((?:loot_tables|trading)/[^"]+)"', text)):
            # (the game's own mobs have the game's own tables)
            theirs = GROWN.get("entities/" + os.path.basename(p))
            if not os.path.exists(os.path.join(BP, table)) and not (theirs and table in json.dumps(original(theirs))):
                problem(f"{os.path.basename(p)}: {table} missing")
    for p in glob.glob(os.path.join(RP, "attachables", "*.json")):
        d = load(p)["minecraft:attachable"]["description"]
        for t in d.get("textures", {}).values():
            if not t.startswith("textures/misc/") and not tex_exists(t):
                problem(f"{os.path.basename(p)}: texture {t} missing")
        bones = set()
        for g in d.get("geometry", {}).values():
            if g not in geos and not known_vanilla(g):
                problem(f"{os.path.basename(p)}: geometry {g} missing")
            bones |= geo_bones.get(g, set())
        for name, a in d.get("animations", {}).items():
            if a not in anims and a not in ctrls and not known_vanilla(a):
                problem(f"{os.path.basename(p)}: animation {a} missing")
            for bone in anims.get(a, {}).get("bones", {}):
                if bone.lower() not in bones:
                    problem(f"{os.path.basename(p)}: {a} moves {bone}, which its model doesn't have")
        for entry in d.get("scripts", {}).get("animate", []):
            for name in ([entry] if isinstance(entry, str) else entry):
                if name not in d.get("animations", {}):
                    problem(f"{os.path.basename(p)}: plays {name}, which it doesn't name")
        for rc in d.get("render_controllers", []):
            for name in ([rc] if isinstance(rc, str) else rc):
                if name not in rcs and not known_vanilla(name):
                    problem(f"{os.path.basename(p)}: render controller {name} missing")
        for it in list(d.get("item", {}).keys()) + [d["identifier"].split(".")[0]]:
            if it.startswith("zt:") and it not in item_ids:
                problem(f"{os.path.basename(p)}: attaches to unknown item {it}")
    # manifests
    bpm = load(os.path.join(BP, "manifest.json"))
    rpm = load(os.path.join(RP, "manifest.json"))
    dep = [d for d in bpm["dependencies"] if "uuid" in d]
    if not dep or dep[0]["uuid"] != rpm["header"]["uuid"]:
        problem("BP does not depend on the RP uuid")
    elif dep[0]["version"] != rpm["header"]["version"]:
        problem(f"BP depends on RP version {dep[0]['version']}, but the RP is {rpm['header']['version']}")
    # the AI bridge: a script pack of its own, with the web module only dedicated servers have
    brm = load(os.path.join(BRIDGE, "manifest.json"))
    mods = {d.get("module_name"): d.get("version") for d in brm["dependencies"]}
    if mods.get("@minecraft/server") != bpm_module(bpm, "@minecraft/server"):
        problem(f"the bridge uses @minecraft/server {mods.get('@minecraft/server')}, the add-on {bpm_module(bpm, '@minecraft/server')}")
    if mods.get("@minecraft/server-net") != "1.0.0-beta":
        problem("the bridge should depend on @minecraft/server-net 1.0.0-beta")
    for m in brm["modules"]:
        if m["type"] == "script" and not os.path.isfile(os.path.join(BRIDGE, m["entry"])):
            problem(f"the bridge's script {m['entry']} is missing")
    uuids = [bpm["header"]["uuid"], rpm["header"]["uuid"], brm["header"]["uuid"]] + [m["uuid"] for m in bpm["modules"] + rpm["modules"] + brm["modules"]]
    if len(set(uuids)) != len(uuids):
        problem("duplicate uuids in manifests")
    print()
    print("ALL GOOD" if not problems else f"{len(problems)} problems")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()

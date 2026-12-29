#!/usr/bin/env python3
"""Writes tools/known_fields.json: every component an entity file can hold at the format the add-on's
are written in, and the fields each of them knows. validate.py checks our entity files against it.

The game passes over a field it doesn't know without a word, and Mojang's schemas don't cover every
component at every format. That is how the skeletons came to walk into you instead of shooting: their
bows' reach was given by a name (attack_range) that only newer formats know.

The names come from Mojang's bedrock-samples at the tag of that version: the fields its documentation
lists for each component, and those its own mobs use.

    git clone --depth 1 --branch v1.21.90.3 https://github.com/Mojang/bedrock-samples samples-1.21.90
    python3 tools/gen_known_fields.py samples-1.21.90
"""
import collections
import glob
import json
import os
import re
import sys

FORMAT = "1.21.90"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "known_fields.json")
COMMENT = re.compile(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', re.S)


def load(path):
    s = open(path, encoding="utf-8-sig").read()
    try:
        return json.loads(s)
    except ValueError:                          # (some have comments, or a comma too many)
        s = COMMENT.sub(lambda m: m.group(1) or "", s)
        return json.loads(re.sub(r",(\s*[}\]])", r"\1", s))


def documented(node, out):
    """The names of everything listed under a component in the documentation."""
    for c in node.get("nodes") or []:
        if c.get("name"):
            out.add(c["name"])
        documented(c, out)


def written(value, out):
    """The names of everything written in a component of a mob."""
    if isinstance(value, dict):
        for k, v in value.items():
            out.add(k)
            written(v, out)
    elif isinstance(value, list):
        for v in value:
            written(v, out)


def components(entity):
    yield from (entity.get("components") or {}).items()
    for group in (entity.get("component_groups") or {}).values():
        yield from group.items()


def main(samples):
    known = collections.defaultdict(set)

    def find(node):
        if isinstance(node, dict):
            if str(node.get("name", "")).startswith("minecraft:"):
                documented(node, known[node["name"]])
            for v in node.values():
                find(v)
        elif isinstance(node, list):
            for v in node:
                find(v)
    find(load(os.path.join(samples, "metadata", "doc_modules", "entities.json")))
    mobs = glob.glob(os.path.join(samples, "behavior_pack", "entities", "*.json"))
    for p in mobs:
        for name, value in components(load(p)["minecraft:entity"]):
            written(value, known[name])
    with open(OUT, "w") as f:
        json.dump({"format": FORMAT, "components": {k: sorted(v) for k, v in sorted(known.items())}}, f, separators=(",", ":"))
        f.write("\n")
    print(len(known), "components from the documentation and", len(mobs), "mobs;", os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main(sys.argv[1])

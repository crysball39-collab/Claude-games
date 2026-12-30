// Reads the files the game keeps its structures in.
/** Reads little-endian NBT. @param {Buffer} b */
export function nbt(b) {
  let at = 0;
  const read = { 1: () => b.readInt8((at += 1) - 1), 2: () => b.readInt16LE((at += 2) - 2), 3: () => b.readInt32LE((at += 4) - 4),
    4: () => Number(b.readBigInt64LE((at += 8) - 8)), 5: () => b.readFloatLE((at += 4) - 4), 6: () => b.readDoubleLE((at += 8) - 8) };
  const text = () => {
    const n = b.readUInt16LE((at += 2) - 2);
    return b.toString("utf8", at, (at += n));
  };
  const value = (tag) => {
    if (read[tag]) return read[tag]();
    if (tag === 8) return text();
    if (tag === 9) {
      const kind = read[1]();
      const n = read[3]();
      return Array.from({ length: n }, () => value(kind));
    }
    const out = {};
    for (let t; (t = read[1]()) !== 0;) {
      const name = text();
      out[name] = value(t);
    }
    return out;
  };
  const tag = read[1]();
  text();
  return value(tag);
}

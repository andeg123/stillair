// FIT file reader and a small writer (the writer makes the sample rides and test files).
const EPOCH = 631065600; // FIT time starts 1989-12-31T00:00:00Z
const DEG = 180 / 2 ** 31;
const CRC = [0x0, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];

export function crc16(bytes, start = 0, end = bytes.length) {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const b = bytes[i];
    let t = CRC[crc & 15]; crc = (crc >> 4) & 0xfff; crc ^= t ^ CRC[b & 15];
    t = CRC[crc & 15]; crc = (crc >> 4) & 0xfff; crc ^= t ^ CRC[b >> 4];
  }
  return crc;
}

// base type number -> [size, reader, invalid value]
const TYPES = {
  0: [1, 'getUint8', 0xff], 1: [1, 'getInt8', 0x7f], 2: [1, 'getUint8', 0xff],
  3: [2, 'getInt16', 0x7fff], 4: [2, 'getUint16', 0xffff], 5: [4, 'getInt32', 0x7fffffff], 6: [4, 'getUint32', 0xffffffff],
  8: [4, 'getFloat32', NaN], 9: [8, 'getFloat64', NaN], 10: [1, 'getUint8', 0], 11: [2, 'getUint16', 0], 12: [4, 'getUint32', 0], 13: [1, 'getUint8', 0xff],
};

export class FitError extends Error {}

/** Parse a FIT file into { records, laps, devices, sport, warnings }. */
export function parseFit(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const out = { records: [], laps: [], devices: [], sport: null, warnings: [] };
  let at = 0, parts = 0;
  while (at + 12 <= bytes.length) { // files can be chained back to back
    const size = bytes[at];
    const tag = String.fromCharCode(...bytes.subarray(at + 8, at + 12));
    if (tag !== '.FIT' || size < 12) {
      if (parts) break;
      throw new FitError('This is not a FIT file.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const start = at + size;
    let end = start + view.getUint32(at + 4, true);
    if (end > bytes.length) { end = bytes.length; out.warnings.push('The file is cut short. Everything up to the break was read.'); }
    else if (end + 2 <= bytes.length && crc16(bytes, at, end) !== view.getUint16(end, true)) out.warnings.push('The file checksum does not match, so some data may be damaged.');
    readMessages(view, start, end, out);
    at = end + 2; parts++;
  }
  if (!parts) throw new FitError('This is not a FIT file.');
  return out;
}

function readMessages(view, start, end, out) {
  const defs = {};
  let p = start, stamp = 0;
  try {
    while (p < end) {
      const head = view.getUint8(p++);
      let local, time = null;
      if (head & 0x80) { // compressed timestamp
        local = (head >> 5) & 3;
        const off = head & 31;
        stamp += (off - (stamp & 31) + 32) & 31;
        time = stamp;
      } else {
        local = head & 15;
        if (head & 0x40) {
          const little = view.getUint8(p + 1) === 0, n = view.getUint8(p + 4);
          const d = { global: view.getUint16(p + 2, little), little, fields: [], dev: 0 };
          p += 5;
          for (let i = 0; i < n; i++, p += 3) d.fields.push([view.getUint8(p), view.getUint8(p + 1), view.getUint8(p + 2) & 31]);
          if (head & 0x20) { const k = view.getUint8(p++); for (let i = 0; i < k; i++, p += 3) d.dev += view.getUint8(p + 1); }
          defs[local] = d;
          continue;
        }
      }
      const d = defs[local];
      if (!d) throw new RangeError('message without a definition');
      const m = {};
      if (time !== null) m[253] = time;
      for (const [num, size, type] of d.fields) {
        const t = TYPES[type];
        if (t && size === t[0]) { // arrays and strings are not needed here
          const v = view[t[1]](p, d.little);
          if (v !== t[2] && !Number.isNaN(v)) m[num] = v;
        }
        p += size;
      }
      p += d.dev;
      if (p > end) throw new RangeError('message runs past the end');
      if (m[253] !== undefined) stamp = m[253];
      collect(d.global, m, out);
    }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    out.warnings.push('Part of the file could not be read.');
  }
}

function collect(global, m, out) {
  if (global === 20 && m[253] !== undefined) {
    const alt = m[78] ?? m[2], spd = m[73] ?? m[6];
    out.records.push({
      t: m[253] + EPOCH,
      lat: m[0] !== undefined && m[1] !== undefined ? m[0] * DEG : null,
      lon: m[0] !== undefined && m[1] !== undefined ? m[1] * DEG : null,
      alt: alt !== undefined ? alt / 5 - 500 : null,
      speed: spd !== undefined ? spd / 1000 : null,
      dist: m[5] !== undefined ? m[5] / 100 : null,
      power: m[7] ?? null, cadence: m[4] ?? null, hr: m[3] ?? null, temp: m[13] ?? null,
    });
  } else if (global === 19 && m[253] !== undefined) out.laps.push({ end: m[253] + EPOCH, start: m[2] !== undefined ? m[2] + EPOCH : null });
  else if (global === 23) out.devices.push({ type: m[1] ?? null, source: m[25] ?? null, maker: m[2] ?? null });
  else if ((global === 18 || global === 12) && out.sport === null) out.sport = m[global === 18 ? 5 : 0] ?? null;
}

/** Write records ({t,lat,lon,alt,speed,dist,power,cadence,temp}) as a FIT activity. */
export function writeFit(records, { wheelSensor = true } = {}) {
  const b = [];
  const u8 = (v) => b.push(v & 255), u16 = (v) => { u8(v); u8(v >> 8); }, u32 = (v) => { u16(v & 0xffff); u16(v >>> 16); };
  const def = (local, global, fields) => { u8(0x40 | local); u8(0); u8(0); u16(global); u8(fields.length); fields.forEach((f) => f.forEach(u8)); };
  const T0 = Math.round(records[0].t) - EPOCH, T1 = Math.round(records.at(-1).t) - EPOCH;
  def(0, 0, [[0, 1, 0], [1, 2, 0x84], [2, 2, 0x84], [4, 4, 0x86]]);
  u8(0); u8(4); u16(255); u16(1); u32(T0);
  def(1, 23, [[253, 4, 0x86], [1, 1, 0x02], [25, 1, 0]]);
  for (const type of wheelSensor ? [11, 123] : [11]) { u8(1); u32(T0); u8(type); u8(1); }
  def(2, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [78, 4, 0x86], [73, 4, 0x86], [5, 4, 0x86], [7, 2, 0x84], [4, 1, 2], [13, 1, 1]]);
  const or = (v, f, bad) => (v === null || v === undefined ? bad : Math.round(f(v)));
  for (const r of records) {
    u8(2); u32(Math.round(r.t) - EPOCH);
    u32(or(r.lat, (v) => v / DEG, 0x7fffffff)); u32(or(r.lon, (v) => v / DEG, 0x7fffffff));
    u32(or(r.alt, (v) => (v + 500) * 5, 0xffffffff)); u32(or(r.speed, (v) => v * 1000, 0xffffffff)); u32(or(r.dist, (v) => v * 100, 0xffffffff));
    u16(or(r.power, (v) => v, 0xffff)); u8(or(r.cadence, (v) => v, 0xff)); u8(or(r.temp, (v) => v, 0x7f));
  }
  def(3, 18, [[253, 4, 0x86], [2, 4, 0x86], [5, 1, 0]]);
  u8(3); u32(T1); u32(T0); u8(2);
  def(4, 34, [[253, 4, 0x86], [1, 2, 0x84]]);
  u8(4); u32(T1); u16(1);
  const file = new Uint8Array(14 + b.length + 2), v = new DataView(file.buffer);
  file.set([14, 0x20]); v.setUint16(2, 2132, true); v.setUint32(4, b.length, true); file.set([46, 70, 73, 84], 8);
  v.setUint16(12, crc16(file, 0, 12), true); file.set(b, 14);
  v.setUint16(14 + b.length, crc16(file, 0, 14 + b.length), true);
  return file;
}

// Generates PWA icons (a theta: accent ring with a horizontal bar on a dark background) without image dependencies.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const BG = [0x0b, 0x0b, 0x0c]
const FG = [0x22, 0xc5, 0x5e]

function crc32(buf) {
  let c, crc = 0xffffffff
  for (const b of buf) {
    c = (crc ^ b) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size) {
  const rows = []
  const c = size / 2, R = size * 0.3, w = size * 0.07
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3)
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, ea = R * 0.74, eb = R
      const q = Math.hypot(dx / ea, dy / eb) || 1e-6
      const g = Math.hypot(dx / (ea * ea), dy / (eb * eb)) / q || 1e-6
      const dist = (q - 1) / g // first-order distance to the ellipse
      const ring = Math.max(0, Math.min(1, w / 2 - Math.abs(dist) + 0.5))
      const bar = Math.abs(x + 0.5 - c) <= R * 0.62 * 0.74 ? Math.max(0, Math.min(1, w / 2 - Math.abs(y + 0.5 - c) + 0.5)) : 0
      const a = Math.max(ring, bar)
      for (let k = 0; k < 3; k++) row[1 + x * 3 + k] = Math.round(BG[k] * (1 - a) + FG[k] * a)
    }
    rows.push(row)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}
writeFileSync('public/icon-192.png', png(192))
writeFileSync('public/icon-512.png', png(512))
writeFileSync('public/apple-touch-icon.png', png(180))
writeFileSync('public/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0B0B0C"/><ellipse cx="16" cy="16" rx="7.2" ry="10" fill="none" stroke="#22C55E" stroke-width="2.4"/><path d="M11.5 16h9" stroke="#22C55E" stroke-width="2.5" stroke-linecap="round"/></svg>\n`)
console.log('icons written')

import * as THREE from 'three'

/** Texturerna ritas i koden, utom löv, bark och gräs som är foton i mappen public/bild. */

function slumpare(fro: number) {
  return () => {
    fro = (fro * 1664525 + 1013904223) >>> 0
    return fro / 4294967296
  }
}

function duk(b: number, h: number) {
  const c = document.createElement('canvas')
  c.width = b
  c.height = h
  return { c, g: c.getContext('2d', { willReadFrequently: true })! }
}

function textur(c: HTMLCanvasElement, farg = true) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  if (farg) t.colorSpace = THREE.SRGBColorSpace
  return t
}

function brus(g: CanvasRenderingContext2D, b: number, h: number, styrka: number, fro = 7) {
  const r = slumpare(fro)
  const bild = g.getImageData(0, 0, b, h)
  for (let i = 0; i < bild.data.length; i += 4) {
    const n = (r() - 0.5) * styrka
    bild.data[i] += n
    bild.data[i + 1] += n
    bild.data[i + 2] += n
  }
  g.putImageData(bild, 0, 0)
}

/** Räknar om en ritad yta till en relief: ljust är högt och mörkt är lågt. */
function relief(k: HTMLCanvasElement, styrka: number, b = k.width, h = k.height, glas?: HTMLCanvasElement) {
  const { g } = duk(b, h)
  g.drawImage(k, 0, 0, b, h)
  const d = g.getImageData(0, 0, b, h)
  const y = new Float32Array(b * h)
  for (let i = 0; i < y.length; i++) y[i] = (d.data[i * 4] * 0.3 + d.data[i * 4 + 1] * 0.6 + d.data[i * 4 + 2] * 0.1) / 255
  if (glas) {
    // Glaset är helt plant och ligger längre in än väggen
    g.drawImage(glas, 0, 0, b, h)
    const q = g.getImageData(0, 0, b, h).data
    for (let i = 0; i < y.length; i++) if (q[i * 4 + 1] < 128) y[i] = 0.3
  }
  const ut = new Uint8Array(b * h * 4)
  for (let j = 0; j < h; j++) {
    const [o, u] = [((j + h - 1) % h) * b, ((j + 1) % h) * b]
    for (let i = 0; i < b; i++) {
      const nx = (y[j * b + ((i + b - 1) % b)] - y[j * b + ((i + 1) % b)]) * styrka
      const ny = (y[u + i] - y[o + i]) * styrka
      const l = 127 / Math.sqrt(nx * nx + ny * ny + 1)
      // Bilden läses nedifrån och upp
      const n = ((h - 1 - j) * b + i) * 4
      ut[n] = 128 + nx * l
      ut[n + 1] = 128 + ny * l
      ut[n + 2] = 128 + l
      ut[n + 3] = 255
    }
  }
  const t = new THREE.DataTexture(ut, b, h)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}
/** Relief till en färdig textur ovan. */
export const reliefAv = (t: THREE.Texture, styrka: number, s = 1024) => relief(t.image as HTMLCanvasElement, styrka, s, s)

const laddare = typeof document === 'undefined' ? null : new THREE.TextureLoader()
/** Fotograferade ytor i mappen bild. Källorna står i README. */
export function foto(namn: string, farg = true) {
  const t = laddare!.load(`bild/${namn}`)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (farg) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Mjuka fläckar som går ihop över kanterna. */
function flackar(g: CanvasRenderingContext2D, s: number, antal: number, farger: string[], min: number, max: number, fro: number) {
  const r = slumpare(fro)
  for (let i = 0; i < antal; i++) {
    const x = r() * s
    const y = r() * s
    const rad = min + r() * (max - min)
    const f = farger[Math.floor(r() * farger.length)]
    for (const dx of [-s, 0, s])
      for (const dy of [-s, 0, s]) {
        if (x + dx + rad < 0 || x + dx - rad > s || y + dy + rad < 0 || y + dy - rad > s) continue
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad)
        gr.addColorStop(0, f)
        gr.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = gr
        g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2)
      }
  }
}

export function asfalt() {
  const s = 1024
  const { c, g } = duk(s, s)
  g.fillStyle = '#6a625b'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 60, ['rgba(40,34,30,.13)', 'rgba(170,156,140,.11)', 'rgba(60,64,74,.10)'], 50, 240, 3)
  const r = slumpare(5)
  for (let i = 0; i < 52000; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(205,192,174,${r() * 0.3})` : `rgba(28,24,22,${r() * 0.26})`
    g.fillRect(r() * s, r() * s, 1 + r() * 1.7, 1 + r() * 1.7)
  }
  // Lagningar i en något annan ton, med tätad skarv
  for (let i = 0; i < 3; i++) {
    const [x, y, b, h] = [60 + r() * 700, 60 + r() * 700, 90 + r() * 150, 70 + r() * 120]
    g.fillStyle = `rgba(48,43,40,${0.1 + r() * 0.1})`
    g.fillRect(x, y, b, h)
    g.strokeStyle = 'rgba(30,26,24,.35)'
    g.lineWidth = 2
    g.strokeRect(x, y, b, h)
  }
  // Sprickor med grenar
  const spricka = (x: number, y: number, v: number, n: number, b: number) => {
    for (let j = 0; j < n; j++) {
      v += (r() - 0.5) * 0.9
      const l = 8 + r() * 20
      const [x2, y2] = [x + Math.cos(v) * l, y + Math.sin(v) * l]
      g.strokeStyle = 'rgba(26,21,19,.72)'
      g.lineWidth = b * (1 - (j / n) * 0.7) * (0.7 + r() * 0.6)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x2, y2)
      g.stroke()
      if (b > 1.6 && r() > 0.86) spricka(x2, y2, v + (r() > 0.5 ? 0.9 : -0.9), 7, b * 0.55)
      ;[x, y] = [x2, y2]
    }
  }
  g.lineCap = 'round'
  for (let i = 0; i < 4; i++) spricka(150 + r() * 720, 150 + r() * 720, r() * 6.28, 20, 2.6)
  brus(g, s, s, 12)
  return textur(c)
}

/** Kantsten av granit: åtta block efter varandra, 9,6 meter. */
export function kantsten() {
  const [b, h] = [2048, 128]
  const { c, g } = duk(b, h)
  const r = slumpare(83)
  let x = 0
  for (let i = 0; i < 8; i++) {
    const l = 138 + r() * 50
    const w = i === 7 ? b - x : 256 + (r() - 0.5) * 70
    g.fillStyle = `rgb(${l},${l * 0.955},${l * 0.875})`
    g.fillRect(x, 0, w, h)
    for (let k = 0; k < 900; k++) {
      g.fillStyle = r() > 0.5 ? `rgba(60,52,46,${r() * 0.3})` : `rgba(255,250,240,${r() * 0.3})`
      g.fillRect(x + r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5)
    }
    g.fillStyle = 'rgba(38,31,26,.85)'
    g.fillRect(x, 0, 4, h)
    g.fillStyle = 'rgba(38,31,26,.25)'
    g.fillRect(x + 4, 0, 5, h)
    x += w
  }
  g.fillStyle = 'rgba(40,33,28,.4)'
  g.fillRect(0, h - 5, b, 5)
  brus(g, b, h, 16)
  return textur(c)
}

/** Brunnslock och gallerbrunn av gjutjärn, sida vid sida. */
export function brunnar() {
  const { c, g } = duk(512, 256)
  g.clearRect(0, 0, 512, 256)
  const ring = (r: number, f: string) => {
    g.fillStyle = f
    g.beginPath()
    g.arc(128, 128, r, 0, 7)
    g.fill()
  }
  ring(126, 'rgba(24,20,18,.75)')
  ring(118, '#6d635a')
  ring(106, '#241f1c')
  ring(102, '#5d544c')
  g.save()
  g.beginPath()
  g.arc(128, 128, 92, 0, 7)
  g.clip()
  for (let y = 36; y < 220; y += 15)
    for (let x = 36; x < 220; x += 15) {
      g.fillStyle = '#2b2522'
      g.fillRect(x, y, 13, 13)
      g.fillStyle = '#7c7066'
      g.fillRect(x + 2, y + 2, 9, 9)
    }
  g.restore()
  for (const x of [76, 180]) {
    g.fillStyle = '#171311'
    g.fillRect(x - 9, 121, 18, 14)
  }
  g.fillStyle = 'rgba(24,20,18,.8)'
  g.fillRect(262, 22, 244, 212)
  g.fillStyle = '#6a5f55'
  g.fillRect(270, 30, 228, 196)
  g.fillStyle = '#0c0a09'
  for (let x = 284; x < 480; x += 24) {
    g.fillRect(x, 44, 14, 78)
    g.fillRect(x, 134, 14, 78)
  }
  brus(g, 512, 256, 26)
  return textur(c)
}

/** Vägmärke för övergångsställe. */
export function overgang() {
  const { c, g } = duk(256, 256)
  g.fillStyle = '#e9eef2'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#1550a8'
  g.fillRect(8, 8, 240, 240)
  g.fillStyle = '#f4f6f7'
  g.beginPath()
  g.moveTo(128, 34)
  g.lineTo(226, 214)
  g.lineTo(30, 214)
  g.fill()
  g.fillStyle = g.strokeStyle = '#111'
  g.beginPath()
  g.arc(130, 88, 11, 0, 7)
  g.fill()
  g.lineCap = g.lineJoin = 'round'
  const streck = (b: number, p: number[]) => {
    g.lineWidth = b
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1])
    g.stroke()
  }
  streck(17, [128, 110, 124, 144])
  streck(9, [128, 108, 150, 124, 160, 140])
  streck(9, [124, 108, 106, 126, 102, 144])
  streck(11, [126, 148, 144, 172, 152, 200])
  streck(11, [122, 148, 112, 176, 94, 198])
  for (const x of [56, 92, 128, 164]) g.fillRect(x, 205, 20, 8)
  return textur(c)
}

/** Ljusa granithällar i förband. */
export function plattor() {
  const s = 1024
  const { c, g } = duk(s, s)
  const r = slumpare(11)
  g.fillStyle = '#7d7469'
  g.fillRect(0, 0, s, s)
  const rad = s / 8
  for (let j = 0; j < 8; j++) {
    const b = s / 5
    for (let i = -1; i < 5; i++) {
      const l = 176 + r() * 24
      g.fillStyle = `rgb(${l + 3},${l - 6},${l - 20})`
      const x = (i + (j % 2) * 0.5) * b
      g.fillRect(x + 1.5, j * rad + 1.5, b - 3, rad - 3)
      if (x < 0) g.fillRect(x + s + 1.5, j * rad + 1.5, b - 3, rad - 3)
      g.fillStyle = 'rgba(255,250,235,.16)'
      g.fillRect(x + 2, j * rad + 2, b - 4, 2)
    }
  }
  flackar(g, s, 40, ['rgba(70,58,44,.10)', 'rgba(240,232,214,.10)'], 40, 200, 4)
  brus(g, s, s, 12)
  return textur(c)
}

/** Smågatsten i bågform. */
export function gatsten() {
  const s = 1024
  const { c, g } = duk(s, s)
  const r = slumpare(19)
  g.fillStyle = '#57514b'
  g.fillRect(0, 0, s, s)
  const n = 20
  const d = s / n
  for (let j = -2; j < n + 2; j++)
    for (let i = 0; i < n; i++) {
      const l = 124 + r() * 40
      g.fillStyle = `rgb(${l + 5},${l - 2},${l - 10})`
      const bage = Math.sin(((i % 10) / 10) * Math.PI) * d * 0.9
      g.beginPath()
      g.roundRect(i * d + 2, j * d - bage + 2 + d, d - 4, d - 4, 7)
      g.fill()
    }
  flackar(g, s, 30, ['rgba(30,26,22,.14)', 'rgba(230,220,200,.07)'], 40, 160, 8)
  brus(g, s, s, 14)
  return textur(c)
}

export function betong() {
  const s = 256
  const { c, g } = duk(s, s)
  g.fillStyle = '#a39b90'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 30, ['rgba(40,40,38,.2)', 'rgba(210,206,196,.14)'], 10, 70, 31)
  g.fillStyle = 'rgba(40,40,40,.35)'
  g.fillRect(0, 0, s, 2)
  g.fillRect(0, 0, 2, s)
  brus(g, s, s, 24)
  return textur(c)
}

export function takpapp() {
  const s = 256
  const { c, g } = duk(s, s)
  g.fillStyle = '#55565a'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 30, ['rgba(20,20,22,.3)', 'rgba(170,168,160,.12)'], 10, 60, 41)
  g.fillStyle = 'rgba(15,15,18,.4)'
  for (let y = 0; y < s; y += 64) g.fillRect(0, y, s, 2)
  brus(g, s, s, 30)
  return textur(c)
}

export function takpannor() {
  const s = 256
  const { c, g } = duk(s, s)
  const r = slumpare(51)
  g.fillStyle = '#9a9a9a'
  g.fillRect(0, 0, s, s)
  const n = 8
  const d = s / n
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const l = 150 + r() * 60
      const gr = g.createLinearGradient(x * d, 0, (x + 1) * d, 0)
      gr.addColorStop(0, `rgb(${l * 0.55},${l * 0.55},${l * 0.55})`)
      gr.addColorStop(0.45, `rgb(${l * 1.1},${l * 1.1},${l * 1.1})`)
      gr.addColorStop(1, `rgb(${l * 0.6},${l * 0.6},${l * 0.6})`)
      g.fillStyle = gr
      g.fillRect(x * d, y * d, d, d)
      g.fillStyle = 'rgba(0,0,0,.45)'
      g.fillRect(x * d, y * d, d, 4)
    }
  brus(g, s, s, 16)
  return textur(c)
}

export const FASADER = ['puts', 'tegel', 'panel', 'kontor', 'plat', 'butik', 'valv', 'slat', 'kraftverk', 'gotik', 'glasvagg'] as const
export type Fasadsort = (typeof FASADER)[number]

/** Bredd i meter på ett fönsterfack. Texturen innehåller 4 fack x 2 våningar. */
export const FACK = 3.1
/** Fackbredd för fasader som avviker */
export const EGNA_FACK: Partial<Record<Fasadsort, number>> = { kraftverk: 6.2, gotik: 4.6, glasvagg: 4 }

const BUTIKER = ['KAFÉ', 'BLOMMOR', 'BOKHANDEL', 'CYKLAR', 'PIZZERIA', 'FRISÖR', 'KONDITORI', 'SKOR']
const SKYLTFARG = ['#7d1f22', '#1f4a3a', '#24406e', '#2b2c30', '#8a4a1a', '#5b2a55', '#a3782a', '#1d5560']

/**
 * Ritar en fasad: 4 fack breda och 2 våningar höga. Väggen är nästan vit och färgas per hus.
 * Den andra bilden visar var det är glas: grön kanal 0 = glas, 1 = vägg. Röd kanal 1 = lysande skylt.
 */
export function fasad(sort: Fasadsort, fin = true) {
  const K = fin ? 2 : 1
  const B = 1024
  const H = 512
  const { c, g } = duk(B * K, H * K)
  const { c: cr, g: gr } = duk(B, H)
  g.scale(K, K)
  const r = slumpare(sort.length * 97 + sort.charCodeAt(0))
  gr.fillStyle = '#0f0'
  gr.fillRect(0, 0, B, H)
  const rita = (f: string, x: number, y: number, b: number, h: number) => {
    g.fillStyle = f
    g.fillRect(x, y, b, h)
  }

  rita('#e4e0d8', 0, 0, B, H)
  if (sort === 'tegel') {
    rita('#b9b2a8', 0, 0, B, H)
    for (let y = 0; y < H; y += 6.4)
      for (let x = -20; x < B; x += 17) {
        const l = 196 + r() * 38
        rita(`rgb(${l},${l * 0.96},${l * 0.93})`, x + (Math.round(y / 6.4) % 2) * 8.5, y + 0.7, 16, 5.2)
      }
  } else if (sort === 'panel') {
    for (let x = 0; x < B; x += 16) {
      const l = 222 + r() * 14
      rita(`rgb(${l},${l},${l})`, x, 0, 16, H)
      rita('rgba(0,0,0,.2)', x, 0, 1.6, H)
      rita('rgba(255,255,255,.3)', x + 1.6, 0, 1.6, H)
    }
  } else if (sort === 'plat') {
    for (let x = 0; x < B; x += 32) {
      const lg = g.createLinearGradient(x, 0, x + 32, 0)
      lg.addColorStop(0, '#b4b4b4')
      lg.addColorStop(0.3, '#e6e6e6')
      lg.addColorStop(0.7, '#dcdcdc')
      lg.addColorStop(1, '#a8a8a8')
      g.fillStyle = lg
      g.fillRect(x, 0, 32, H)
    }
  } else if (sort === 'kraftverk' || sort === 'gotik' || sort === 'valv') {
    // Huggen sten i förband
    const rh = sort === 'gotik' ? 20 : 32
    const lang = sort === 'valv' ? 64 : 0
    for (let y = 0; y < H; y += rh)
      for (let x = lang ? -((y / rh) % 2) * 32 : -60; x < B; ) {
        const b = lang || 34 + r() * 46
        const l = (lang ? 206 : 178) + r() * (lang ? 20 : 50)
        rita(`rgb(${l},${l * 0.985},${l * 0.955})`, x, y, b, rh)
        rita('rgba(255,255,255,.28)', x + 1.5, y + 1.5, b - 3, 1.6)
        rita('rgba(40,32,24,.42)', x, y + rh - 2.2, b, 2.2)
        rita('rgba(40,32,24,.34)', x + b - 1.8, y, 1.8, rh)
        x += b
      }
  } else if (sort === 'kontor') {
    rita('#dcdad5', 0, 0, B, H)
    for (let x = 0; x < B; x += 128) rita('rgba(0,0,0,.14)', x, 0, 1.5, H)
  }
  // Putsens mjuka åldrande: några få svaga rinningar
  if (sort === 'puts' || sort === 'slat')
    for (let i = 0; i < 18; i++) {
      const lg = g.createLinearGradient(0, 0, 0, H)
      lg.addColorStop(0, `rgba(80,68,52,${r() * 0.05})`)
      lg.addColorStop(1, 'rgba(80,68,52,0)')
      g.fillStyle = lg
      g.fillRect(r() * B, 0, 20 + r() * 80, H)
    }
  g.setTransform(1, 0, 0, 1, 0, 0)
  brus(g, B * K, H * K, 7, 13)
  g.scale(K, K)

  /** En glasruta med spegling av himlen */
  const ruta = (x: number, y: number, b: number, h: number) => {
    const l = r() * 14
    const lg = g.createLinearGradient(x, y, x + b * 0.5, y + h)
    lg.addColorStop(0, `rgb(${88 + l},${108 + l},${134 + l})`)
    lg.addColorStop(0.55, `rgb(${52 + l},${66 + l},${86 + l})`)
    lg.addColorStop(1, `rgb(${40 + l},${50 + l},${66 + l})`)
    g.fillStyle = lg
    g.fillRect(x, y, b, h)
    gr.fillStyle = '#000'
    gr.fillRect(x, y, b, h)
  }
  const glas = (x: number, y: number, b: number, h: number, rutor: number, tvarpost: boolean, karm: string, omfattning = '') => {
    if (omfattning) {
      rita(omfattning, x - 13, y - 15, b + 26, h + 19)
      rita('rgba(0,0,0,.18)', x - 13, y - 15, 1.5, h + 19)
      rita('rgba(0,0,0,.2)', x + b + 11.5, y - 15, 1.5, h + 19)
      rita('rgba(255,255,255,.5)', x - 17, y - 21, b + 34, 6)
      rita('rgba(0,0,0,.26)', x - 17, y - 15, b + 34, 2.5)
    }
    rita('rgba(20,16,12,.55)', x - 4, y - 5, b + 8, h + 7)
    rita(karm, x - 2, y - 2, b + 4, h + 4)
    const rb = b / rutor
    for (let i = 0; i < rutor; i++)
      for (const [a, d] of tvarpost ? [[0, 0.29], [0.32, 0.68]] : [[0, 1]]) ruta(x + i * rb + 2.5, y + a * h + 2, rb - 5, d * h - 4)
    rita('rgba(0,0,0,.3)', x, y, b, 4)
    rita('#eceae4', x - 9, y + h + 2, b + 18, 5)
    rita('rgba(0,0,0,.3)', x - 9, y + h + 7, b + 18, 3)
  }
  const valv = (vx: number, vb: number, t: number, bott: number, m: number, spets = false) => {
    const p = new Path2D()
    const [a, b] = [vx - m, vx + vb + m]
    p.moveTo(a, bott + m)
    p.lineTo(a, t)
    if (spets) {
      p.quadraticCurveTo(a + 4, t - 40, (a + b) / 2, t - 58 - m)
      p.quadraticCurveTo(b - 4, t - 40, b, t)
    } else p.arc((a + b) / 2, t, (b - a) / 2, Math.PI, 0)
    p.lineTo(b, bott + m)
    p.closePath()
    return p
  }

  for (let v = 0; v < 2; v++)
    for (let f = 0; f < 4; f++) {
      const x = f * 256
      const y = v * 256
      if (sort === 'glasvagg') {
        glas(x + 4, y + 8, 248, 176, 2, false, '#9aa3a8')
        rita('#7b878e', x + 2, y + 194, 252, 56)
      } else if (sort === 'valv') {
        // Bottenvåning i sten: välvda fönster och en port
        const port = f === 2
        const [vx, vb, t, bott] = port ? [x + 70, 116, y + 88, y + 256] : [x + 72, 112, y + 92, y + 206]
        g.fillStyle = '#efe9dd'
        g.fill(valv(vx, vb, t, bott, 14))
        g.strokeStyle = 'rgba(50,40,30,.45)'
        g.lineWidth = 2
        g.stroke(valv(vx, vb, t, bott, 14))
        g.fillStyle = 'rgba(20,16,12,.6)'
        g.fill(valv(vx, vb, t, bott, 4))
        g.fillStyle = port ? '#4a3323' : '#5a4636'
        g.fill(valv(vx, vb, t, bott, 0))
        g.save()
        g.clip(valv(vx, vb, t, bott, 0))
        gr.save()
        gr.clip(valv(vx, vb, t, bott, 0))
        if (port) {
          ruta(vx + 6, t - 54, vb - 12, 50)
          for (const s of [0, 1]) {
            const dx = vx + 5 + (s * (vb - 6)) / 2
            rita('#6b4a31', dx, t + 4, vb / 2 - 7, 170)
            ruta(dx + 9, t + 14, vb / 2 - 25, 66)
            rita('rgba(0,0,0,.28)', dx + 9, t + 92, vb / 2 - 25, 56)
            rita('rgba(255,235,200,.1)', dx + 11, t + 94, vb / 2 - 29, 52)
          }
        } else {
          ruta(vx + 4, t - 56, vb / 2 - 7, 54)
          ruta(vx + vb / 2 + 3, t - 56, vb / 2 - 7, 54)
          ruta(vx + 4, t + 4, vb / 2 - 7, bott - t - 8)
          ruta(vx + vb / 2 + 3, t + 4, vb / 2 - 7, bott - t - 8)
        }
        g.restore()
        gr.restore()
        if (!port) rita('#efe9dd', vx - 16, bott + 1, vb + 32, 8)
        rita('rgba(60,50,40,.35)', x, y + 240, port ? 66 : 256, 16)
        if (port) rita('rgba(60,50,40,.35)', x + 190, y + 240, 66, 16)
      } else if (sort === 'kraftverk' || sort === 'gotik') {
        // Högt välvt fönster med spröjs
        const spets = sort === 'gotik'
        const [vx, vb, t] = spets ? [x + 88, 80, y + 74] : [x + 58, 140, y + 70]
        g.fillStyle = '#f2ede1'
        g.fill(valv(vx, vb, t, y + 236, 9, spets))
        g.fillStyle = '#2c3844'
        g.fill(valv(vx, vb, t, y + 236, 0, spets))
        gr.fillStyle = '#000'
        gr.fill(valv(vx, vb, t, y + 236, 0, spets))
        g.save()
        g.clip(valv(vx, vb, t, y + 236, 0, spets))
        rita('rgba(130,160,185,.3)', vx, y, vb * 0.4, 256)
        for (let i = 1; i < 5; i++) rita('#1b1d1f', vx + (vb * i) / 5 - 1.5, y, 3, 256)
        for (let i = 0; i < 9; i++) rita('#1b1d1f', vx, y + 24 + i * 25, vb, 3)
        g.restore()
      } else if (sort === 'puts') glas(x + 80, y + 58, 96, 138, 2, true, '#f1ede4', '#efebe2')
      else if (sort === 'tegel') glas(x + 72, y + 64, 112, 118, 2, true, '#f6f3ec')
      else if (sort === 'panel') {
        rita('#f6f4ee', x + 66, y + 58, 124, 134)
        glas(x + 80, y + 72, 96, 106, 2, true, '#fbfaf5')
      } else if (sort === 'kontor') {
        glas(x + 6, y + 62, 244, 122, 3, false, '#575c62')
        rita('rgba(0,0,0,.1)', x, y + 196, 256, 60)
      } else if (sort === 'plat' && v === 0 && f % 2 === 0) glas(x + 30, y + 40, 196, 52, 4, false, '#6a6d70')
      else if (sort === 'butik') {
        const n = v * 4 + f
        // Pelare av sten, sockel, skyltfönster, dörr, skyltband och markis
        rita('#d9d2c5', x, y, 256, 256)
        rita('rgba(50,40,30,.3)', x, y + 249, 256, 7)
        rita('rgba(50,40,30,.25)', x, y, 2, 256)
        rita('#2e2a28', x + 14, y + 26, 228, 222)
        rita(SKYLTFARG[n], x + 14, y + 26, 228, 38)
        rita('rgba(255,255,255,.12)', x + 14, y + 26, 228, 3)
        g.fillStyle = gr.fillStyle = '#fff6e4'
        g.font = '850 32px "Sofia Sans Extra Condensed Variable", sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(BUTIKER[n], x + 128, y + 47, 200)
        gr.font = g.font
        gr.textAlign = 'center'
        gr.textBaseline = 'middle'
        gr.fillStyle = '#ff0'
        gr.fillText(BUTIKER[n], x + 128, y + 47, 200)
        const dorr = f % 2 === 0
        ruta(x + 20, y + 78, dorr ? 146 : 104, 146)
        if (dorr) {
          rita('#4b3a2c', x + 174, y + 74, 62, 176)
          ruta(x + 182, y + 82, 46, 124)
          rita('#c9a24a', x + 180, y + 156, 3, 22)
        } else ruta(x + 131, y + 78, 105, 146)
        if (n % 3 !== 1) {
          for (let i = 0; i < 12; i++) rita(i % 2 ? '#efe6d4' : SKYLTFARG[(n + 3) % 8], x + 14 + i * 19, y + 66, 19, 24)
          rita('rgba(0,0,0,.3)', x + 14, y + 90, 228, 6)
        }
      }
    }
  return { karta: textur(c), grovhet: textur(cr, false), relief: fin ? relief(c, 1.6, B, H, cr) : null }
}

/** Plåttak med stående falsar. */
export function falsatPlat() {
  const { c, g } = duk(256, 256)
  g.fillStyle = '#cfd0d2'
  g.fillRect(0, 0, 256, 256)
  for (let x = 0; x < 256; x += 64) {
    g.fillStyle = 'rgba(0,0,0,.4)'
    g.fillRect(x + 4, 0, 4, 256)
    g.fillStyle = 'rgba(255,255,255,.5)'
    g.fillRect(x, 0, 4, 256)
  }
  flackar(g, 256, 16, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.1)'], 20, 80, 47)
  return textur(c)
}

/** Fönstret i en takkupa. */
export function takkupa() {
  const { c, g } = duk(128, 128)
  const { c: cr, g: gr } = duk(128, 128)
  g.fillStyle = '#f4f0e6'
  g.fillRect(0, 0, 128, 128)
  gr.fillStyle = '#0f0'
  gr.fillRect(0, 0, 128, 128)
  for (const x of [18, 67])
    for (const [y, h] of [[14, 30], [49, 64]]) {
      const lg = g.createLinearGradient(x, y, x + 30, y + h)
      lg.addColorStop(0, '#6d86a4')
      lg.addColorStop(1, '#333f52')
      g.fillStyle = lg
      g.fillRect(x, y, 43, h)
      gr.fillStyle = '#000'
      gr.fillRect(x, y, 43, h)
    }
  return { karta: textur(c), grovhet: textur(cr, false) }
}

/** Normalkarta för vattenytan, uppbyggd av vågor som går ihop över kanterna. */
export function vagor() {
  const s = 256
  const { c, g } = duk(s, s)
  const r = slumpare(71)
  const vag = Array.from({ length: 26 }, () => {
    const kx = Math.round((r() - 0.5) * 22)
    const ky = Math.round((r() - 0.5) * 22)
    return { kx, ky, f: r() * 6.28, a: 1 / (3 + Math.hypot(kx, ky)) }
  })
  const bild = g.createImageData(s, s)
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      let dx = 0
      let dy = 0
      for (const v of vag) {
        const k = Math.cos(((x * v.kx + y * v.ky) / s) * Math.PI * 2 + v.f) * v.a
        dx += k * v.kx
        dy += k * v.ky
      }
      const n = new THREE.Vector3(-dx * 0.14, -dy * 0.14, 1).normalize()
      const i = (y * s + x) * 4
      bild.data[i] = (n.x * 0.5 + 0.5) * 255
      bild.data[i + 1] = (n.y * 0.5 + 0.5) * 255
      bild.data[i + 2] = (n.z * 0.5 + 0.5) * 255
      bild.data[i + 3] = 255
    }
  g.putImageData(bild, 0, 0)
  return textur(c, false)
}

export function skylt(text: string) {
  const { c, g } = duk(256, 56)
  g.fillStyle = '#f4f4f0'
  g.fillRect(0, 0, 256, 56)
  g.fillStyle = '#1f4aa8'
  g.fillRect(0, 0, 24, 56)
  g.fillStyle = '#16171a'
  g.font = '700 42px sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 140, 30)
  return textur(c)
}

export function berg() {
  const s = 512
  const { c, g } = duk(s, s)
  g.fillStyle = '#77716a'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 90, ['rgba(40,38,36,.34)', 'rgba(170,160,148,.26)', 'rgba(96,104,72,.2)', 'rgba(120,92,76,.18)'], 14, 90, 81)
  const r = slumpare(83)
  for (let i = 0; i < 70; i++) {
    let x = r() * s
    let y = r() * s
    g.strokeStyle = r() > 0.4 ? `rgba(22,20,20,${0.25 + r() * 0.4})` : `rgba(214,206,196,${r() * 0.3})`
    g.lineWidth = 0.7 + r() * 2.4
    g.beginPath()
    g.moveTo(x, y)
    for (let j = 0; j < 7; j++) g.lineTo((x += (r() - 0.5) * 60), (y += 8 + r() * 30))
    g.stroke()
  }
  brus(g, s, s, 34)
  return textur(c)
}

/** Stora ljusa plattor med mörka band av gatsten, för torgen. */
export function torgsten() {
  const s = 1024
  const { c, g } = duk(s, s)
  const r = slumpare(91)
  g.fillStyle = '#6a655f'
  g.fillRect(0, 0, s, s)
  const n = 16
  const d = s / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const rand = i % 8 === 0 || j % 8 === 0
      if (rand) {
        for (let a = 0; a < 4; a++)
          for (let b = 0; b < 4; b++) {
            const l = 112 + r() * 26
            g.fillStyle = `rgb(${l},${l - 2},${l - 3})`
            g.fillRect(i * d + (a * d) / 4 + 1, j * d + (b * d) / 4 + 1, d / 4 - 2, d / 4 - 2)
          }
      } else {
        const l = 172 + r() * 22
        g.fillStyle = `rgb(${l + 3},${l - 5},${l - 18})`
        g.fillRect(i * d + 1.5, j * d + 1.5, d - 3, d - 3)
      }
    }
  flackar(g, s, 26, ['rgba(40,38,34,.14)', 'rgba(230,226,215,.1)'], 40, 160, 14)
  brus(g, s, s, 20)
  return textur(c)
}

export function text(rad: string, bredd: number, farg: string, bak: string | null, typsnitt = '800 96px "Sofia Sans Extra Condensed Variable", sans-serif') {
  const { c, g } = duk(bredd, 160)
  if (bak) {
    g.fillStyle = bak
    g.fillRect(0, 0, bredd, 160)
  }
  g.fillStyle = farg
  g.font = typsnitt
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(rad, bredd / 2, 88, bredd - 40)
  return textur(c)
}

/** Stubbåker i rader. */
export function aker() {
  const s = 1024
  const { c, g } = duk(s, s)
  const r = slumpare(301)
  g.fillStyle = '#8a7444'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 60, ['rgba(70,56,32,.3)', 'rgba(196,172,108,.24)', 'rgba(98,104,54,.24)'], 40, 200, 302)
  for (let j = 0; j < 64; j++) {
    const x = (j * s) / 64
    g.fillStyle = 'rgba(52,40,24,.42)'
    g.fillRect(x, 0, 6, s)
    for (let i = 0; i < 260; i++) {
      const y = r() * s
      g.strokeStyle = `rgba(${200 + r() * 40},${176 + r() * 34},${110 + r() * 40},${0.35 + r() * 0.4})`
      g.lineWidth = 1 + r()
      g.beginPath()
      g.moveTo(x + 9 + r() * 6, y)
      g.lineTo(x + 7 + r() * 11, y + 6 + r() * 12)
      g.stroke()
    }
  }
  brus(g, s, s, 24)
  return textur(c)
}

export function grus() {
  const s = 512
  const { c, g } = duk(s, s)
  const r = slumpare(311)
  g.fillStyle = '#857b6c'
  g.fillRect(0, 0, s, s)
  for (let i = 0; i < 9000; i++) {
    const l = 90 + r() * 110
    g.fillStyle = `rgb(${l + 6},${l},${l - 10})`
    g.beginPath()
    g.ellipse(r() * s, r() * s, 1 + r() * 2.6, 0.8 + r() * 2, r() * 3, 0, 6.3)
    g.fill()
  }
  flackar(g, s, 20, ['rgba(50,42,32,.2)', 'rgba(200,190,170,.12)'], 30, 120, 312)
  brus(g, s, s, 20)
  return textur(c)
}

/** Viltstängsel: ett fack på fyra meter med trästolpe och nät. */
export function stangsel() {
  const { c, g } = duk(512, 256)
  g.strokeStyle = 'rgba(150,156,156,1)'
  g.lineWidth = 2
  for (let x = 0; x < 512; x += 26) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, 256)
    g.stroke()
  }
  for (let y = 4; y < 256; y += 8 + (256 - y) * 0.09) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(512, y)
    g.stroke()
  }
  g.fillStyle = '#6d5b46'
  g.fillRect(0, 0, 13, 256)
  return textur(c)
}

/** Grangren med barr, spetsen uppåt i bilden. */
export function grangren() {
  const { c, g } = duk(512, 512)
  g.scale(2, 2)
  const r = slumpare(331)
  const kvist = (x: number, y: number, v: number, l: number, djup: number) => {
    const [x2, y2] = [x + Math.cos(v) * l, y - Math.sin(v) * l]
    g.strokeStyle = '#3a2c1e'
    g.lineWidth = djup ? 1.5 : 4
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x2, y2)
    g.stroke()
    const n = Math.floor(l / 1.5)
    for (let i = 0; i < n; i++) {
      const t = i / n
      const [px, py] = [x + (x2 - x) * t, y + (y2 - y) * t]
      for (const sida of [1, -1]) {
        const w = v + sida * (0.7 + r() * 0.4)
        const ln = 5 + r() * 5
        const l0 = 12 + r() * r() * 88
        g.strokeStyle = `rgb(${l0 * 0.6},${l0 + 10},${l0 * 0.42})`
        g.lineWidth = 0.9
        g.beginPath()
        g.moveTo(px, py)
        g.lineTo(px + Math.cos(w) * ln, py - Math.sin(w) * ln)
        g.stroke()
      }
    }
    if (!djup) for (let i = 1; i < 9; i++) for (const sida of [1, -1]) kvist(x + (x2 - x) * (i / 9.5), y + (y2 - y) * (i / 9.5), v + sida * 0.85, (1 - i / 10) * 100, 1)
  }
  kvist(128, 252, Math.PI / 2, 236, 0)
  const t = textur(c)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** Hela granar sedda från sidan, för skogen på håll. */
export function gransiluett() {
  const { c, g } = duk(256, 512)
  const r = slumpare(341)
  g.fillStyle = '#4a3a2a'
  g.fillRect(122, 440, 12, 72)
  for (let i = 0; i < 5200; i++) {
    const t = Math.sqrt(r())
    const y = 6 + t * 470
    const lager = 0.72 + 0.28 * (((y * 0.045) % 1) + 0.1)
    const x = 128 + (r() + r() - 1) * (4 + t * 112) * lager
    const l = 10 + r() * r() * 74 + (x < 128 ? 6 : 0)
    g.strokeStyle = `rgb(${l * 0.62},${l + 10},${l * 0.44})`
    g.lineWidth = 2.6
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (x - 128) * 0.1 + (r() - 0.5) * 8, y + 6 + r() * 12)
    g.stroke()
  }
  const t = textur(c)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** Vägmärke med flera rader. */
export function vagskylt(rader: string[], bak: string, fram: string) {
  const { c, g } = duk(512, 128 * rader.length)
  g.fillStyle = fram
  g.beginPath()
  g.roundRect(0, 0, 512, c.height, 26)
  g.fill()
  g.fillStyle = bak
  g.beginPath()
  g.roundRect(9, 9, 494, c.height - 18, 20)
  g.fill()
  g.fillStyle = fram
  g.font = '600 74px "Familjen Grotesk Variable", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  rader.forEach((t, i) => g.fillText(t, 256, 128 * i + 68, 460))
  return textur(c)
}

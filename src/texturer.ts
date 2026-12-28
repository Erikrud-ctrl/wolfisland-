import * as THREE from 'three'

/** Alla texturer ritas i koden, så att inga bilder behöver laddas ned. */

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
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(205,192,174,${r() * 0.2})` : `rgba(28,24,22,${r() * 0.26})`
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

export function gras() {
  const s = 512
  const { c, g } = duk(s, s)
  g.fillStyle = '#4c6130'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 60, ['rgba(120,128,58,.28)', 'rgba(34,54,20,.32)', 'rgba(120,118,62,.10)'], 20, 100, 21)
  const r = slumpare(22)
  for (let i = 0; i < 16000; i++) {
    const l = r()
    g.strokeStyle = l > 0.5 ? `rgba(146,164,82,${0.12 + r() * 0.25})` : `rgba(26,42,14,${0.12 + r() * 0.3})`
    const x = r() * s
    const y = r() * s
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (r() - 0.5) * 5, y - 2 - r() * 6)
    g.stroke()
  }
  brus(g, s, s, 18)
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
  return { karta: textur(c), grovhet: textur(cr, false) }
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

export function lov() {
  const s = 256
  const { c, g } = duk(s, s)
  const r = slumpare(61)
  g.clearRect(0, 0, s, s)
  for (let i = 0; i < 520; i++) {
    const v = r() * Math.PI * 2
    const rad = Math.sqrt(r()) * 108 * (0.82 + 0.18 * Math.sin(v * 5))
    const x = s / 2 + Math.cos(v) * rad
    const y = s / 2 + Math.sin(v) * rad
    const l = 0.5 + r() * 0.6
    g.fillStyle = `rgb(${118 * l},${146 * l},${62 * l})`
    g.save()
    g.translate(x, y)
    g.rotate(r() * Math.PI)
    g.beginPath()
    g.ellipse(0, 0, 9 + r() * 5, 4 + r() * 3, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  const t = textur(c)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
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

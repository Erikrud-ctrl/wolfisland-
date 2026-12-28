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
  const s = 512
  const { c, g } = duk(s, s)
  g.fillStyle = '#5b5c5e'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 40, ['rgba(20,20,22,.16)', 'rgba(190,188,180,.10)'], 30, 130, 3)
  const r = slumpare(5)
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(200,198,190,${r() * 0.35})` : `rgba(15,15,18,${r() * 0.45})`
    g.fillRect(r() * s, r() * s, 1 + r() * 1.6, 1 + r() * 1.6)
  }
  g.strokeStyle = 'rgba(25,25,28,.55)'
  for (let i = 0; i < 5; i++) {
    let x = r() * s
    let y = r() * s
    g.lineWidth = 0.8 + r()
    g.beginPath()
    g.moveTo(x, y)
    for (let j = 0; j < 12; j++) g.lineTo((x += (r() - 0.5) * 34), (y += (r() - 0.35) * 26))
    g.stroke()
  }
  brus(g, s, s, 26)
  return textur(c)
}

export function plattor() {
  const s = 512
  const { c, g } = duk(s, s)
  const r = slumpare(11)
  g.fillStyle = '#77746f'
  g.fillRect(0, 0, s, s)
  const n = 8
  const d = s / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const l = 146 + r() * 26
      g.fillStyle = `rgb(${l},${l - 3},${l - 9})`
      g.fillRect(i * d + 1.5, j * d + 1.5, d - 3, d - 3)
    }
  flackar(g, s, 26, ['rgba(40,38,34,.16)', 'rgba(230,226,215,.10)'], 20, 90, 4)
  brus(g, s, s, 22)
  return textur(c)
}

export function gatsten() {
  const s = 512
  const { c, g } = duk(s, s)
  const r = slumpare(19)
  g.fillStyle = '#605c57'
  g.fillRect(0, 0, s, s)
  const n = 16
  const d = s / n
  for (let i = 0; i < n; i++)
    for (let j = -1; j < n; j++) {
      const l = 118 + r() * 34
      g.fillStyle = `rgb(${l + 3},${l - 1},${l - 6})`
      g.beginPath()
      g.roundRect(i * d + 1.5, (j + (i % 2) / 2) * d + 1.5, d - 3, d - 3, 5)
      g.fill()
    }
  flackar(g, s, 20, ['rgba(30,28,25,.18)'], 20, 80, 8)
  brus(g, s, s, 24)
  return textur(c)
}

export function gras() {
  const s = 512
  const { c, g } = duk(s, s)
  g.fillStyle = '#54662f'
  g.fillRect(0, 0, s, s)
  flackar(g, s, 60, ['rgba(120,128,58,.28)', 'rgba(34,54,20,.32)', 'rgba(128,112,68,.16)'], 20, 100, 21)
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
  g.fillStyle = '#8d8a84'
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

export const FASADER = ['puts', 'tegel', 'panel', 'kontor', 'plat', 'butik', 'slat', 'kraftverk', 'gotik', 'glasvagg'] as const
export type Fasadsort = (typeof FASADER)[number]

/** Bredd i meter på ett fönsterfack. Texturen innehåller 4 fack x 2 våningar. */
export const FACK = 3.1
/** Fackbredd för fasader som avviker */
export const EGNA_FACK: Partial<Record<Fasadsort, number>> = { kraftverk: 6.2, gotik: 4.6, glasvagg: 4 }

export function fasad(sort: Fasadsort) {
  const B = 1024
  const H = 512
  const { c, g } = duk(B, H)
  const { c: cr, g: gr } = duk(B, H)
  const r = slumpare(sort.length * 97 + sort.charCodeAt(0))
  gr.fillStyle = '#fff'
  gr.fillRect(0, 0, B, H)

  // Väggmaterialet är ljust och färgas per hus
  g.fillStyle = '#d9d7d2'
  g.fillRect(0, 0, B, H)
  if (sort === 'tegel') {
    g.fillStyle = '#c9c4bd'
    g.fillRect(0, 0, B, H)
    for (let y = 0; y < H; y += 8)
      for (let x = -20; x < B; x += 21) {
        const l = 170 + r() * 62
        g.fillStyle = `rgb(${l},${l * 0.94},${l * 0.9})`
        g.fillRect(x + ((y / 8) % 2) * 10.5, y + 1, 19.5, 6.4)
      }
  } else if (sort === 'panel') {
    for (let x = 0; x < B; x += 16) {
      const l = 205 + r() * 26
      g.fillStyle = `rgb(${l},${l},${l})`
      g.fillRect(x, 0, 16, H)
      g.fillStyle = 'rgba(0,0,0,.28)'
      g.fillRect(x, 0, 2, H)
      g.fillStyle = 'rgba(255,255,255,.3)'
      g.fillRect(x + 2, 0, 2, H)
    }
  } else if (sort === 'plat') {
    for (let x = 0; x < B; x += 32) {
      const lg = g.createLinearGradient(x, 0, x + 32, 0)
      lg.addColorStop(0, '#a9a9a9')
      lg.addColorStop(0.3, '#e6e6e6')
      lg.addColorStop(0.7, '#dcdcdc')
      lg.addColorStop(1, '#9d9d9d')
      g.fillStyle = lg
      g.fillRect(x, 0, 32, H)
    }
  } else if (sort === 'kontor') {
    g.fillStyle = '#cfcfcd'
    g.fillRect(0, 0, B, H)
    g.fillStyle = 'rgba(0,0,0,.18)'
    for (let x = 0; x < B; x += 256) g.fillRect(x, 0, 3, H)
  }
  if (sort === 'kraftverk' || sort === 'gotik') {
    // Huggen sten i förband
    const rh = sort === 'gotik' ? 20 : 32
    for (let y = 0; y < H; y += rh)
      for (let x = -60; x < B; ) {
        const b = 34 + r() * 46
        const l = 168 + r() * 62
        g.fillStyle = `rgb(${l},${l * 0.985},${l * 0.96})`
        g.fillRect(x + 1, y + 1, b - 2, rh - 2)
        g.fillStyle = 'rgba(0,0,0,.16)'
        g.fillRect(x + 1, y + rh - 4, b - 2, 3)
        x += b
      }
  }
  if (sort === 'puts' || sort === 'slat' || sort === 'kontor') {
    for (let i = 0; i < 40; i++) {
      const x = r() * B
      const lg = g.createLinearGradient(0, 0, 0, H)
      lg.addColorStop(0, `rgba(60,55,48,${r() * 0.1})`)
      lg.addColorStop(1, 'rgba(60,55,48,0)')
      g.fillStyle = lg
      g.fillRect(x, 0, 10 + r() * 50, H)
    }
  }
  brus(g, B, H, 14, 13)

  const glas = (x: number, y: number, b: number, h: number, rutor: number, tvarpost: boolean, karm: string) => {
    g.fillStyle = 'rgba(0,0,0,.38)'
    g.fillRect(x - 5, y - 7, b + 10, h + 9)
    g.fillStyle = karm
    g.fillRect(x - 3, y - 3, b + 6, h + 6)
    const rb = b / rutor
    for (let i = 0; i < rutor; i++) {
      const delar = tvarpost ? [[0, 0.3], [0.33, 0.67]] : [[0, 1]]
      for (const [a, d] of delar) {
        const X = x + i * rb + 2
        const Y = y + a * h + 1
        const W = rb - 4
        const D = d * h - 2
        const lg = g.createLinearGradient(X, Y, X + W * 0.4, Y + D)
        const l = 26 + r() * 26
        lg.addColorStop(0, `rgb(${l + 26},${l + 34},${l + 42})`)
        lg.addColorStop(1, `rgb(${l * 0.6},${l * 0.68},${l * 0.78})`)
        g.fillStyle = lg
        g.fillRect(X, Y, W, D)
        gr.fillStyle = '#001200'
        gr.fillRect(X, Y, W, D)
      }
    }
    // Gardin i vissa fönster
    if (r() > 0.55 && sort !== 'kontor' && sort !== 'butik') {
      g.fillStyle = `rgba(226,220,206,${0.25 + r() * 0.35})`
      g.fillRect(x + 3, y + 3, b * 0.2, h - 6)
      g.fillRect(x + b * 0.8 - 3, y + 3, b * 0.2, h - 6)
    }
    g.fillStyle = 'rgba(0,0,0,.35)'
    g.fillRect(x, y, b, 5)
    g.fillStyle = 'rgba(245,245,240,.8)'
    g.fillRect(x - 6, y + h + 3, b + 12, 4)
    g.fillStyle = 'rgba(0,0,0,.25)'
    g.fillRect(x - 6, y + h + 7, b + 12, 5)
  }

  for (let v = 0; v < 2; v++)
    for (let f = 0; f < 4; f++) {
      const x = f * 256
      const y = v * 256
      if (sort === 'glasvagg') {
        glas(x + 4, y + 8, 248, 176, 2, false, '#8d9396')
        g.fillStyle = '#5c666b'
        g.fillRect(x + 2, y + 194, 252, 56)
      } else if (sort === 'kraftverk' || sort === 'gotik') {
        // Högt välvt fönster med spröjs
        const [vx, vb, topp] = sort === 'gotik' ? [x + 88, 80, 74] : [x + 58, 140, 70]
        const bage = (m: number) => {
          const p = new Path2D()
          const [a, b, t] = [vx - m, vx + vb + m, y + topp]
          p.moveTo(a, y + 236 + m)
          p.lineTo(a, t)
          if (sort === 'gotik') {
            p.quadraticCurveTo(a + 4, t - 40, (a + b) / 2, t - 58 - m)
            p.quadraticCurveTo(b - 4, t - 40, b, t)
          } else p.arc((a + b) / 2, t, (b - a) / 2, Math.PI, 0)
          p.lineTo(b, y + 236 + m)
          p.closePath()
          return p
        }
        g.fillStyle = '#efece4'
        g.fill(bage(9))
        g.fillStyle = '#26313a'
        g.fill(bage(0))
        gr.fillStyle = '#001200'
        gr.fill(bage(0))
        g.save()
        g.clip(bage(0))
        g.fillStyle = 'rgba(120,150,170,.25)'
        g.fillRect(vx, y, vb * 0.4, 256)
        g.fillStyle = '#1b1d1f'
        for (let i = 1; i < 5; i++) g.fillRect(vx + (vb * i) / 5 - 1.5, y, 3, 256)
        for (let i = 0; i < 9; i++) g.fillRect(vx, y + 24 + i * 25, vb, 3)
        g.restore()
      } else if (sort === 'puts') glas(x + 78, y + 62, 100, 124, 2, true, '#efece4')
      else if (sort === 'tegel') glas(x + 66, y + 66, 124, 112, 2, false, '#f1efe9')
      else if (sort === 'panel') {
        g.fillStyle = '#f2f1ec'
        g.fillRect(x + 66, y + 58, 124, 134)
        glas(x + 80, y + 72, 96, 106, 2, true, '#fbfaf5')
      } else if (sort === 'kontor') glas(x + 6, y + 70, 244, 122, 3, false, '#4c4f52')
      else if (sort === 'plat' && v === 0 && f % 2 === 0) glas(x + 30, y + 40, 196, 52, 4, false, '#6a6d70')
      else if (sort === 'butik') {
        g.fillStyle = 'rgba(38,38,40,.92)'
        g.fillRect(x + 8, y + 26, 240, 34)
        glas(x + 14, y + 66, f % 2 ? 228 : 150, 164, f % 2 ? 2 : 1, false, '#2d2f31')
        if (f % 2 === 0) glas(x + 182, y + 66, 58, 184, 1, false, '#2d2f31')
        g.fillStyle = 'rgba(90,86,80,.9)'
        g.fillRect(x, y + 246, 256, 10)
      }
    }
  const karta = textur(c)
  const grovhet = textur(cr, false)
  return { karta, grovhet }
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
            const l = 78 + r() * 26
            g.fillStyle = `rgb(${l},${l - 2},${l - 3})`
            g.fillRect(i * d + (a * d) / 4 + 1, j * d + (b * d) / 4 + 1, d / 4 - 2, d / 4 - 2)
          }
      } else {
        const l = 150 + r() * 28
        g.fillStyle = `rgb(${l + 3},${l - 3},${l - 12})`
        g.fillRect(i * d + 1.5, j * d + 1.5, d - 3, d - 3)
      }
    }
  flackar(g, s, 26, ['rgba(40,38,34,.14)', 'rgba(230,226,215,.1)'], 40, 160, 14)
  brus(g, s, s, 20)
  return textur(c)
}

export function text(rad: string, bredd: number, farg: string, bak: string | null, typsnitt = '800 96px "Overpass Variable", sans-serif') {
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

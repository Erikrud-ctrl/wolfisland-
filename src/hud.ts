import { narmasteGata, punkter, type Karta, type Ringar, type Ruta } from './karta'
import type { Bilfysik } from './fysik'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export class Hud {
  private bilder = new Map<string, HTMLCanvasElement>()
  private rutt
  /** sträckan från Trollhättan till varje punkt på vägen */ private langs: number[] = [0]
  private ctx: CanvasRenderingContext2D
  private mat: CanvasRenderingContext2D
  private skala = 1.5
  private gatutid = 0
  private karta: Karta

  constructor(karta: Karta) {
    this.karta = karta
    this.rutt = punkter(karta.index.rutt)
    for (let i = 1; i < this.rutt.length; i++) this.langs.push(this.langs[i - 1] + Math.hypot(this.rutt[i].x - this.rutt[i - 1].x, this.rutt[i].z - this.rutt[i - 1].z))
    this.ctx = $<HTMLCanvasElement>('minikarta').getContext('2d')!
    this.mat = $<HTMLCanvasElement>('matare').getContext('2d')!
  }

  /** Minikartans bild av en ruta */
  private ritaRuta(k: Ruta) {
    const [x0, z0] = this.karta.lage(k.i, k.j)
    const L = this.karta.index.sida
    const c = document.createElement('canvas')
    c.width = c.height = L * this.skala
    const g = c.getContext('2d')!
    g.scale(this.skala, this.skala)
    g.translate(-x0, -z0)
    const fyll = (lista: Ringar[], farg: string) => {
      g.fillStyle = farg
      g.beginPath()
      for (const ringar of lista)
        for (const r of ringar) {
          for (let i = 0; i < r.length; i += 2) g[i ? 'lineTo' : 'moveTo'](r[i] / 100, -r[i + 1] / 100)
          g.closePath()
        }
      g.fill('evenodd')
    }
    g.fillStyle = '#101a24'
    g.fillRect(x0, z0, L, L)
    fyll(k.gras, '#14322a')
    fyll(k.planyta, '#1d4a36')
    fyll(k.aker, '#33311c')
    fyll(k.skogsmark, '#0e261f')
    fyll(k.torg, '#1f2c38')
    fyll(k.vatten.map((v) => v.p), '#0d3a5c')
    fyll(k.hus.map((h) => h.p), '#1d2935')
    g.lineCap = g.lineJoin = 'round'
    for (const [bredd, farg] of [[1.6, '#0a121a'], [-0.2, '#5f7485']] as const)
      for (const ga of k.gator) {
        g.strokeStyle = farg
        g.lineWidth = ga.b * (ga.k === 'service' ? 0.45 : 0.9) + bredd
        g.beginPath()
        for (let i = 0; i < ga.p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](ga.p[i] / 100, -ga.p[i + 1] / 100)
        g.stroke()
      }
    g.strokeStyle = '#3d4a54'
    g.lineWidth = 1.5
    for (const l of k.rals) {
      g.beginPath()
      for (let i = 0; i < l.length; i += 2) g[i ? 'lineTo' : 'moveTo'](l[i] / 100, -l[i + 1] / 100)
      g.stroke()
    }
    return c
  }

  uppdatera(b: Bilfysik, x: number, z: number, riktning: number, dt: number) {
    this.ritaMatare(b)

    // Minikartan: färdriktningen är alltid uppåt
    const g = this.ctx
    const B = g.canvas.width
    const zoom = 2.5 - Math.min(0.7, Math.abs(b.fart) * 0.019)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#101a24'
    g.fillRect(0, 0, B, B)
    g.translate(B / 2, B * 0.58)
    g.scale(zoom, zoom)
    g.rotate(riktning + Math.PI)
    g.translate(-x, -z)
    const L = this.karta.index.sida
    let ritad = false
    for (const n of this.bilder.keys()) if (!this.karta.rutor.has(n)) this.bilder.delete(n)
    for (const [n, r] of this.karta.rutor) {
      if (this.karta.till(r.i, r.j, x, z) > 130) continue
      let bild = this.bilder.get(n)
      if (!bild) {
        // En ny ruta per bild räcker
        if (ritad) continue
        ritad = true
        this.bilder.set(n, (bild = this.ritaRuta(r)))
      }
      const [x0, z0] = this.karta.lage(r.i, r.j)
      g.drawImage(bild, x0 - 0.3, z0 - 0.3, L + 0.6, L + 0.6)
    }
    // Vägen mellan Trollhättan och Vargön
    g.strokeStyle = '#ffbe1a'
    g.lineWidth = 3.2
    g.lineJoin = g.lineCap = 'round'
    g.beginPath()
    this.rutt.forEach((p, i) => {
      const q = this.rutt[i + 1]
      if (!q || Math.min(Math.hypot(p.x - x, p.z - z), Math.hypot(q.x - x, q.z - z), Math.hypot((p.x + q.x) / 2 - x, (p.z + q.z) / 2 - z)) > 260) return
      g.moveTo(p.x, p.z)
      g.lineTo(q.x, q.z)
    })
    g.stroke()
    // Norr visas på kartans kant
    const nv = riktning + Math.PI
    $('norr').style.transform = `translate(${(Math.sin(nv) * 7.5).toFixed(2)}rem, ${(-Math.cos(nv) * 7.5).toFixed(2)}rem)`
    g.setTransform(1, 0, 0, 1, B / 2, B * 0.58)
    g.fillStyle = '#ffffff'
    g.strokeStyle = 'rgba(6,11,17,.8)'
    g.lineWidth = 5
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(0, -23)
    g.lineTo(16, 17)
    g.lineTo(0, 8)
    g.lineTo(-16, 17)
    g.closePath()
    g.stroke()
    g.fill()

    this.gatutid -= dt
    if (this.gatutid <= 0) {
      this.gatutid = 0.25
      const t = narmasteGata(this.karta.gator, x, z, (g) => !!g.n)
      this.visaOmrade(x, z)
      const syns = !!t && t.avstand < t.gata.b / 2 + 5
      if (syns && $('gata').textContent !== t.gata.n) $('gata').textContent = t.gata.n!
      if (!$('gata').textContent && t) $('gata').textContent = t.gata.n!
    }
  }


  /** Ort, eller hur långt det är kvar till nästa när man är på väg */
  private visaOmrade(x: number, z: number) {
    let bast = { d: Infinity, s: 0 }
    for (let i = 0; i + 1 < this.rutt.length; i++) {
      const [a, b] = [this.rutt[i], this.rutt[i + 1]]
      const [dx, dz] = [b.x - a.x, b.z - a.z]
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z)
      if (d < bast.d) bast = { d, s: this.langs[i] + t * Math.hypot(dx, dz) }
    }
    const kvar = this.langs[this.langs.length - 1] - bast.s
    const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',')
    if (-z < 1500 && x < 1100) $('omrade').textContent = `Trollhättan · Vargön ${km(kvar)} km`
    else if (-z > 7300) $('omrade').textContent = `Vargön · Trollhättan ${km(bast.s)} km`
    else $('omrade').textContent = `Vargön ${km(kvar)} km · Trollhättan ${km(bast.s)} km`
  }

  /** Rund varvräknare med farten i mitten och nitro under. */
  private ritaMatare(b: Bilfysik) {
    const g = this.mat
    const S = g.canvas.width
    const m = S / 2
    const R = S * 0.415
    const [v0, v1] = [Math.PI * 0.845, Math.PI * 2.015]
    const topp = Math.ceil(b.modell.varvMax / 1000) + 1
    const v = (varv: number) => v0 + (v1 - v0) * Math.min(1, varv / (topp * 1000))
    g.clearRect(0, 0, S, S)
    const bak = g.createRadialGradient(m, m, 0, m, m, S * 0.5)
    bak.addColorStop(0, 'rgba(6,11,17,.74)')
    bak.addColorStop(0.8, 'rgba(6,11,17,.62)')
    bak.addColorStop(1, 'rgba(6,11,17,0)')
    g.fillStyle = bak
    g.fillRect(0, 0, S, S)
    const bage = (a: number, c: number, farg: string, bredd = S * 0.056) => {
      g.strokeStyle = farg
      g.lineWidth = bredd
      g.beginPath()
      g.arc(m, m, R, a, c)
      g.stroke()
    }
    const rod = b.modell.varvMax * 0.93
    bage(v0, v1, 'rgba(120,140,158,.42)')
    bage(v(rod), v1, 'rgba(255,68,54,.62)')
    const nu = v(b.varv)
    bage(v0, nu, b.varv > rod ? '#ff4436' : '#ffbe1a')
    bage(nu - 0.022, nu + 0.022, '#ffffff', S * 0.085)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `italic 750 ${S * 0.052}px "Sofia Sans Extra Condensed Variable", sans-serif`
    for (let i = 0; i <= topp; i++) {
      const a = v(i * 1000)
      g.strokeStyle = 'rgba(4,8,12,.9)'
      g.lineWidth = S * 0.007
      g.beginPath()
      g.moveTo(m + Math.cos(a) * R * 0.93, m + Math.sin(a) * R * 0.93)
      g.lineTo(m + Math.cos(a) * R * 1.09, m + Math.sin(a) * R * 1.09)
      g.stroke()
      g.fillStyle = i * 1000 >= rod ? '#ff5a4c' : '#cfdbe4'
      g.fillText(String(i), m + Math.cos(a) * R * 0.8, m + Math.sin(a) * R * 0.8)
    }
    g.fillStyle = '#fff'
    g.font = `italic 880 ${S * 0.3}px "Sofia Sans Extra Condensed Variable", sans-serif`
    g.fillText(String(Math.round(Math.abs(b.fart) * 3.6)), m, m + S * 0.035)
    g.fillStyle = '#ffbe1a'
    g.font = `italic 850 ${S * 0.115}px "Sofia Sans Extra Condensed Variable", sans-serif`
    g.fillText(b.kuggar, m - S * 0.1, m + S * 0.215)
    g.fillStyle = '#b9c8d3'
    g.font = `600 ${S * 0.05}px "Familjen Grotesk Variable", sans-serif`
    g.fillText('km/h', m + S * 0.045, m + S * 0.215)
    // Nitro i tio rutor
    const y = m + S * 0.31
    g.fillStyle = '#94c5ff'
    g.beginPath()
    for (const [i, [px, py]] of [[0.012, -0.03], [-0.02, 0.006], [-0.002, 0.006], [-0.012, 0.034], [0.022, -0.006], [0.004, -0.006]].entries()) g[i ? 'lineTo' : 'moveTo'](m - S * 0.235 + px * S, y + py * S)
    g.fill()
    for (let i = 0; i < 10; i++) {
      g.fillStyle = b.nitro * 10 > i + 0.05 ? '#3b8cff' : 'rgba(148,197,255,.18)'
      const x = m - S * 0.19 + i * S * 0.044
      g.beginPath()
      g.moveTo(x + S * 0.012, y - S * 0.022)
      g.lineTo(x + S * 0.046, y - S * 0.022)
      g.lineTo(x + S * 0.034, y + S * 0.022)
      g.lineTo(x, y + S * 0.022)
      g.fill()
    }
  }
}

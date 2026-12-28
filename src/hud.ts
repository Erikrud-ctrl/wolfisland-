import { iPolygon, narmasteGata, type Karta, type Ringar } from './karta'
import type { Bilfysik } from './fysik'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export class Hud {
  private bild: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private skala = 1.6
  private gatutid = 0
  private karta: Karta
  private namngivna

  constructor(karta: Karta) {
    this.karta = karta
    this.namngivna = karta.gator.filter((g) => g.n)
    this.ctx = $<HTMLCanvasElement>('minikarta').getContext('2d')!
    this.bild = this.ritaKarta()
  }

  private ritaKarta() {
    const k = this.karta
    const m = k.halv + 60
    const c = document.createElement('canvas')
    c.width = c.height = m * 2 * this.skala
    const g = c.getContext('2d')!
    g.scale(this.skala, this.skala)
    g.translate(m, m)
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
    g.fillStyle = '#2b3135'
    g.fillRect(-m, -m, m * 2, m * 2)
    fyll(k.gras, '#33422f')
    fyll(k.vatten, '#2f6f9f')
    fyll(k.hus.map((h) => h.p), '#59626a')
    g.lineCap = g.lineJoin = 'round'
    for (const [bredd, farg] of [[3.4, '#14181b'], [0.8, '#e4e6e3']] as const)
      for (const ga of k.gator) {
        g.strokeStyle = farg
        g.lineWidth = ga.b * (ga.k === 'service' ? 0.45 : 0.9) + bredd
        g.beginPath()
        for (let i = 0; i < ga.p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](ga.p[i] / 100, -ga.p[i + 1] / 100)
        g.stroke()
      }
    g.strokeStyle = '#ff5b3a'
    g.lineWidth = 3
    g.strokeRect(-k.halv, -k.halv, k.halv * 2, k.halv * 2)
    return c
  }

  uppdatera(b: Bilfysik, x: number, z: number, riktning: number, dt: number) {
    $('fart').textContent = String(Math.round(Math.abs(b.fart) * 3.6))
    $('vaxel').textContent = b.kuggar
    const varv = $('varv').firstElementChild as HTMLElement
    const andel = Math.min(1, b.varv / b.modell.varvMax)
    varv.style.transform = `scaleX(${andel.toFixed(3)})`
    varv.classList.toggle('rott', andel > 0.92)

    // Minikartan: färdriktningen är alltid uppåt
    const g = this.ctx
    const B = g.canvas.width
    const zoom = 1.25 - Math.min(0.45, Math.abs(b.fart) * 0.012)
    const m = this.karta.halv + 60
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#14181b'
    g.fillRect(0, 0, B, B)
    g.translate(B / 2, B * 0.58)
    g.scale(zoom, zoom)
    g.rotate(riktning + Math.PI)
    g.drawImage(this.bild, (-x - m) * this.skala, (-z - m) * this.skala)
    // Norrpil
    g.setTransform(1, 0, 0, 1, B / 2, B / 2)
    g.rotate(riktning + Math.PI)
    g.fillStyle = '#fff'
    g.font = '700 26px "Overpass Variable", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.strokeStyle = '#14181b'
    g.lineWidth = 6
    g.translate(0, -B / 2 + 24)
    g.rotate(-riktning - Math.PI)
    g.strokeText('N', 0, 0)
    g.fillText('N', 0, 0)
    g.setTransform(1, 0, 0, 1, B / 2, B * 0.58)
    g.fillStyle = '#f6c915'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(0, -17)
    g.lineTo(12, 14)
    g.lineTo(0, 7)
    g.lineTo(-12, 14)
    g.closePath()
    g.stroke()
    g.fill()

    this.gatutid -= dt
    if (this.gatutid <= 0) {
      this.gatutid = 0.25
      const t = narmasteGata(this.namngivna, x, z)
      const syns = !!t && t.avstand < t.gata.b / 2 + 5
      if (syns && $('gata').textContent !== t.gata.n) $('gata').textContent = t.gata.n!
      $('gata').classList.toggle('tom', !syns)
    }
  }

  iVatten(x: number, z: number) {
    return this.karta.vatten.some((v) => iPolygon(v, x, z))
  }
}

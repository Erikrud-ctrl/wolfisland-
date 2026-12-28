import type { Bilfysik } from './fysik'

/** Motor-, däck- och krockljud som räknas fram i webbläsaren. */
export class Ljud {
  pa = true
  private ctx?: AudioContext
  private huvud!: GainNode
  private toner: { o: OscillatorNode; k: number }[] = []
  private motor!: GainNode
  private filter!: BiquadFilterNode
  private dack!: GainNode
  private vind!: GainNode
  private fors!: GainNode
  private brus!: AudioBuffer
  private senasteKrock = 0

  /** Måste anropas från ett klick, annars blockerar webbläsaren ljudet. */
  starta() {
    if (this.ctx) return void this.ctx.resume()
    const c = (this.ctx = new AudioContext())
    this.huvud = c.createGain()
    this.huvud.gain.value = this.pa ? 0.55 : 0
    this.huvud.connect(c.createDynamicsCompressor()).connect(c.destination)
    this.brus = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.brus.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1

    this.filter = c.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.Q.value = 1.2
    this.motor = c.createGain()
    this.motor.gain.value = 0
    this.filter.connect(this.motor).connect(this.huvud)
    for (const [k, typ, niva] of [[0.5, 'sawtooth', 0.34], [1, 'sawtooth', 0.4], [1.006, 'square', 0.14], [2, 'triangle', 0.22]] as const) {
      const o = c.createOscillator()
      o.type = typ
      const g = c.createGain()
      g.gain.value = niva
      o.connect(g).connect(this.filter)
      o.start()
      this.toner.push({ o, k })
    }
    const brusljud = (typ: BiquadFilterType, f: number, q: number) => {
      const s = c.createBufferSource()
      s.buffer = this.brus
      s.loop = true
      const fi = c.createBiquadFilter()
      fi.type = typ
      fi.frequency.value = f
      fi.Q.value = q
      const g = c.createGain()
      g.gain.value = 0
      s.connect(fi).connect(g).connect(this.huvud)
      s.start()
      return g
    }
    this.dack = brusljud('bandpass', 950, 5)
    this.vind = brusljud('lowpass', 420, 0.5)
    this.fors = brusljud('lowpass', 900, 0.4)
  }

  vaxla() {
    this.pa = !this.pa
    if (this.ctx) this.huvud.gain.setTargetAtTime(this.pa ? 0.55 : 0, this.ctx.currentTime, 0.05)
    return this.pa
  }

  uppdatera(b: Bilfysik, aktiv: boolean, fall = 0) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    // Fyrcylindrig fyrtaktare tänder två gånger per varv
    const f = Math.max(12, (b.varv / 60) * 2)
    for (const { o, k } of this.toner) o.frequency.setTargetAtTime(f * k, t, 0.02)
    this.filter.frequency.setTargetAtTime(260 + b.gasUt * 1500 + b.varv * 0.16, t, 0.05)
    this.motor.gain.setTargetAtTime(aktiv && b.varv > 300 ? 0.1 + b.gasUt * 0.17 : 0, t, 0.06)
    const slir = Math.max(...b.hjul.map((h) => (h.underlag === 'gras' ? h.slir * 0.15 : h.slir)))
    this.dack.gain.setTargetAtTime(aktiv ? Math.min(0.6, Math.max(0, slir - 0.15) * 0.7) : 0, t, 0.05)
    this.fors.gain.setTargetAtTime(aktiv ? fall * fall * 0.5 : 0, t, 0.3)
    this.vind.gain.setTargetAtTime(aktiv ? Math.min(0.35, Math.abs(b.fart) * 0.0075) : 0, t, 0.1)
  }

  tysta() {
    if (!this.ctx) return
    for (const g of [this.motor, this.dack, this.vind, this.fors]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05)
  }

  private small(niva: number, frekvens: number, langd: number) {
    const c = this.ctx!
    const s = c.createBufferSource()
    s.buffer = this.brus
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(frekvens, c.currentTime)
    f.frequency.exponentialRampToValueAtTime(90, c.currentTime + langd)
    const g = c.createGain()
    g.gain.setValueAtTime(niva, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + langd)
    s.connect(f).connect(g).connect(this.huvud)
    s.start(c.currentTime, Math.random())
    s.stop(c.currentTime + langd)
  }

  /** kraft 0–1 */
  krock(kraft: number) {
    if (!this.ctx || this.ctx.currentTime - this.senasteKrock < 0.14) return
    this.senasteKrock = this.ctx.currentTime
    this.small(0.25 + kraft * 1.1, 900 + kraft * 2600, 0.16 + kraft * 0.45)
  }

  plask() {
    if (this.ctx) this.small(1.1, 2400, 1.3)
  }
}

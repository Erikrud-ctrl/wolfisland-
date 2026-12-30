import type { Reglage } from './fysik'

export type Handling = 'aterstall' | 'kamera' | 'ljud' | 'meny'

const HALL: Record<string, string> = {
  KeyW: 'gas', ArrowUp: 'gas', KeyS: 'broms', ArrowDown: 'broms',
  KeyA: 'vanster', ArrowLeft: 'vanster', KeyD: 'hoger', ArrowRight: 'hoger', Space: 'handbroms',
  ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro',
}
const TRYCK: Record<string, Handling> = { KeyR: 'aterstall', KeyC: 'kamera', KeyM: 'ljud', Escape: 'meny' }

/** Samlar tangentbord och pekskärm till ett gemensamt reglage. */
export class Styrning {
  private tangenter = new Set<string>()
  private pekare = new Map<number, string>()
  private ut: Reglage = { gas: 0, broms: 0, ratt: 0, handbroms: false }
  /** Fingret på styrningen: var det sattes ned och var det är nu */
  private ratt: { id: number; x: number; mitt: number } | null = null
  private vidHandling: (h: Handling) => void

  constructor(touch: HTMLElement, vidHandling: (h: Handling) => void, vidPekskarm: () => void) {
    this.vidHandling = vidHandling
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (HALL[e.code]) {
        // Mellanslag ska fortfarande kunna trycka på en markerad knapp i menyn
        if (!(e.target instanceof HTMLButtonElement && e.code === 'Space')) e.preventDefault()
        this.tangenter.add(HALL[e.code] + e.code)
      } else if (TRYCK[e.code] && !e.repeat) this.vidHandling(TRYCK[e.code])
    })
    addEventListener('keyup', (e) => this.tangenter.delete(HALL[e.code] + e.code))
    addEventListener('blur', () => this.slapp())
    addEventListener('pointerdown', (e) => e.pointerType === 'touch' && vidPekskarm())

    const knappar = [...touch.querySelectorAll<HTMLElement>('[data-r]')]
    const uppdatera = () => {
      const nere = new Set(this.pekare.values())
      for (const k of knappar) k.classList.toggle('ner', nere.has(k.dataset.r!))
    }
    const under = (e: PointerEvent) =>
      (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-r]') as HTMLElement | null)?.dataset.r
    touch.addEventListener('pointerdown', (e) => {
      const r = under(e)
      if (!r) return
      e.preventDefault()
      ;(e.target as HTMLElement).releasePointerCapture?.(e.pointerId)
      if (r === 'vanster' || r === 'hoger') {
        const [a, b] = ['vanster', 'hoger'].map((n) => touch.querySelector(`[data-r="${n}"]`)!.getBoundingClientRect())
        this.ratt = { id: e.pointerId, x: e.clientX, mitt: (a.right + b.left) / 2 }
      }
      this.pekare.set(e.pointerId, r)
      uppdatera()
    })
    // Fingret får glida mellan knapparna utan att lyftas
    addEventListener('pointermove', (e) => {
      if (!this.pekare.has(e.pointerId)) return
      if (this.ratt?.id === e.pointerId) {
        // Tummen styr steglöst och får glida utanför knapparna
        this.ratt.x = e.clientX
        this.pekare.set(e.pointerId, e.clientX < this.ratt.mitt ? 'vanster' : 'hoger')
        uppdatera()
        return
      }
      this.pekare.set(e.pointerId, under(e) ?? '')
      uppdatera()
    })
    for (const typ of ['pointerup', 'pointercancel'] as const)
      addEventListener(typ, (e) => {
        if (this.ratt?.id === e.pointerId) this.ratt = null
        if (this.pekare.delete(e.pointerId)) uppdatera()
      })
    touch.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  slapp() {
    this.tangenter.clear()
    this.pekare.clear()
    this.ratt = null
  }

  private nere(r: string) {
    for (const t of this.tangenter) if (t.startsWith(r)) return true
    for (const p of this.pekare.values()) if (p === r) return true
    return false
  }

  /** Knappar är av eller på, så pedalerna trycks ned mjukt i stället för direkt. */
  las(dt: number): Reglage {
    const mot = (nu: number, mal: number, upp: number, ner: number) =>
      nu < mal ? Math.min(mal, nu + upp * dt) : Math.max(mal, nu - ner * dt)
    const u = this.ut
    u.gas = mot(u.gas, this.nere('gas') ? 1 : 0, 6, 9)
    u.broms = mot(u.broms, this.nere('broms') ? 1 : 0, 6, 10)
    if (this.ratt) {
      // Knapparnas mitt ger drygt halvt utslag, ytterkanten fullt
      const d = (this.ratt.mitt - this.ratt.x) / 78
      u.ratt = Math.sign(d) * Math.min(1, Math.max(0, Math.abs(d) - 0.06) ** 0.85)
    } else u.ratt = (this.nere('vanster') ? 1 : 0) - (this.nere('hoger') ? 1 : 0)
    u.handbroms = this.nere('handbroms')
    u.nitro = this.nere('nitro')
    return u
  }
}

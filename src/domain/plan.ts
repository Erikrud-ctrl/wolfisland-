// Planering i förväg: ett pass läggs på ett datum med förväntat antal spelare.

export type PlanSource = { kind: 'own'; ownId: string } | { kind: 'block'; blockId: string; index: number }

export interface PlannedBase {
  id: string
  /** Datum som ÅÅÅÅ-MM-DD i tränarens lokala tid. */
  date: string
  /** Klockslag som TT:MM, eller tom sträng om ingen tid är satt. */
  time: string
  source: PlanSource
}

/** Dagens datum som ÅÅÅÅ-MM-DD i lokal tid. */
export function isoDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function isDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T12:00:00`)
  return !Number.isNaN(d.getTime()) && isoDate(d) === v
}

/** Antal dagar från i dag till datumet (negativt om datumet har passerat). */
export function daysUntil(date: string, today: string = isoDate()): number {
  const a = new Date(`${today}T12:00:00`).getTime()
  const b = new Date(`${date}T12:00:00`).getTime()
  return Math.round((b - a) / 86_400_000)
}

/** Datum i klartext: "I dag", "I morgon" eller "tis 2 dec". */
export function dayLabel(date: string, today: string = isoDate()): string {
  const n = daysUntil(date, today)
  if (n === 0) return 'I dag'
  if (n === 1) return 'I morgon'
  if (n === -1) return 'I går'
  const d = new Date(`${date}T12:00:00`)
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  const text = d.toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
  return text.replace(/\./g, '')
}

export function whenLabel(p: Pick<PlannedBase, 'date' | 'time'>, today: string = isoDate()): string {
  const day = dayLabel(p.date, today)
  return p.time ? `${day} kl. ${p.time}` : day
}

/** Sortera planerade pass i tidsordning. Pass utan klockslag hamnar först på sin dag. */
export function byWhen(a: Pick<PlannedBase, 'date' | 'time'>, b: Pick<PlannedBase, 'date' | 'time'>): number {
  return a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
}

export function sameSource(a: PlanSource, b: PlanSource): boolean {
  if (a.kind === 'own' && b.kind === 'own') return a.ownId === b.ownId
  if (a.kind === 'block' && b.kind === 'block') return a.blockId === b.blockId && a.index === b.index
  return false
}

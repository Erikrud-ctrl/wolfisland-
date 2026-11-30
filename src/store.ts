// Appens data sparas lokalt i webbläsaren på enheten.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { setBank } from './domain/bank'
import { FORMATS } from './domain/formats'
import type { OwnPass } from './domain/own'
import { sameSource, type PlannedBase, type PlanSource } from './domain/plan'
import { planBlock, type Session, type SessionOptions, type SessionPlan } from './domain/planner'
import { toDrillDef, type CustomDrill } from './domain/templates'
import type { Format, SpaceId, ThemeId } from './domain/types'

export interface TeamCfg {
  name: string
  age: number
  format: Format
}

export interface Review {
  at: string
  rating: number
  note: string
}

export interface StoredSession {
  plan: SessionPlan
  session?: Session
  done?: Review
}

export interface Block {
  id: string
  theme: ThemeId
  createdAt: string
  /** Ålder och spelform när blocket skapades. */
  age: number
  format: Format
  sessions: StoredSession[]
}

/** Ett genomfört eget pass. */
export interface OwnRun extends Review {
  players: number
}

/** Ett eget pass så som det sparas: mallen, dagens uppställning om passet är förberett, och historiken. */
export interface StoredOwn extends OwnPass {
  session?: Session
  runs: OwnRun[]
}

/** Ett pass som är planerat på ett datum, med det antal spelare som förväntas. */
export interface Planned extends PlannedBase {
  input: LastInput
  /** Kort anteckning till passet, t.ex. vad som ska tas med. Saknas i äldre sparad data. */
  note?: string
}

export interface LastInput {
  players: number
  goalkeepers: number
  coaches: number
  space: SpaceId
  minutes: number
  options: SessionOptions
}

export interface AppState {
  v: 1
  team: TeamCfg | null
  blocks: Block[]
  last: LastInput | null
  /** Tränarens egna övningar. */
  custom: CustomDrill[]
  /** Id på favoritmarkerade övningar. */
  favorites: string[]
  /** Id på övningar som aldrig ska väljas. */
  hidden: string[]
  /** Tränarens egna pass. */
  own: StoredOwn[]
  /** Pass som är planerade på ett datum. */
  planned: Planned[]
}

const KEY = 'wik-traning-v1'

const EMPTY: AppState = { v: 1, team: null, blocks: [], last: null, custom: [], favorites: [], hidden: [], own: [], planned: [] }

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as AppState
    // Fält som har tillkommit i senare versioner fylls i med tomma värden.
    if (parsed && parsed.v === 1 && Array.isArray(parsed.blocks)) {
      return {
        ...EMPTY,
        ...parsed,
        custom: Array.isArray(parsed.custom) ? parsed.custom : [],
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [],
        own: Array.isArray(parsed.own) ? parsed.own : [],
        planned: Array.isArray(parsed.planned) ? parsed.planned : [],
      }
    }
  } catch {
    // Trasig eller otillgänglig lagring: börja om från tomt läge.
  }
  return EMPTY
}

function save(state: AppState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

export function defaultInput(team: TeamCfg): LastInput {
  const f = FORMATS[team.format]
  return {
    players: f.size * 2,
    goalkeepers: 1,
    coaches: 2,
    space: team.format === '5v5' ? 'plan5' : team.format === '7v7' ? 'kvart11' : 'halv11',
    minutes: f.defaultMinutes,
    options: { prehab: team.age >= 10, gkMoment: true, fys: team.age >= 15 },
  }
}

export function blockProgress(b: Block): { done: number; total: number; next: number } {
  const done = b.sessions.filter((s) => s.done).length
  const next = b.sessions.findIndex((s) => !s.done)
  return { done, total: b.sessions.length, next }
}

export function isFinished(b: Block): boolean {
  return b.sessions.every((s) => s.done)
}

export interface Store {
  state: AppState
  saveFailed: boolean
  setTeam: (team: TeamCfg) => void
  createBlock: (theme: ThemeId, sessions: number) => Block | null
  deleteBlock: (id: string) => void
  setSession: (blockId: string, index: number, session: Session, input: LastInput) => void
  updateSession: (blockId: string, index: number, session: Session) => void
  clearSession: (blockId: string, index: number) => void
  finishSession: (blockId: string, index: number, review: Review) => void
  toggleFavorite: (id: string) => void
  toggleHidden: (id: string) => void
  saveCustom: (drill: CustomDrill) => void
  deleteCustom: (id: string) => void
  saveOwn: (pass: OwnPass) => void
  deleteOwn: (id: string) => void
  setOwnSession: (id: string, session: Session, input: LastInput) => void
  finishOwn: (id: string, review: Review) => void
  addPlanned: (plan: Planned) => void
  updatePlanned: (id: string, patch: Partial<Pick<Planned, 'date' | 'time' | 'input' | 'note'>>) => void
  deletePlanned: (id: string) => void
  /** Avsluta ett planerat eget pass: genomförandet sparas på passet och planeringen tas bort. */
  finishPlanned: (id: string, review: Review) => void
  reset: () => void
}

export function useStore(): Store {
  const [state, setState] = useState<AppState>(load)
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    setSaveFailed(!save(state))
  }, [state])

  // Banken måste vara uppdaterad innan skärmarna ritas, därför här och inte i en effekt.
  useMemo(() => setBank(state.custom.map(toDrillDef), state.favorites, state.hidden), [state.custom, state.favorites, state.hidden])

  const mapSession = useCallback((blockId: string, index: number, fn: (s: StoredSession) => StoredSession, extra?: (s: AppState) => Partial<AppState>) => {
    setState((prev) => ({
      ...prev,
      ...(extra ? extra(prev) : {}),
      blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, sessions: b.sessions.map((s, i) => (i === index ? fn(s) : s)) } : b)),
    }))
  }, [])

  return {
    state,
    saveFailed,
    setTeam: (team) => setState((p) => ({ ...p, team, last: p.last && p.team?.format === team.format ? p.last : null })),
    createBlock: (theme, sessions) => {
      const team = state.team
      if (!team) return null
      const id = newId()
      const block: Block = {
        id,
        theme,
        createdAt: new Date().toISOString(),
        age: team.age,
        format: team.format,
        sessions: planBlock(theme, team.age, sessions, id).map((plan) => ({ plan })),
      }
      setState((p) => ({ ...p, blocks: [block, ...p.blocks] }))
      return block
    },
    deleteBlock: (id) => setState((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== id), planned: p.planned.filter((x) => !(x.source.kind === 'block' && x.source.blockId === id)) })),
    setSession: (blockId, index, session, input) => mapSession(blockId, index, (s) => ({ ...s, session }), () => ({ last: input })),
    updateSession: (blockId, index, session) => mapSession(blockId, index, (s) => ({ ...s, session })),
    clearSession: (blockId, index) => mapSession(blockId, index, (s) => ({ plan: s.plan })),
    finishSession: (blockId, index, review) => {
      const src: PlanSource = { kind: 'block', blockId, index }
      // Ett genomfört pass försvinner från planeringen.
      mapSession(blockId, index, (s) => ({ ...s, done: review }), (p) => ({ planned: p.planned.filter((x) => !sameSource(x.source, src)) }))
    },
    toggleFavorite: (id) =>
      setState((p) => ({
        ...p,
        favorites: p.favorites.includes(id) ? p.favorites.filter((x) => x !== id) : [...p.favorites, id],
        // En favorit kan inte samtidigt vara dold.
        hidden: p.hidden.filter((x) => x !== id),
      })),
    toggleHidden: (id) =>
      setState((p) => ({
        ...p,
        hidden: p.hidden.includes(id) ? p.hidden.filter((x) => x !== id) : [...p.hidden, id],
        favorites: p.favorites.filter((x) => x !== id),
      })),
    saveCustom: (drill) =>
      setState((p) => {
        const exists = p.custom.some((c) => c.id === drill.id)
        return {
          ...p,
          custom: exists ? p.custom.map((c) => (c.id === drill.id ? drill : c)) : [drill, ...p.custom],
          // Nya egna övningar blir favoriter så att de väljs i första hand.
          favorites: exists || p.favorites.includes(drill.id) ? p.favorites : [...p.favorites, drill.id],
        }
      }),
    deleteCustom: (id) =>
      setState((p) => ({
        ...p,
        custom: p.custom.filter((c) => c.id !== id),
        favorites: p.favorites.filter((x) => x !== id),
        hidden: p.hidden.filter((x) => x !== id),
        // Pass som inte är genomförda och använder övningen byggs om nästa gång de öppnas.
        blocks: p.blocks.map((b) => ({
          ...b,
          sessions: b.sessions.map((s) => (!s.done && s.session?.slots.some((x) => x.drillId === id) ? { plan: s.plan } : s)),
        })),
        // Egna pass tappar momentet med den borttagna övningen.
        own: p.own.map((o) => (o.moments.some((m) => m.drillId === id) ? { ...o, moments: o.moments.filter((m) => m.drillId !== id), session: undefined } : o)),
      })),
    saveOwn: (pass) =>
      setState((p) => {
        const prev = p.own.find((o) => o.id === pass.id)
        // En ändrad mall gör en redan förberedd uppställning inaktuell.
        const next: StoredOwn = { ...pass, runs: prev?.runs ?? [] }
        return { ...p, own: prev ? p.own.map((o) => (o.id === pass.id ? next : o)) : [next, ...p.own] }
      }),
    deleteOwn: (id) => setState((p) => ({ ...p, own: p.own.filter((o) => o.id !== id), planned: p.planned.filter((x) => !(x.source.kind === 'own' && x.source.ownId === id)) })),
    setOwnSession: (id, session, input) => setState((p) => ({ ...p, last: input, own: p.own.map((o) => (o.id === id ? { ...o, session } : o)) })),
    finishOwn: (id, review) =>
      setState((p) => ({
        ...p,
        own: p.own.map((o) => (o.id === id ? { ...o, session: undefined, runs: [{ ...review, players: o.session?.ctx.players ?? 0 }, ...o.runs] } : o)),
      })),
    addPlanned: (plan) => setState((p) => ({ ...p, planned: [...p.planned, plan], last: plan.input })),
    updatePlanned: (id, patch) => setState((p) => ({ ...p, planned: p.planned.map((x) => (x.id === id ? { ...x, ...patch } : x)), ...(patch.input ? { last: patch.input } : {}) })),
    deletePlanned: (id) => setState((p) => ({ ...p, planned: p.planned.filter((x) => x.id !== id) })),
    finishPlanned: (id, review) =>
      setState((p) => {
        const plan = p.planned.find((x) => x.id === id)
        if (!plan || plan.source.kind !== 'own') return p
        const ownId = plan.source.ownId
        return {
          ...p,
          planned: p.planned.filter((x) => x.id !== id),
          own: p.own.map((o) => (o.id === ownId ? { ...o, runs: [{ ...review, players: plan.input.players }, ...o.runs] } : o)),
        }
      }),
    reset: () => setState(EMPTY),
  }
}

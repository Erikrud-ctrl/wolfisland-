// Egna pass: tränaren väljer själv moment, övningar och tid. Sparas som mall och körs med dagens förutsättningar.

import { findDrill } from './bank'
import { feasible, type Session, type SessionPlan, type Slot, type SlotId } from './planner'
import type { DrillDef, Phase, SessionCtx } from './types'

export interface OwnMoment {
  /** Unikt inom passet, så att samma övning kan förekomma flera gånger. */
  id: string
  drillId: string
  minutes: number
}

export interface OwnPass {
  id: string
  name: string
  createdAt: string
  /** Passets tänkta längd i minuter. */
  minutes: number
  moments: OwnMoment[]
}

/** Förslag på tid när ett moment läggs till. */
export const DEFAULT_MINUTES: Record<Phase, number> = {
  prehab: 10,
  warmup: 10,
  skill: 15,
  game: 15,
  match: 20,
  gk: 15,
  fys: 10,
}

const PHASE_SLOT: Record<Phase, SlotId> = {
  prehab: 'prehab',
  warmup: 'warmup',
  skill: 'skill',
  game: 'game',
  match: 'match',
  gk: 'gk',
  fys: 'fys',
}

export function slotFor(def: DrillDef): SlotId {
  return PHASE_SLOT[def.phase]
}

/** Summan av momentens tid. */
export function ownTotal(pass: Pick<OwnPass, 'moments'>): number {
  return pass.moments.reduce((sum, m) => sum + m.minutes, 0)
}

export type MomentIssue = 'saknas' | 'for-fa'

/** Varför ett moment inte kan köras med dagens förutsättningar, eller null om det går bra. */
export function momentIssue(m: OwnMoment, ctx: SessionCtx): MomentIssue | null {
  const def = findDrill(m.drillId)
  if (!def) return 'saknas'
  return feasible(def, ctx) ? null : 'for-fa'
}

export interface OwnBuild {
  session: Session
  /** Moment som hoppas över eftersom övningen saknas eller inte går med så här många spelare. */
  skipped: { moment: OwnMoment; issue: MomentIssue; name: string }[]
}

/** Sätt ihop dagens pass från en mall. Moment som inte går att genomföra hoppas över. */
export function buildOwnSession(pass: OwnPass, ctx: SessionCtx): OwnBuild {
  const slots: Slot[] = []
  const skipped: OwnBuild['skipped'] = []
  for (const m of pass.moments) {
    const def = findDrill(m.drillId)
    const issue = momentIssue(m, ctx)
    if (!def || issue) {
      skipped.push({ moment: m, issue: issue ?? 'saknas', name: def?.name ?? 'Borttagen övning' })
      continue
    }
    slots.push({ slot: slotFor(def), drillId: def.id, minutes: m.minutes })
  }
  const used = slots.reduce((sum, s) => sum + s.minutes, 0)
  // Passets längd är minst summan av momenten; det som blir över är tid för samlingar och vätska.
  const minutes = Math.max(pass.minutes, used)
  return {
    session: { ctx: { ...ctx, minutes }, options: { prehab: false, gkMoment: false, fys: false }, slots, pauses: minutes - used },
    skipped,
  }
}

/** Utkast till ett eget pass, innan det har sparats. */
export type OwnDraft = Pick<OwnPass, 'name' | 'minutes' | 'moments'>

/**
 * Gör ett utkast till eget pass av ett pass i ett block.
 * Är passet redan förberett används dess moment och tider (även tränarens byten),
 * annars blockets planerade övningar med standardtider.
 */
export function ownFromBlock(name: string, plan: SessionPlan, session: Session | undefined, minutes: number): OwnDraft {
  const moments: OwnMoment[] = []
  const add = (drillId: string, mins?: number) => {
    const def = findDrill(drillId)
    if (!def) return
    moments.push({ id: `m${moments.length + 1}-${drillId}`, drillId, minutes: mins ?? DEFAULT_MINUTES[def.phase] })
  }
  if (session?.slots.length) {
    for (const s of session.slots) add(s.drillId, s.minutes)
    return { name, minutes: session.ctx.minutes, moments }
  }
  for (const key of ['warmup', 'skill', 'game', 'match'] as const) add(plan.drills[key])
  return { name, minutes: Math.max(minutes, ownTotal({ moments })), moments }
}

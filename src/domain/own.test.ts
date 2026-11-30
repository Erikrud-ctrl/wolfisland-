import { afterEach, describe, expect, it } from 'vitest'
import { setBank } from './bank'
import { DRILLS } from './drills'
import { buildOwnSession, momentIssue, ownFromBlock, ownTotal, slotFor, type OwnPass } from './own'
import { buildSession, builtSlots, equipmentList, planBlock, swapSlot } from './planner'
import type { SessionCtx } from './types'

afterEach(() => setBank([], [], []))

const CTX: SessionCtx = { age: 11, format: '7v7', players: 14, goalkeepers: 1, coaches: 2, space: 'kvart11', minutes: 75 }

function pass(moments: [string, number][], minutes = 75): OwnPass {
  return { id: 'pass-test', name: 'Test', createdAt: '2026-01-01T00:00:00.000Z', minutes, moments: moments.map(([drillId, m], i) => ({ id: `m${i}`, drillId, minutes: m })) }
}

describe('egna pass', () => {
  it('bygger passet i tränarens ordning med tränarens tider', () => {
    const p = pass([
      ['uv-pass-par', 10],
      ['pass-kvadrat', 15],
      ['pass-innehav-jokrar', 18],
      ['match-fri', 20],
    ])
    const { session, skipped } = buildOwnSession(p, CTX)
    expect(skipped).toEqual([])
    expect(session.slots.map((s) => [s.slot, s.drillId, s.minutes])).toEqual([
      ['warmup', 'uv-pass-par', 10],
      ['skill', 'pass-kvadrat', 15],
      ['game', 'pass-innehav-jokrar', 18],
      ['match', 'match-fri', 20],
    ])
    expect(ownTotal(p)).toBe(63)
    expect(session.pauses).toBe(12)
    expect(session.ctx.minutes).toBe(75)
    expect(builtSlots(session)).toHaveLength(4)
    expect(equipmentList(session).length).toBeGreaterThan(0)
  })

  it('tillåter samma övning och samma typ av moment flera gånger', () => {
    const { session } = buildOwnSession(
      pass([
        ['pass-kvadrat', 10],
        ['pass-rondo', 10],
        ['pass-kvadrat', 10],
      ]),
      CTX,
    )
    expect(session.slots.map((s) => s.slot)).toEqual(['skill', 'skill', 'skill'])
    expect(builtSlots(session)).toHaveLength(3)
  })

  it('förlänger passet när momenten tar längre tid än tänkt', () => {
    const { session } = buildOwnSession(
      pass(
        [
          ['uv-pass-par', 30],
          ['match-fri', 40],
        ],
        60,
      ),
      CTX,
    )
    expect(session.ctx.minutes).toBe(70)
    expect(session.pauses).toBe(0)
  })

  it('hoppar över moment som inte går att genomföra och säger varför', () => {
    const p = pass([
      ['uv-pass-par', 10],
      ['mv-grepp', 15],
      ['finns-inte', 10],
      ['match-fri', 20],
    ])
    const few: SessionCtx = { ...CTX, players: 6, goalkeepers: 0 }
    const { session, skipped } = buildOwnSession(p, few)
    expect(session.slots.map((s) => s.drillId)).toEqual(['uv-pass-par', 'match-fri'])
    expect(skipped.map((s) => [s.moment.drillId, s.issue])).toEqual([
      ['mv-grepp', 'for-fa'],
      ['finns-inte', 'saknas'],
    ])
    expect(momentIssue(p.moments[0], few)).toBeNull()
    // Med målvakt på plats går målvaktsmomentet att köra.
    expect(buildOwnSession(p, CTX).session.slots.map((s) => s.slot)).toEqual(['warmup', 'gk', 'match'])
  })

  it('har en momenttyp för varje typ av övning i banken', () => {
    for (const d of DRILLS) expect(slotFor(d), d.id).toBeTruthy()
  })
})

describe('kopiera ett blockpass till eget pass', () => {
  it('tar med momenten, tiderna och tränarens byten från ett förberett pass', () => {
    const plan = planBlock('passning', 11, 4, 'copy')[0]
    let s = buildSession(plan, 'passning', CTX, { prehab: true, gkMoment: false, fys: false }, 'copy')
    const skill = s.slots.findIndex((x) => x.slot === 'skill')
    s = swapSlot(s, skill, 'passning', plan.level, 'copy')
    const draft = ownFromBlock('Passa och ta emot – pass 1', plan, s, 75)
    expect(draft.name).toBe('Passa och ta emot – pass 1')
    expect(draft.minutes).toBe(75)
    expect(draft.moments.map((m) => [m.drillId, m.minutes])).toEqual(s.slots.map((x) => [x.drillId, x.minutes]))
    expect(new Set(draft.moments.map((m) => m.id)).size).toBe(draft.moments.length)
    // Kopian går att köra som eget pass och ger samma moment.
    const own: OwnPass = { id: 'pass-kopia', createdAt: '2026-01-01T00:00:00.000Z', ...draft }
    const built = buildOwnSession(own, CTX)
    expect(built.skipped).toEqual([])
    expect(built.session.slots.map((x) => x.drillId)).toEqual(s.slots.map((x) => x.drillId))
  })

  it('använder blockets planerade övningar när passet inte är förberett', () => {
    const plan = planBlock('passning', 11, 4, 'copy2')[2]
    const draft = ownFromBlock('Kopia', plan, undefined, 75)
    expect(draft.moments.map((m) => m.drillId)).toEqual([plan.drills.warmup, plan.drills.skill, plan.drills.game, plan.drills.match])
    expect(draft.moments.every((m) => m.minutes >= 5)).toBe(true)
    expect(draft.minutes).toBeGreaterThanOrEqual(ownTotal(draft))
    expect(buildOwnSession({ id: 'p', createdAt: '', ...draft }, CTX).session.slots).toHaveLength(4)
  })
})

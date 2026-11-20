import { afterEach, describe, expect, it } from 'vitest'
import { setBank } from './bank'
import { DRILLS } from './drills'
import { buildOwnSession, momentIssue, ownTotal, slotFor, type OwnPass } from './own'
import { builtSlots, equipmentList } from './planner'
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

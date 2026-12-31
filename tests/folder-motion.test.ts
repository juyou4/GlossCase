import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atRest, sample, transition, type Pose } from '../src/motion/folderMotion.ts'

test('folder hinge uses three poses and the sheets lift in sequence', () => {
  const closed = atRest('closed')
  assert.deepEqual([closed.p[0], atRest('peek').p[0], atRest('open').p[0]], [15, 45, 55])
  for (const pose of ['peek', 'open'] as const) {
    const lift = transition(closed, pose, 0)
    const gap = pose === 'open' ? 46 : 55
    assert.deepEqual(
      lift.axes.map((axis) => axis.delay),
      [0, 0, 0, 0, gap, gap, gap, 2 * gap, 2 * gap, 2 * gap],
    )
    const early = sample(lift, 24)
    assert.ok(early.p[2] < closed.p[2])
    assert.equal(early.p[5], closed.p[5])
    assert.equal(early.p[8], closed.p[8])
  }
})

test('scrubbing across adjacent folders preserves position and velocity and stops at rest', () => {
  let motion = transition(atRest('closed'), 'peek', 0)
  for (const [to, when] of [
    ['closed', 75],
    ['open', 121],
    ['peek', 230],
    ['open', 284],
    ['closed', 488],
  ] as [Pose, number][]) {
    const before = sample(motion, when)
    motion = transition(before, to, when)
    const after = sample(motion, when)
    for (let i = 0; i < 10; i++) {
      assert.ok(Math.abs(after.p[i] - before.p[i]) < 1e-7)
      assert.ok(Math.abs(after.v[i] - before.v[i]) < 1e-7)
    }
  }
  const end = sample(motion, 2000)
  assert.equal(end.moving, false)
  assert.deepEqual(end.p, atRest('closed').p)
  assert.ok(end.v.every((speed) => speed === 0))
})

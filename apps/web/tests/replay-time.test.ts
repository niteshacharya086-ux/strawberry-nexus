import { describe, expect, it } from 'vitest'
import { clampTime, formatTime, parseTime } from '../src/lib/replay-time'

describe('replay timestamps', () => {
  it('round trips milliseconds, minutes and hours', () => {
    for (const time of [0, .125, 59.999, 60, 3723.456]) expect(parseTime(formatTime(time))).toBeCloseTo(time)
    expect(parseTime(' 12.5 ')).toBe(12.5)
    expect(parseTime('02:03.250')).toBe(123.25)
  })
  it('rejects invalid and out-of-range values', () => {
    for (const value of ['-1', 'NaN', '1:60', '1:99:00', '1:2:3:4', '', '1.1234', '31536001']) expect(parseTime(value)).toBeNull()
    expect(clampTime(100, 20)).toBe(20)
    expect(clampTime(-1, 20)).toBe(0)
    expect(clampTime(Infinity, 20)).toBe(0)
    expect(clampTime(1, NaN)).toBe(0)
  })
})

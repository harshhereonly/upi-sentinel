import { describe, expect, it } from 'vitest'
import { formatDate, formatINR, maskVpa } from '../utils/format'

describe('maskVpa (no full identifiers in the UI)', () => {
  it('hides the middle of long handles and keeps the bank', () => {
    const m = maskVpa('ravikumar99@simbank')
    expect(m.endsWith('@simbank')).toBe(true)
    expect(m).not.toContain('kumar')
    expect(m.startsWith('ra')).toBe(true)
  })
  it('reveals at most one character of short handles', () => {
    expect(maskVpa('abcd@demopay')).toBe('a***@demopay')
  })
  it('handles missing values', () => expect(maskVpa(null)).toBe('—'))
})

describe('formatting', () => {
  it('formats rupees in Indian grouping', () => expect(formatINR(1234567)).toMatch(/12,34,567/))
  it('shows dates in IST regardless of the browser zone', () => {
    // 21:00 UTC = 02:30 IST next day
    expect(formatDate('2026-01-01T21:00:00Z')).toMatch(/02 Jan 2026.*02:30/i)
  })
})

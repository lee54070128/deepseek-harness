// @vitest-environment jsdom
/**
 * Pure-derivation specs for the rail: sort keys (name/date/size/type ×
 * asc/desc, directories always lead), mtime formatting with the placeholder
 * dash, git badges, and byte-size formatting.
 */
import { describe, expect, it } from 'vitest'
import type { RailDirEntry } from '@deepseek-ai/dsh-ide-rail-host/types'
import { formatMtime, formatSize, gitBadge, sortEntries } from '../src/client/rail.ts'

function entry(partial: Partial<RailDirEntry> & { name: string; type: RailDirEntry['type'] }): RailDirEntry {
  return {
    name: partial.name,
    path: partial.path ?? partial.name,
    type: partial.type,
    size: partial.size ?? 0,
    mtime: partial.mtime ?? 0,
    gitState: partial.gitState ?? null,
    ignored: partial.ignored ?? false,
  }
}

const dir = (name: string, mtime = 0): RailDirEntry => entry({ name, type: 'directory', mtime })
const file = (name: string, mtime = 0, size = 0): RailDirEntry => entry({ name, type: 'file', mtime, size })

describe('sortEntries', () => {
  it('keeps directories above files regardless of key or direction', () => {
    const input = [file('a.txt', 5), dir('b'), file('c.txt', 10), dir('a')]
    for (const dir of ['asc', 'desc'] as const) {
      for (const key of ['name', 'date', 'size', 'type'] as const) {
        const sorted = sortEntries(input, key, dir)
        const [first, second, third, fourth] = sorted
        expect(first?.type).toBe('directory')
        expect(second?.type).toBe('directory')
        expect(third?.type).toBe('file')
        expect(fourth?.type).toBe('file')
      }
    }
  })

  it('sorts by name ascending and descending (locale-aware)', () => {
    const input = [file('b.txt'), file('a.txt'), dir('d')]
    expect(sortEntries(input, 'name', 'asc').map(e => e.name)).toEqual(['d', 'a.txt', 'b.txt'])
    expect(sortEntries(input, 'name', 'desc').map(e => e.name)).toEqual(['d', 'b.txt', 'a.txt'])
  })

  it('sorts by date (mtime) with name as the deterministic tie-break', () => {
    const input = [file('old.txt', 100), file('mid.txt', 200), file('new.txt', 300), file('same.txt', 200)]
    const asc = sortEntries(input, 'date', 'asc').map(e => e.name)
    expect(asc).toEqual(['old.txt', 'mid.txt', 'same.txt', 'new.txt'])
    const desc = sortEntries(input, 'date', 'desc').map(e => e.name)
    expect(desc).toEqual(['new.txt', 'mid.txt', 'same.txt', 'old.txt'])
  })

  it('sorts by size ascending and descending', () => {
    const input = [file('big.bin', 0, 3000), file('small.bin', 0, 10), file('mid.bin', 0, 200)]
    expect(sortEntries(input, 'size', 'asc').map(e => e.name)).toEqual(['small.bin', 'mid.bin', 'big.bin'])
    expect(sortEntries(input, 'size', 'desc').map(e => e.name)).toEqual(['big.bin', 'mid.bin', 'small.bin'])
  })

  it('sorts by type within each kind', () => {
    const input = [
      file('z.txt'), file('a.js'), entry({ name: 'link', type: 'other' }), dir('d'),
    ]
    const asc = sortEntries(input, 'type', 'asc').map(e => e.name)
    expect(asc).toEqual(['d', 'a.js', 'z.txt', 'link'])
  })

  it('never mutates the input array', () => {
    const input = [file('b.txt'), file('a.txt')]
    const copy = [...input]
    sortEntries(input, 'name', 'desc')
    expect(input).toEqual(copy)
  })
})

describe('formatMtime', () => {
  const NOW = new Date(2026, 0, 15, 12, 0, 0).getTime()

  it('renders the placeholder dash for a missing backend mtime (0)', () => {
    expect(formatMtime(0, NOW)).toBe('—')
    expect(formatMtime(-1, NOW)).toBe('—')
  })

  it('renders HH:mm for today', () => {
    const today = new Date(2026, 0, 15, 8, 5, 0).getTime() / 1000
    expect(formatMtime(today, NOW)).toBe('08:05')
  })

  it('renders M月D日 within the current year', () => {
    const past = new Date(2026, 5, 3, 0, 0, 0).getTime() / 1000
    expect(formatMtime(past, NOW)).toBe('6月3日')
  })

  it('renders YYYY/M/D for older years', () => {
    const old = new Date(2023, 6, 21, 0, 0, 0).getTime() / 1000
    expect(formatMtime(old, NOW)).toBe('2023/7/21')
  })
})

describe('gitBadge', () => {
  it('maps added/modified/deleted to A/M/D and nothing otherwise', () => {
    expect(gitBadge('added')).toBe('A')
    expect(gitBadge('modified')).toBe('M')
    expect(gitBadge('deleted')).toBe('D')
    expect(gitBadge(null)).toBe('')
  })
})

describe('formatSize', () => {
  it('renders the dash for directories', () => {
    expect(formatSize(dir('d'))).toBe('—')
  })

  it('formats bytes with compact units', () => {
    expect(formatSize(file('a', 0, 0))).toBe('0 B')
    expect(formatSize(file('a', 0, 500))).toBe('500 B')
    expect(formatSize(file('a', 0, 2048))).toBe('2 KB')
    expect(formatSize(file('a', 0, 1536))).toBe('1.5 KB')
    expect(formatSize(file('a', 0, 5 * 1024 * 1024))).toBe('5 MB')
  })
})

/**
 * Pure derivation helpers for the file-explorer rail: sort keys, mtime
 * formatting, and git-state presentation. No React, no ctx — every function
 * is a pure function of its inputs so component specs can drive it directly.
 */
import type { RailDirEntry } from '@deepseek-ai/dsh-ide-rail-host/types'

/** The rail's selectable sort keys, matching the design's four columns. */
export type RailSortKey = 'name' | 'date' | 'size' | 'type'

/** Sort direction. */
export type RailSortDir = 'asc' | 'desc'

/** One git state badge letter, `''` when the entry carries no state. */
export function gitBadge(state: RailDirEntry['gitState']): string {
  switch (state) {
    case 'added': return 'A'
    case 'modified': return 'M'
    case 'deleted': return 'D'
    default: return ''
  }
}

/**
 * Sort one directory's entries: directories always lead files (file-browser
 * convention), and within each kind the entries order by the selected key in
 * the selected direction, name as the direction-independent tie-break.
 * @param entries - raw entries from the Host.
 * @param key - sort key.
 * @param dir - sort direction.
 * @returns a new sorted array (input is left untouched).
 */
export function sortEntries(
  entries: readonly RailDirEntry[],
  key: RailSortKey,
  dir: RailSortDir,
): RailDirEntry[] {
  const factor = dir === 'asc' ? 1 : -1
  const compare: Record<RailSortKey, (a: RailDirEntry, b: RailDirEntry) => number> = {
    name: (a, b) => a.name.localeCompare(b.name),
    date: (a, b) => a.mtime - b.mtime,
    size: (a, b) => a.size - b.size,
    type: (a, b) => a.type.localeCompare(b.type),
  }
  const kindRank = (e: RailDirEntry): number => (e.type === 'directory' ? 0 : 1)
  return [...entries].sort((a, b) => {
    const kind = kindRank(a) - kindRank(b)
    if (kind !== 0) return kind
    const primary = compare[key](a, b)
    if (primary !== 0) return factor * primary
    return a.name.localeCompare(b.name)
  })
}

/**
 * Compact display time for a file's mtime. A missing backend value (0) is the
 * placeholder dash; today renders `HH:mm`, this year `M月D日`, older dates the
 * full `YYYY/M/D`.
 * @param mtime - epoch seconds from the Host, 0 when unknown.
 * @param now - epoch ms injected for pure rendering.
 * @returns the display string.
 */
export function formatMtime(mtime: number, now: number): string {
  if (mtime <= 0) return '—'
  const date = new Date(mtime * 1000)
  const today = new Date(now)
  const pad = (n: number): string => String(n).padStart(2, '0')
  if (
    date.getFullYear() === today.getFullYear()
    && date.getMonth() === today.getMonth()
    && date.getDate() === today.getDate()
  ) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
  if (date.getFullYear() === today.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

/**
 * Human-readable byte size, `—` for directories (size is meaningless there).
 * @param entry - the directory entry.
 * @returns a compact size string.
 */
export function formatSize(entry: RailDirEntry): string {
  if (entry.type === 'directory') return '—'
  if (entry.size === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = entry.size
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const rounded = Math.round(value)
  const text = value === rounded ? String(rounded) : value.toFixed(1)
  return `${text} ${units[unit]}`
}

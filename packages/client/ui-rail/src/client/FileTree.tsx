/**
 * The file-explorer tree: one recursive render over the loaded directory
 * cache. Directories lead files per the sort derivation; rows carry a chevron
 * (directories), a kind icon, the name, a git badge, an in-flight spinner, and
 * the mtime column. Hover raises the overlay tooltip following the pointer;
 * right-click (real button 2, without the macOS Ctrl+click system-menu case)
 * raises the overlay context menu.
 */
import type { MouseEvent } from 'react'
import type * as React from 'react'
import clsx from 'clsx'
import type { RailDirEntry } from '@deepseek-ai/dsh-ide-rail-host/types'
import { FileIcon } from './FileIcon.tsx'
import type { RailMenu, RailTooltip } from './slots.ts'
import { formatMtime, gitBadge, sortEntries, type RailSortDir, type RailSortKey } from './rail.ts'
import css from './FileRail.module.css'

/** One tree row's interactions, shared by every depth. */
export interface TreeRowHandlers {
  /** Toggle an expanded directory (and lazy-load it). */
  toggleExpand: (path: string) => void
  /** Select a row (or clear with null). */
  select: (path: string | null) => void
  /** Raise/dismiss the overlay tooltip. */
  tooltip: (tooltip: RailTooltip | null) => void
  /** Raise/dismiss the overlay context menu. */
  menu: (menu: RailMenu | null) => void
}

/** Props for the recursive tree (internal to this package). */
export interface FileTreeProps extends TreeRowHandlers {
  /** Loaded directory cache: relative path → its entries. */
  dirs: Readonly<Record<string, readonly RailDirEntry[]>>
  /** Expanded directory paths. */
  expanded: readonly string[]
  /** Selected path, null when nothing is selected. */
  selected: string | null
  sortKey: RailSortKey
  sortDir: RailSortDir
  /** `now` injected for pure mtime formatting. */
  now: number
  /** The absolute project root (for the copy-absolute-path action). */
  rootAbs: string
  /** Current session id, forwarded to the context menu actions. */
  sessionId: string | undefined
  /** Relative paths whose listing is in flight (row spinner). */
  loadingPaths: readonly string[]
  /** Relative path to keep highlighted (a just-created entry). */
  highlighted: string | null
}

/** Chevron state for one directory row. */
function Chevron({ expanded, hasChildren }: { expanded: boolean; hasChildren: boolean }) {
  if (!hasChildren) return <span className={css.chevron} />
  return (
    <svg className={css.chevron} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={expanded ? 'M4 6l4 4 4-4' : 'M6 4l4 4-4 4'}
        fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
      />
    </svg>
  )
}

/** Render the children of one directory path. */
function renderChildren(
  path: string,
  depth: number,
  props: FileTreeProps,
): React.JSX.Element[] {
  const entries = props.dirs[path]
  if (entries === undefined) return []
  const sorted = sortEntries(entries, props.sortKey, props.sortDir)
  const rows = []
  for (const entry of sorted) {
    const childPath = entry.path
    const isDir = entry.type === 'directory'
    const isExpanded = isDir && props.expanded.includes(childPath)
    const badge = gitBadge(entry.gitState)
    const isHighlighted = props.highlighted === childPath
    rows.push(
      <div
        key={childPath}
        role="treeitem"
        aria-expanded={isDir ? isExpanded : undefined}
        aria-selected={props.selected === childPath}
        data-rail-path={childPath}
        className={clsx(
          css.row,
          props.selected === childPath && css.rowSelected,
          entry.ignored && css.rowIgnored,
          isHighlighted && css.rowHighlighted,
        )}
        style={{ paddingLeft: 8 + depth * 14 }}
        onMouseEnter={(event: MouseEvent<HTMLDivElement>) => {
          // Follow the pointer: the anchor is the cursor position, refreshed
          // on every move (same geometry logic as the footer path tooltip).
          props.tooltip({
            anchor: { left: event.clientX, top: event.clientY, bottom: event.clientY },
            text: `/${childPath}`,
          })
        }}
        onMouseMove={(event: MouseEvent<HTMLDivElement>) => {
          props.tooltip({
            anchor: { left: event.clientX, top: event.clientY, bottom: event.clientY },
            text: `/${childPath}`,
          })
        }}
        onMouseLeave={() => { props.tooltip(null) }}
        onClick={() => {
          if (isDir) props.toggleExpand(childPath)
          props.select(childPath)
        }}
        onContextMenu={(event: MouseEvent<HTMLDivElement>) => {
          // macOS Ctrl+click is the system right-click; only a real button-2
          // gesture raises our menu.
          if (event.ctrlKey) return
          event.preventDefault()
          props.select(childPath)
          props.menu({
            x: event.clientX,
            y: event.clientY,
            path: childPath,
            type: entry.type,
            rootAbs: props.rootAbs,
            sessionId: props.sessionId,
          })
        }}
      >
        <Chevron expanded={isExpanded} hasChildren={isDir} />
        <FileIcon entry={entry} />
        <span className={css.rowName} title={entry.name}>{entry.name}</span>
        {badge !== '' && <span className={css.gitBadge} data-state={entry.gitState}>{badge}</span>}
        {isDir && props.loadingPaths.includes(childPath) && <span className={css.rowSpinner} aria-label="加载中" />}
        <span className={css.rowDate}>{formatMtime(entry.mtime, props.now)}</span>
      </div>,
    )
    if (isDir && isExpanded) {
      rows.push(...renderChildren(childPath, depth + 1, props))
    }
  }
  return rows
}

/**
 * The recursive tree body rooted at the session root.
 * @param props - tree state and row handlers.
 * @returns the root-level rows.
 */
export function FileTree(props: FileTreeProps) {
  return <div role="tree" className={css.tree}>{renderChildren('', 0, props)}</div>
}

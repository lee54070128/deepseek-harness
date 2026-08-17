/**
 * The rail's transient viewing store: tree expansion, sort preference, hidden
 * toggle, the selected path, and the transient creation highlight. Module
 * level exports the factory only — a module-level handle would pin the
 * store's identity in the module cache (a de-facto singleton surviving plugin
 * reloads). register() receives the factory (exclusive use: the framework
 * instantiates per entry), the FileRail component derives its PropsStore
 * share from the return type.
 */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-runtime/client'
import type { RailSortDir, RailSortKey } from './rail.ts'

/** Rail viewing state: per-user preferences plus the selection. */
export type RailState = {
  /** Relative paths of expanded directories ('' is the root). */
  expanded: string[]
  /** Active sort key (name is the contract default). */
  sortKey: RailSortKey
  /** Active sort direction. */
  sortDir: RailSortDir
  /** Whether dotfiles are listed. */
  showHidden: boolean
  /** Selected entry's relative path, null when nothing is selected. */
  selected: string | null
  /** Relative path to keep highlighted (a just-created entry), null when idle. */
  highlighted: string | null
}

/** Annotation twin of the actions literal below. */
type RailActions = {
  toggleExpanded: (draft: RailState, path: string) => void
  /** Set the sort key; re-selecting the same key flips the direction. */
  setSort: (draft: RailState, key: RailSortKey) => void
  toggleShowHidden: (draft: RailState) => void
  select: (draft: RailState, path: string | null) => void
  setHighlight: (draft: RailState, path: string | null) => void
}

/**
 * Create the rail viewing store handle.
 * @returns the store handle (spec + type + identity + factory in one).
 */
export function createRailStore(): EngineStoreHandle<RailState, RailActions> {
  const handle = defineStore({
    init: (): RailState => ({
      expanded: [],
      sortKey: 'name',
      sortDir: 'asc',
      showHidden: false,
      selected: null,
      highlighted: null,
    }),
    actions: {
      toggleExpanded: (d, path: string) => {
        d.expanded = d.expanded.includes(path)
          ? d.expanded.filter(p => p !== path)
          : [...d.expanded, path]
      },
      setSort: (d, key: RailSortKey) => {
        if (d.sortKey === key) {
          d.sortDir = d.sortDir === 'asc' ? 'desc' : 'asc'
        } else {
          d.sortKey = key
          d.sortDir = 'asc'
        }
      },
      toggleShowHidden: (d) => { d.showHidden = !d.showHidden },
      select: (d, path: string | null) => { d.selected = path },
      setHighlight: (d, path: string | null) => { d.highlighted = path },
    },
  })
  return handle
}

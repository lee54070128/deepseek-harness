/**
 * The file-explorer rail body filling ui-layout's `rail` column: header
 * (project name + sort key / refresh / hidden toggle), the recursive file
 * tree, and the git footer (full project path + branch switcher). Directory
 * data is a component-local cache keyed by relative path; the root reloads
 * when the current session, the hidden toggle, or the overlay reload tick
 * changes. A created entry is revealed (ancestors expanded, scrolled into
 * view) and highlighted for two seconds.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import type { InjectFace, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { RailDirEntry } from '@deepseek-ai/dsh-ide-rail-host/types'
import { BranchMenu } from './BranchMenu.tsx'
import { FileTree } from './FileTree.tsx'
import { createRailStore } from './stores.ts'
import type { RailInjected } from './slots.ts'
import type { RailSortKey } from './rail.ts'
import css from './FileRail.module.css'

/** The sort keys offered by the header control, in display order. */
const SORT_KEYS: readonly { key: RailSortKey; label: string }[] = [
  { key: 'name', label: '名称' },
  { key: 'date', label: '日期' },
  { key: 'size', label: '大小' },
  { key: 'type', label: '类型' },
]

/** Empty-state copy shown when no session is current. */
const EMPTY_COPY = '打开一个会话后即可浏览文件'

/** Creation highlight duration. */
const HIGHLIGHT_MS = 2000

/** Full rail props: owner/session shares + viewing store + injected RPC face. */
export type FileRailProps =
  PropsRuntime<'rail'>
  & PropsStore<ReturnType<typeof createRailStore>>
  & InjectFace<RailInjected>

/** Basename of an absolute path, for the header project label. */
function projectName(root: string | null): string {
  if (root === null || root === '') return '项目'
  const base = root.replace(/[\\/]+$/, '').split(/[\\/]/).pop()
  return base !== undefined && base !== '' ? base : root
}

/** Parent relative path of a path ('' for a top-level entry). */
function parentPath(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash <= 0 ? '' : path.slice(0, slash)
}

/**
 * The rail body. Only mounted when the framework injected the store pair:
 * the `rail` slot is session-maybe scoped, and the renderer skips store
 * injection while no session is current (see scoped-slots storeOf), so every
 * hook here is unconditional.
 * @param props - owner/session shares, store, injected RPC verbs, bound hooks.
 * @returns the rail surface.
 */
function FileRailBody(props: FileRailProps): React.JSX.Element {
  const { useStore, actions } = props
  const store = useStore(s => s)
  const { useReloadTick, useHighlight } = props
  const sessionId = props.sessionId
  const reloadTick = useReloadTick(t => t)
  const createdPath = useHighlight(h => h)

  const [dirs, setDirs] = useState<Readonly<Record<string, readonly RailDirEntry[]>>>({})
  const [root, setRoot] = useState<string | null>(null)
  const [isGit, setIsGit] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Relative paths whose listing is in flight (row spinner feedback).
  const [loadingPaths, setLoadingPaths] = useState<readonly string[]>([])
  const bodyRef = useRef<HTMLDivElement | null>(null)

  const now = useMemo(() => Date.now(), [])

  const loadDir = useCallback(async (path: string, force: boolean): Promise<void> => {
    setBusy(true)
    setError(null)
    setLoadingPaths(prev => (prev.includes(path) ? prev : [...prev, path]))
    try {
      const res = await props.loadDir(path, sessionId, store.showHidden)
      if (res.error !== undefined) {
        setError(res.error)
        return
      }
      setDirs(prev => (force || prev[path] === undefined ? { ...prev, [path]: res.entries } : prev))
      if (path === '') {
        setRoot(res.absRoot)
        setIsGit(res.git)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setLoadingPaths(prev => prev.filter(p => p !== path))
    }
  }, [props, sessionId, store.showHidden])

  // Reload the root (and every expanded directory) when the session, the
  // hidden toggle, or the overlay's reload tick moves.
  useEffect(() => {
    let cancelled = false
    setDirs({})
    setRoot(null)
    setIsGit(false)
    setError(null)
    const paths = ['', ...store.expanded]
    void Promise.all(paths.map(path => loadDir(path, true))).then(() => {
      if (cancelled) return
      setBusy(false)
    })
    return () => { cancelled = true }
  }, [sessionId, store.showHidden, reloadTick])

  // Reveal a created entry: expand ancestors, load them, scroll into view,
  // highlight for two seconds, then clear.
  useEffect(() => {
    if (createdPath === null) return
    let cancelled = false
    const ancestors: string[] = []
    let cursor = parentPath(createdPath)
    while (cursor !== '') {
      ancestors.unshift(cursor)
      cursor = parentPath(cursor)
    }
    const revealed: string[] = []
    for (const ancestor of ancestors) {
      if (!store.expanded.includes(ancestor)) {
        actions.toggleExpanded(ancestor)
        revealed.push(ancestor)
      }
    }
    actions.select(createdPath)
    actions.setHighlight(createdPath)
    void Promise.all(revealed.map(ancestor => loadDir(ancestor, false))).then(() => {
      if (cancelled) return
      const el = bodyRef.current?.querySelector(`[data-rail-path="${CSS.escape(createdPath)}"]`)
      el?.scrollIntoView({ block: 'nearest' })
    })
    const timer = window.setTimeout(() => {
      if (!cancelled) actions.setHighlight(null)
    }, HIGHLIGHT_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [createdPath])

  const toggleExpand = useCallback((path: string): void => {
    actions.toggleExpanded(path)
    if (dirs[path] === undefined) void loadDir(path, false)
  }, [actions, dirs, loadDir])

  return (
    <div className={css.rail}>
      <header className={css.header}>
        <div className={css.projectRow}>
          <span className={css.projectName} title={root ?? ''}>{projectName(root)}</span>
          <span className={css.projectGit}>{isGit ? 'git' : ''}</span>
        </div>
        <div className={css.toolbar}>
          <div className={css.sortGroup} role="group" aria-label="排序">
            {SORT_KEYS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={clsx(css.sortButton, store.sortKey === key && css.sortActive)}
                onClick={() => { actions.setSort(key) }}
                title={`按${label}${store.sortKey === key ? (store.sortDir === 'asc' ? '升序' : '降序') : ''}排序`}
              >
                {label}
                {store.sortKey === key && <span className={css.sortArrow}>{store.sortDir === 'asc' ? '↑' : '↓'}</span>}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={css.iconButton}
            onClick={() => { actions.toggleShowHidden() }}
            title={store.showHidden ? '隐藏文件 (显示 dotfiles)' : '显示文件 (隐藏 dotfiles)'}
            aria-pressed={store.showHidden}
          >
            {store.showHidden ? '隐藏' : '显示'}
          </button>
          <button
            type="button"
            className={css.iconButton}
            onClick={() => { void loadDir('', true) }}
            title="刷新"
            disabled={busy}
          >
            刷新
          </button>
        </div>
      </header>

      <div
        ref={bodyRef}
        className={css.body}
        onContextMenu={(event) => {
          // Blank-area right-click raises the root menu: creation happens at
          // the current level. Destructive/rename/copy actions require a
          // concrete row, so the root menu never offers them.
          if (event.ctrlKey) return
          event.preventDefault()
          props.setTooltip(null)
          props.setMenu({
            x: event.clientX,
            y: event.clientY,
            path: '',
            type: 'directory',
            rootAbs: root ?? '',
            sessionId,
          })
        }}
      >
        {error !== null ? (
          <div className={css.error}>{error}</div>
        ) : (
          <FileTree
            dirs={dirs}
            expanded={store.expanded}
            selected={store.selected}
            sortKey={store.sortKey}
            sortDir={store.sortDir}
            now={now}
            rootAbs={root ?? ''}
            sessionId={sessionId}
            loadingPaths={loadingPaths}
            highlighted={store.highlighted}
            toggleExpand={toggleExpand}
            select={(path) => { actions.select(path) }}
            tooltip={(t) => { props.setTooltip(t) }}
            menu={(m) => { props.setMenu(m) }}
          />
        )}
      </div>

      <footer className={css.footer}>
        <div
          className={css.rootPath}
          onMouseEnter={(event) => {
            if (root === null || root === '') return
            const rect = event.currentTarget.getBoundingClientRect()
            props.setTooltip({ anchor: { left: rect.left, top: rect.top, bottom: rect.bottom }, text: root })
          }}
          onMouseLeave={() => { props.setTooltip(null) }}
        >
          {root ?? ''}
        </div>
        <BranchMenu
          sessionId={sessionId}
          loadBranches={props.loadBranches}
          checkout={props.checkout}
        />
      </footer>
    </div>
  )
}

/**
 * The rail surface: renders the body while the framework injected the store
 * pair, the empty-state hint otherwise (no session current). This component
 * calls no hooks, so the conditional mount of FileRailBody stays within the
 * rules of hooks.
 * @param props - owner/session shares, store, injected RPC verbs, bound hooks.
 * @returns the rail surface or the empty hint.
 */
export function FileRail(props: FileRailProps): React.JSX.Element {
  // PropsStore types useStore as always present, but the renderer skips the
  // store pair for session-maybe entries while no session is current — that
  // runtime gap is exactly what this guard detects (FileRailBody crashes
  // otherwise: "useStore is not a function").
  /* oxlint-disable-next-line typescript/no-unnecessary-condition */
  if (typeof props.useStore !== 'function' || props.actions === undefined) {
    return <div className={css.empty}>{EMPTY_COPY}</div>
  }
  return <FileRailBody {...props} />
}

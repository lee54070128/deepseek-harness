/**
 * File-explorer rail plugin, browser half: three registrations. The rail body
 * fills ui-layout's native `rail` column (tree, sort, git footer), the header
 * utility button opens that column (the rail has no other entry point), and
 * the overlay entry renders its tooltip/context menu on the shell's
 * frame-wide `shell.overlay` layer (which escapes the rail's overflow
 * clipping). All entries share the apply-closure observable sources through
 * their inject `hooks` compartment; Host filesystem/git RPC rides the
 * generated `ideRail` Remote namespace.
 * @module @deepseek-ai/dsh-client-ui-rail/client
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the generated Remote API and ctx.remote merge through the
// Client assembly boundary (the ideRail namespace lands via api-remotes).
import type {} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: pulls ui-layout's SlotMap merge (the 'rail' and 'shell.overlay'
// entries this package occupies) and ui-conversation's (the header utilities
// entry the rail toggle occupies).
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the generated ideRail namespace merge into this program
// (the api-remotes facade re-exports it, but a type-only import chain does not
// carry ambient module augmentation across project references).
import type {} from '@deepseek-ai/dsh-ide-rail-host/remote'
import type {
  RailBranchResult, RailCheckoutResult, RailFileOpResult, RailListResult,
} from '@deepseek-ai/dsh-ide-rail-host/types'
import { FileRail } from './FileRail.tsx'
import { RailOverlay } from './RailOverlay.tsx'
import { RailToggle, type RailToggleInjected } from './RailToggle.tsx'
import { createRailStore } from './stores.ts'
import {
  createSource,
  type RailClipboard, type RailDialog, type RailInjected, type RailMenu,
  type RailOverlayInjected, type RailTooltip,
} from './slots.ts'

export type {
  RailClipboard, RailDialog, RailInjected, RailMenu, RailOverlayInjected,
  RailSharedHooks, RailSharedHooksView, RailTooltip,
} from './slots.ts'
export type { RailToggleInjected } from './RailToggle.tsx'

/** Required services: the slot registry, the ideRail Remote namespace, and the layout face. */
export const inject = ['slots', 'remote', 'remote.ideRail', 'layout']

/** Overlay entry id and order: above the shipped frame entries. */
const OVERLAY_ID = 'rail-overlay'
const OVERLAY_ORDER = 100
/** Header utility order: left of the session-log-download entry (V1 position). */
const TOGGLE_ORDER = -10

/**
 * Client plugin body: mount the three registrations over the shared
 * observable sources.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  const tooltip = createSource<RailTooltip | null>(null)
  const menu = createSource<RailMenu | null>(null)
  const reloadTick = createSource<number>(0)
  const clipboard = createSource<RailClipboard | null>(null)
  const dialog = createSource<RailDialog | null>(null)
  const highlight = createSource<string | null>(null)

  const setTooltip = (value: RailTooltip | null): void => { tooltip.set(value) }
  // A raised menu supersedes the hover tooltip (they share the overlay layer).
  const setMenu = (value: RailMenu | null): void => {
    if (value !== null) tooltip.set(null)
    menu.set(value)
  }
  const setClipboard = (value: RailClipboard | null): void => { clipboard.set(value) }
  const setDialog = (value: RailDialog | null): void => { dialog.set(value) }
  const refresh = (): void => { reloadTick.set(reloadTick.getSnapshot() + 1) }
  const reveal = (path: string): void => { highlight.set(path) }
  const showError = (message: string): void => {
    setDialog({ kind: 'confirm', title: '操作失败', initial: message, confirmLabel: '确定', onOk: () => {} })
  }

  const ideRail = ctx.remote.ideRail
  // exactOptionalPropertyTypes: an explicit `undefined` sessionId is not a
  // valid optional-field value, so the hint is conditionally spread.
  const sessionHint = (sessionId: string | undefined): { sessionId: string } | {} =>
    sessionId === undefined ? {} : { sessionId }

  /** Run one file-op Remote call and normalize to a RailFileOpResult. */
  const runOp = async (p: Promise<{ ok: boolean; value?: RailFileOpResult; error?: { message: string } }>): Promise<RailFileOpResult> => {
    const res = await p
    return res.ok && res.value !== undefined
      ? res.value
      : { ok: false, error: res.error?.message ?? 'file operation failed' }
  }

  const railInjected = (): RailInjected => ({
    hooks: { tooltip, menu, reloadTick, clipboard, dialog, highlight },
    setTooltip,
    setMenu,
    setClipboard,
    setDialog,
    loadDir: async (path, sessionId, showHidden): Promise<RailListResult> => {
      const res = await ideRail['ide.list']({ path, showHidden, ...sessionHint(sessionId) })
      if (!res.ok) throw new Error(res.error.message)
      return res.value
    },
    loadBranches: async (sessionId): Promise<RailBranchResult> => {
      const res = await ideRail['git.branch']({ ...sessionHint(sessionId) })
      if (!res.ok) throw new Error(res.error.message)
      return res.value
    },
    checkout: async (ref, sessionId): Promise<RailCheckoutResult> => {
      const res = await ideRail['git.checkout']({ ref, ...sessionHint(sessionId) })
      if (!res.ok) throw new Error(res.error.message)
      return res.value
    },
    mkdir: async (path, sessionId) => runOp(ideRail['ide.mkdir']({ path, ...sessionHint(sessionId) })),
    write: async (path, content, sessionId) =>
      runOp(ideRail['ide.write']({ path, content, ...sessionHint(sessionId) })),
    remove: async (path, sessionId) => runOp(ideRail['ide.remove']({ path, ...sessionHint(sessionId) })),
    rename: async (from, to, sessionId) =>
      runOp(ideRail['ide.rename']({ from, to, ...sessionHint(sessionId) })),
    copy: async (from, to, sessionId) =>
      runOp(ideRail['ide.copy']({ from, to, ...sessionHint(sessionId) })),
    move: async (from, to, sessionId) =>
      runOp(ideRail['ide.move']({ from, to, ...sessionHint(sessionId) })),
  })

  /** Parent relative path of a path ('' for a top-level entry). */
  const parentPath = (path: string): string => {
    const slash = path.lastIndexOf('/')
    return slash <= 0 ? '' : path.slice(0, slash)
  }
  /** Basename of a relative path. */
  const basename = (path: string): string => path.split('/').pop() ?? path

  /** Best-effort clipboard write (the menu click is the user gesture). */
  const copyText = (text: string): void => {
    // lib.dom types clipboard non-optional, but insecure contexts omit it.
    /* oxlint-disable-next-line typescript/no-unnecessary-condition */
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text)
  }

  const overlayInjected = (): RailOverlayInjected => ({
    hooks: { tooltip, menu, reloadTick, clipboard, dialog, highlight },
    setTooltip,
    setMenu,
    setClipboard,
    setDialog,
    menuAction: (action, target) => {
      setMenu(null)
      const sessionId = target.sessionId
      const hint = sessionHint(sessionId)
      switch (action) {
        case 'refresh':
          refresh()
          break
        case 'copyRelativePath':
          copyText(target.path)
          break
        case 'copyAbsolutePath':
          copyText(`${target.rootAbs}/${target.path}`)
          break
        case 'newFile':
        case 'newFolder': {
          const base = target.type === 'directory' ? target.path : parentPath(target.path)
          setDialog({
            kind: 'input',
            title: action === 'newFile' ? '新建文件' : '新建文件夹',
            initial: '',
            confirmLabel: '创建',
            onOk: (name) => {
              const rel = base === '' ? name : `${base}/${name}`
              const p = action === 'newFile'
                ? ideRail['ide.write']({ path: rel, content: '', ...hint })
                : ideRail['ide.mkdir']({ path: rel, ...hint })
              void runOp(p).then((result) => {
                if (result.ok) { refresh(); reveal(rel) }
                else showError(result.error ?? '')
              }, (err: unknown) => { showError(err instanceof Error ? err.message : String(err)) })
            },
          })
          break
        }
        case 'rename':
          setDialog({
            kind: 'input',
            title: '重命名',
            initial: basename(target.path),
            confirmLabel: '确定',
            onOk: (name) => {
              const base = parentPath(target.path)
              const rel = base === '' ? name : `${base}/${name}`
              void runOp(ideRail['ide.rename']({ from: target.path, to: rel, ...hint })).then((result) => {
                if (result.ok) refresh()
                else showError(result.error ?? '')
              }, (err: unknown) => { showError(err instanceof Error ? err.message : String(err)) })
            },
          })
          break
        case 'delete':
          // The confirmation spells the absolute target so a wrong row (or
          // the root) cannot be deleted by accident; the Host also refuses
          // the root itself.
          setDialog({
            kind: 'confirm',
            title: `确定删除 ${target.rootAbs}/${target.path} ?`,
            initial: `${target.rootAbs}/${target.path}`,
            confirmLabel: '删除',
            onOk: () => {
              void runOp(ideRail['ide.remove']({ path: target.path, ...hint })).then((result) => {
                if (result.ok) refresh()
                else showError(result.error ?? '')
              }, (err: unknown) => { showError(err instanceof Error ? err.message : String(err)) })
            },
          })
          break
        case 'copy':
          clipboard.set({ op: 'copy', path: target.path })
          break
        case 'cut':
          clipboard.set({ op: 'cut', path: target.path })
          break
        case 'paste': {
          const pending = clipboard.getSnapshot()
          if (pending === null) break
          const destBase = target.type === 'directory' ? target.path : parentPath(target.path)
          const dest = destBase === '' ? basename(pending.path) : `${destBase}/${basename(pending.path)}`
          const p = pending.op === 'copy'
            ? ideRail['ide.copy']({ from: pending.path, to: dest, ...hint })
            : ideRail['ide.move']({ from: pending.path, to: dest, ...hint })
          void runOp(p).then((result) => {
            if (result.ok) {
              if (pending.op === 'cut') clipboard.set(null)
              refresh()
            } else {
              showError(result.error ?? '')
            }
          }, (err: unknown) => { showError(err instanceof Error ? err.message : String(err)) })
          break
        }
      }
    },
  })

  // The rail body waits on ui-layout's declaration (activation order between
  // the two plugins is unconstrained); the overlay waits on the frame's.
  ctx.slots.inject('rail', () => ctx.slots.register({
    name: 'rail',
    store: createRailStore,
    inject: railInjected,
  }, FileRail))

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: OVERLAY_ID,
    order: OVERLAY_ORDER,
    inject: overlayInjected,
  }, RailOverlay))

  // The open affordance: the rail column has no other entry point (ui-layout
  // owns geometry, not a button). Register the toggle into the conversation
  // header utilities, left of the session-log-download entry.
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'rail-toggle',
    order: TOGGLE_ORDER,
    inject: (): RailToggleInjected => ({ toggle: () => { ctx.layout.toggleRail() } }),
  }, RailToggle))
}

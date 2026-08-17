/**
 * ui-rail client contracts: the inject faces of the two registrations (rail
 * body and shell overlay), the shared bare-observable sources that carry
 * tooltip/menu/reload/clipboard/dialog/highlight facts between them, and the
 * apply-closure source factory. Components never see the sources themselves —
 * the renderer binds each `hooks` member into a `use<Name>` selector hook at
 * the registration site (see InjectFace in ui-slots).
 */
import type { HostObservable, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  RailBranchResult, RailCheckoutResult, RailFileOpResult, RailListResult,
} from '@deepseek-ai/dsh-ide-rail-host/types'

/** A hover tooltip anchored at a viewport point. */
export interface RailTooltip {
  /** The anchor element's viewport rect (the overlay measures itself and flips). */
  readonly anchor: { readonly left: number; readonly top: number; readonly bottom: number }
  /** The full text (relative path or mtime detail). */
  readonly text: string
}

/** A right-click menu anchored at a viewport point. */
export interface RailMenu {
  /** Viewport x of the menu's top-left. */
  readonly x: number
  /** Viewport y of the menu's top-left. */
  readonly y: number
  /** The target row's relative path ('' for the blank-area root menu). */
  readonly path: string
  /** The target row's entry kind (drives available actions). */
  readonly type: 'file' | 'directory' | 'other'
  /** The absolute project root, for the copy-absolute-path action. */
  readonly rootAbs: string
  /** The current session id (verbs on the overlay need it). */
  readonly sessionId: string | undefined
}

/** One context-menu action. */
export type RailMenuAction =
  | 'refresh'
  | 'copyRelativePath'
  | 'copyAbsolutePath'
  | 'newFile'
  | 'newFolder'
  | 'rename'
  | 'delete'
  | 'copy'
  | 'cut'
  | 'paste'

/** The rail clipboard: what a copy/cut raised, for a later paste. */
export interface RailClipboard {
  /** The pending operation. */
  readonly op: 'copy' | 'cut'
  /** The source path (relative to the project root). */
  readonly path: string
}

/** A modal dialog on the overlay: an input (new/rename) or a confirmation (delete). */
export interface RailDialog {
  readonly kind: 'input' | 'confirm'
  /** Heading text. */
  readonly title: string
  /** Prefilled value for input dialogs. */
  readonly initial?: string
  /** Button label (defaults to 确定 / 删除). */
  readonly confirmLabel: string
  /** Runs with the entered value (input) or the target path (confirm). */
  readonly onOk: (value: string) => void
}

/**
 * Shared hooks compartment between the rail body and its overlay entry: the
 * reserved `hooks` key the renderer binds into `useTooltip` / `useMenu` /
 * `useReloadTick` / `useClipboard` / `useDialog` / `useHighlight` selector
 * hooks on both components' props.
 */
export interface RailSharedHooks {
  hooks: {
    /** Hover tooltip state (null hides it). */
    tooltip: HostObservable<RailTooltip | null>
    /** Right-click menu state (null hides it). */
    menu: HostObservable<RailMenu | null>
    /** Monotonic reload tick: bumped after a menu action or dialog commit. */
    reloadTick: HostObservable<number>
    /** The copy/cut clipboard state (null when empty). */
    clipboard: HostObservable<RailClipboard | null>
    /** A pending input/confirm dialog on the overlay (null when idle). */
    dialog: HostObservable<RailDialog | null>
    /** A just-created relative path to reveal + highlight (null when idle). */
    highlight: HostObservable<string | null>
  }
}

/** Component-side view of the shared hooks (what the renderer injects). */
export interface RailSharedHooksView {
  /** Selector hook over {@link RailSharedHooks.hooks.tooltip}. */
  useTooltip: SnapshotSelectorHook<RailTooltip | null>
  /** Selector hook over {@link RailSharedHooks.hooks.menu}. */
  useMenu: SnapshotSelectorHook<RailMenu | null>
  /** Selector hook over {@link RailSharedHooks.hooks.reloadTick}. */
  useReloadTick: SnapshotSelectorHook<number>
  /** Selector hook over {@link RailSharedHooks.hooks.clipboard}. */
  useClipboard: SnapshotSelectorHook<RailClipboard | null>
  /** Selector hook over {@link RailSharedHooks.hooks.dialog}. */
  useDialog: SnapshotSelectorHook<RailDialog | null>
  /** Selector hook over {@link RailSharedHooks.hooks.highlight}. */
  useHighlight: SnapshotSelectorHook<string | null>
}

/**
 * Rail body inject face: the Host RPC verbs the tree drives plus the overlay
 * fact writers. Session hints come from the component's framework sessionId,
 * so the Host resolves the project root from the current conversation's cwd.
 */
export interface RailInjected extends RailSharedHooks {
  /**
   * List one directory.
   * @param path - relative path ('' for the root).
   * @param sessionId - current session id, undefined before one is selected.
   * @param showHidden - whether dotfiles are requested.
   * @returns the listing result.
   */
  loadDir: (path: string, sessionId: string | undefined, showHidden: boolean) => Promise<RailListResult>
  /**
   * List git branches and the current branch.
   * @param sessionId - current session id.
   * @returns the branch result.
   */
  loadBranches: (sessionId: string | undefined) => Promise<RailBranchResult>
  /**
   * Check out a branch.
   * @param ref - branch or ref to check out.
   * @param sessionId - current session id.
   * @returns checkout outcome.
   */
  checkout: (ref: string, sessionId: string | undefined) => Promise<RailCheckoutResult>
  /**
   * Create a directory (and parents).
   * @param path - relative path.
   * @param sessionId - current session id.
   * @returns the op result.
   */
  mkdir: (path: string, sessionId: string | undefined) => Promise<RailFileOpResult>
  /**
   * Write text content to a file.
   * @param path - relative path.
   * @param content - text content.
   * @param sessionId - current session id.
   * @returns the op result.
   */
  write: (path: string, content: string, sessionId: string | undefined) => Promise<RailFileOpResult>
  /**
   * Delete a file or directory.
   * @param path - relative path.
   * @param sessionId - current session id.
   * @returns the op result.
   */
  remove: (path: string, sessionId: string | undefined) => Promise<RailFileOpResult>
  /**
   * Rename a file or directory.
   * @param from - current relative path.
   * @param to - new relative path.
   * @param sessionId - current session id.
   * @returns the op result.
   */
  rename: (from: string, to: string, sessionId: string | undefined) => Promise<RailFileOpResult>
  /**
   * Copy a file or directory (recursive).
   * @param from - source relative path.
   * @param to - destination relative path.
   * @param sessionId - current session id.
   * @returns the op result.
   */
  copy: (from: string, to: string, sessionId: string | undefined) => Promise<RailFileOpResult>
  /**
   * Move a file or directory.
   * @param from - source relative path.
   * @param to - destination relative path.
   * @param sessionId - current session id.
   * @returns the op result.
   */
  move: (from: string, to: string, sessionId: string | undefined) => Promise<RailFileOpResult>
  /** Raise or dismiss the overlay tooltip. */
  setTooltip: (tooltip: RailTooltip | null) => void
  /** Raise or dismiss the overlay context menu. */
  setMenu: (menu: RailMenu | null) => void
  /** Set or clear the copy/cut clipboard. */
  setClipboard: (clipboard: RailClipboard | null) => void
  /** Raise or dismiss the overlay dialog. */
  setDialog: (dialog: RailDialog | null) => void
}

/** Overlay inject face: read the shared facts and drive menu actions. */
export interface RailOverlayInjected extends RailSharedHooks {
  /**
   * Run a context-menu action for the target path.
   * @param action - the selected menu action.
   * @param target - the menu's target row.
   */
  menuAction: (action: RailMenuAction, target: RailMenu) => void
  /** Raise or dismiss the overlay tooltip. */
  setTooltip: (tooltip: RailTooltip | null) => void
  /** Raise or dismiss the overlay context menu. */
  setMenu: (menu: RailMenu | null) => void
  /** Set or clear the copy/cut clipboard. */
  setClipboard: (clipboard: RailClipboard | null) => void
  /** Raise or dismiss the overlay dialog. */
  setDialog: (dialog: RailDialog | null) => void
}

/**
 * Create a shared observable source: the source object itself is the stable
 * identity the renderer's hook cache keys on, and `getSnapshot` returns the
 * same reference until `set` moves the fact.
 * @param initial - the starting value.
 * @returns the source with a `set` writer (apply closure only).
 */
export function createSource<T>(initial: T): HostObservable<T> & { set: (value: T) => void } {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => current,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (value: T) => {
      current = value
      for (const listener of listeners) listener()
    },
  }
}

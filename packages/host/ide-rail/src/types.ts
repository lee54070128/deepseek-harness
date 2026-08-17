/**
 * Wire types for the file-explorer rail Remote service.
 * @module @deepseek-ai/dsh-ide-rail-host/types
 */

/** One directory entry returned by {@link IdeRailService.list}. */
export interface RailDirEntry {
  /** Basename of the child. */
  readonly name: string
  /** Relative path from the session root ('' for the root itself). */
  readonly path: string
  /** Entry kind. */
  readonly type: 'file' | 'directory' | 'other'
  /** Byte size of a regular file, when known. */
  readonly size: number
  /** Last-modification epoch seconds, 0 when the backend cannot report it. */
  readonly mtime: number
  /** Git status: 'added' | 'modified' | 'deleted' | null. */
  readonly gitState: 'added' | 'modified' | 'deleted' | null
  /** True when matched by .gitignore. */
  readonly ignored: boolean
}

/** Result of one {@link IdeRailService.list} call. */
export interface RailListResult {
  /** Relative root of the listed directory ('' or '/'). */
  readonly root: string
  /** Absolute session root the listing is relative to. */
  readonly absRoot: string
  /** Direct children. */
  readonly entries: readonly RailDirEntry[]
  /** True when the project is a git work tree. */
  readonly git: boolean
  /** Non-null when the call failed. */
  readonly error?: string
}

/** Input for {@link IdeRailService.list}. */
export interface RailListRequest {
  /** Relative path from the session root to list. */
  readonly path?: string
  /** Whether to include dotfiles. */
  readonly showHidden?: boolean
  /** Explicit project root; falls back to the session cwd when absent. */
  readonly root?: string
  /** Session whose cwd seeds the root when `root` is absent. */
  readonly sessionId?: string
}

/** Result of {@link IdeRailService.root}. */
export interface RailRootResult {
  /** Absolute project root for the session. */
  readonly root: string
}

/** Input for {@link IdeRailService.root}. */
export interface RailRootRequest {
  /** Explicit project root; falls back to the session cwd when absent. */
  readonly root?: string
  /** Session whose cwd resolves the root. */
  readonly sessionId?: string
}

/** One branch entry of {@link IdeRailService.branch}. */
export interface RailBranchResult {
  /** False when the project is not a git work tree. */
  readonly isGit: boolean
  /** Branch names (refname:short), empty when not git. */
  readonly branches: readonly string[]
  /** Current branch, empty when not git. */
  readonly current: string
  /** Non-null on failure. */
  readonly error?: string
}

/** Input for {@link IdeRailService.branch}. */
export interface RailBranchRequest {
  /** Explicit project root; falls back to the session cwd when absent. */
  readonly root?: string
  /** Session whose cwd seeds the root when `root` is absent. */
  readonly sessionId?: string
}

/** Result of {@link IdeRailService.checkout}. */
export interface RailCheckoutResult {
  /** True on success. */
  readonly ok: boolean
  /** Error text on failure. */
  readonly error?: string
}

/** Input for {@link IdeRailService.checkout}. */
export interface RailCheckoutRequest {
  /** Branch or ref to check out. */
  readonly ref: string
  /** Explicit project root. */
  readonly root?: string
  /** Session whose cwd seeds the root when `root` is absent. */
  readonly sessionId?: string
}

/** Input for the file-op verbs (mkdir / remove / write / read). */
export interface RailFileOpRequest {
  /** Path relative to the project root. */
  readonly path: string
  /** Explicit project root. */
  readonly root?: string
  /** Session whose cwd seeds the root when `root` is absent. */
  readonly sessionId?: string
}

/** Result of one file-op verb. */
export interface RailFileOpResult {
  /** True on success. */
  readonly ok: boolean
  /** Error text on failure. */
  readonly error?: string
}

/** Input for {@link IdeRailService.read}. */
export interface RailReadRequest extends RailFileOpRequest {}

/** Result of {@link IdeRailService.read}. */
export interface RailReadResult {
  /** True on success. */
  readonly ok: boolean
  /** File text content. */
  readonly content: string
  /** Error text on failure. */
  readonly error?: string
}

/** Input for {@link IdeRailService.write}. */
export interface RailWriteRequest extends RailFileOpRequest {
  /** Text content to write. */
  readonly content: string
}

/** Input for the rename / copy / move verbs (two paths). */
export interface RailPairOpRequest {
  /** Source path relative to the project root. */
  readonly from: string
  /** Destination path relative to the project root. */
  readonly to: string
  /** Explicit project root. */
  readonly root?: string
  /** Session whose cwd seeds the root when `root` is absent. */
  readonly sessionId?: string
}

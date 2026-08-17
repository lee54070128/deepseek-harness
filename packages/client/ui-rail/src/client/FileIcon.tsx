/**
 * Kind icons for tree rows: a folder glyph for directories and a per-file-kind
 * glyph for files, keyed by extension. Shapes, not colors, carry the
 * distinction (the stroke inherits the label token); the folder keeps its
 * primary tint. The extension table follows common editor conventions.
 */
import clsx from 'clsx'
import type { RailDirEntry } from '@deepseek-ai/dsh-ide-rail-host/types'
import css from './FileRail.module.css'

/** The kind of a file by its extension. */
export type RailFileKind =
  | 'image' | 'code' | 'script' | 'markdown' | 'config'
  | 'archive' | 'executable' | 'database' | 'file'

/** Extension → kind mapping (lowercase, no dot). */
const KIND_BY_EXT: Readonly<Record<string, RailFileKind>> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image',
  webp: 'image', ico: 'image', bmp: 'image',
  ts: 'code', tsx: 'code', js: 'code', jsx: 'code', mjs: 'code', cjs: 'code',
  json: 'code', css: 'code', scss: 'code', less: 'code', html: 'code',
  htm: 'code', xml: 'code', vue: 'code', svelte: 'code',
  py: 'script', go: 'script', rs: 'script', java: 'script', c: 'script',
  h: 'script', cpp: 'script', cc: 'script', cs: 'script', rb: 'script',
  php: 'script', swift: 'script', kt: 'script', sh: 'script', zsh: 'script',
  md: 'markdown', mdx: 'markdown', txt: 'markdown', rtf: 'markdown',
  yml: 'config', yaml: 'config', toml: 'config', env: 'config', conf: 'config',
  ini: 'config', editorconfig: 'config', lock: 'config', gitignore: 'config',
  zip: 'archive', tar: 'archive', gz: 'archive', tgz: 'archive', '7z': 'archive',
  rar: 'archive', 'tar.gz': 'archive',
  bat: 'executable', exe: 'executable', cmd: 'executable', command: 'executable',
  sql: 'database', db: 'database', sqlite: 'database', sqlite3: 'database',
}

/** Resolve a file's kind from its name. */
export function fileKind(name: string): RailFileKind {
  const lower = name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  if (dot < 0 || dot === lower.length - 1) return 'file'
  const ext = lower.slice(dot + 1)
  return KIND_BY_EXT[ext] ?? 'file'
}

/** Folder glyph. */
function FolderGlyph() {
  return (
    <svg className={clsx(css.kindIcon, css.kindFolder)} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M1.5 3.5a1 1 0 0 1 1-1h3l1.5 2h6.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-9z"
        fill="currentColor" opacity="0.75"
      />
    </svg>
  )
}

/** A page glyph with the kind's distinguishing stroke (sprite coordinates). */
function PageGlyph({ kind }: { kind: RailFileKind }) {
  const spine: Readonly<Record<RailFileKind, string>> = {
    image: 'M2.5 9l3-3 2.5 2.5 2-2 3.5 3.5v1h-11z',
    code: 'M6 6.2L4 8l2 1.8M10 6.2L12 8l-2 1.8',
    script: 'M8 4v4l2.2 1.4M6.5 10l3 2.5M4 5h2M4 7h2',
    markdown: 'M4 6h8M4 8h8M4 10h5',
    config: 'M8 6.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM8 3.5v1.5M8 11v1.5M4.2 5l1.3.75M10.5 10.25l1.3.75M4.2 11l1.3-.75M10.5 5.75L11.8 5',
    archive: 'M3 6.5h10v5.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 6.5l1-3h8l1 3M6.5 9h3',
    executable: 'M8 4l3 3-3 3-3-3zM3 8h2M11 8h2',
    database: 'M3 5.5c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5v5c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5zM3 5.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5',
    file: 'M6 2.5h4.5l2 2V13H6z',
  }
  return (
    <svg className={css.kindIcon} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M3.5 2.5h6l3 3v8h-9v-11z"
        fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55"
      />
      <path
        d={spine[kind]}
        fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"
        opacity="0.9"
      />
    </svg>
  )
}

/**
 * The row icon: folder or per-kind file glyph.
 * @param entry - the directory entry.
 * @returns the icon element.
 */
export function FileIcon({ entry }: { entry: RailDirEntry }) {
  if (entry.type === 'directory') return <FolderGlyph />
  return <PageGlyph kind={fileKind(entry.name)} />
}

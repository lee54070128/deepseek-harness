# @deepseek-ai/dsh-client-ui-rail

File-explorer rail plugin for the DSH web GUI. Registers the resource manager into
`ui-layout`'s native `rail` column: file tree (name/date/size/type sorting,
directories first), mtime column with a placeholder dash when the host cannot
report it, git status badges + `.gitignore` graying, a git branch switcher,
hover tooltips and a right-click menu on the shell overlay, and
session-scoped project roots (the tree follows the current conversation's
workspace). The header utility button (☰) opens the column. Host
filesystem/git verbs ride the generated `ideRail` Remote namespace from
`@deepseek-ai/dsh-ide-rail-host`.

The right-click menu offers new file / new folder, rename, delete, copy / cut /
paste (with an in-rail clipboard), and copy relative/absolute path; destructive
or naming actions use an overlay input/confirm dialog that spells the absolute
target. The blank-area menu offers creation only — never destructive actions.
The footer shows the full project path (hover for a tooltip) and the branch
switcher. Created entries are revealed (ancestors expanded, scrolled into
view) and highlighted for two seconds.

## Model Experience

No model-visible input: this plugin is a pure browser UI surface over the host
filesystem/git capabilities. It emits no session events and adds no prompt
context; the agent's tool surface is unchanged.

## Known Limitations and Deferred Work

- The in-rail clipboard is independent of the OS clipboard; paste targets the
  right-clicked entry (a directory receives into itself).
- Size is byte-size only (no directory totals); the design's "size" sort is
  per-file within each directory listing.
- File editing (open in a center tab, save) is V2 scope, not part of this rail
  surface.

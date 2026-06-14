// Shared types for the ripgrep IPC bridge (mt::rg::* channels).
// Consumed by main, preload, and renderer — single source of truth for every
// request / event payload that crosses the process boundary.

/** Discriminator for text-search vs file-listing mode. */
export type RgMode = 'text' | 'files'

/** Options forwarded to the ripgrep CLI (mirrors SearchOptions in main). */
export interface RgSearchOptions {
  isRegexp?: boolean
  isCaseSensitive?: boolean
  isWholeWord?: boolean
  followSymlinks?: boolean
  maxFileSize?: number | string
  includeHidden?: boolean
  noIgnore?: boolean
  leadingContextLineCount?: number
  trailingContextLineCount?: number
  inclusions?: string[]
  exclusions?: string[]
}

/** Invoke payload for `mt::rg::start`. */
export interface RipgrepRequest {
  searchId: string
  mode: RgMode
  directories: string[]
  pattern: string
  options: RgSearchOptions
}

// ---------------------------------------------------------------------------
// Match result types (text-search mode)
// ---------------------------------------------------------------------------

/** [[startLine, startCh], [endLine, endCh]] — zero-based line, zero-based column. */
export type RgRange = [[number, number], [number, number]]

/** A single match within a file (one per submatch on a line). */
export interface RgMatchEntry {
  matchText: string
  lineText: string
  range: RgRange
  leadingContextLines: string[]
  trailingContextLines: string[]
}

/** Grouped result for one file — the `payload` inside an `RgMatchEvent` in text mode. */
export interface RgTextMatchResult {
  filePath: string
  matches: RgMatchEntry[]
}

// ---------------------------------------------------------------------------
// Event-channel payloads (main → renderer)
// ---------------------------------------------------------------------------

/**
 * `mt::rg::match` — emitted once per file (text mode) or once per path (file mode).
 * `payload` is `RgTextMatchResult` in text mode, a plain file-path string in file mode.
 */
export interface RgMatchEvent {
  searchId: string
  payload: RgTextMatchResult | string
}

/** `mt::rg::progress` — running count of paths searched so far. */
export interface RgProgressEvent {
  searchId: string
  num: number
}

/** `mt::rg::done` — search completed successfully. */
export interface RgDoneEvent {
  searchId: string
}

/** `mt::rg::error` — search failed. */
export interface RgErrorEvent {
  searchId: string
  error: string
}

/** `mt::rg::cancelled` — search was cancelled by the renderer. */
export interface RgCancelledEvent {
  searchId: string
}

/** Union of every event payload the ripgrep bridge can emit. */
export type RgEventPayload =
  | RgMatchEvent
  | RgProgressEvent
  | RgDoneEvent
  | RgErrorEvent
  | RgCancelledEvent

// Shared type definitions for the ripgrep IPC channels (mt::rg::*).
// Used by main, preload, and renderer to ensure type-safe communication.

// ---------------------------------------------------------------------------
// Search options (renderer → main)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Start request (renderer → main, invoke)
// ---------------------------------------------------------------------------

export interface RgRequest {
  searchId: string
  mode: 'files' | 'text'
  directories: string[]
  pattern: string
  options: RgSearchOptions
}

// ---------------------------------------------------------------------------
// Text search match shapes
// ---------------------------------------------------------------------------

export interface RgSubmatchResult {
  matchText: string
  lineText: string
  range: [[number, number], [number, number]]
  leadingContextLines: string[]
  trailingContextLines: string[]
}

export interface RgTextMatchPayload {
  filePath: string
  matches: RgSubmatchResult[]
}

// ---------------------------------------------------------------------------
// Main → renderer event payloads
// ---------------------------------------------------------------------------

export interface RgMatchEvent {
  searchId: string
  payload: RgTextMatchPayload | string
}

export interface RgProgressEvent {
  searchId: string
  num: number
}

export interface RgDoneEvent {
  searchId: string
}

export interface RgErrorEvent {
  searchId: string
  error: string
}

export interface RgCancelledEvent {
  searchId: string
}

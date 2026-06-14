// Thin renderer wrapper over the main-process ripgrep IPC bridge.
// Returns a cancellable thenable with the same public shape as the legacy
// in-renderer searcher (so call sites in search.vue and quickOpen don't need
// to change).

import { deepClone } from '../util'
import type {
  RgMode,
  RgSearchOptions,
  RgTextMatchResult,
  RgMatchEvent,
  RgProgressEvent,
  RgDoneEvent,
  RgErrorEvent,
  RgCancelledEvent
} from '@shared/types/ripgrep'

export type RipgrepMode = RgMode

/** Per-mode didMatch payload: RgTextMatchResult for text, string (file path) for files. */
type MatchPayload<M extends RgMode> = M extends 'files' ? string : RgTextMatchResult

export interface RipgrepSearchOptions<M extends RgMode = 'text'> extends RgSearchOptions {
  didMatch?: (result: MatchPayload<M>) => void
  didSearchPaths?: (num: number) => void
}

export interface CancellableSearch extends Promise<void> {
  cancel: () => void
}

interface StartArgs<M extends RgMode = 'text'> {
  mode: M
  directories: string[]
  pattern: string
  options: RipgrepSearchOptions<M>
}

let nextId = 1
const genId = (): string => `rg-${Date.now()}-${nextId++}`

const startSearch = <M extends RgMode>({
  mode,
  directories,
  pattern,
  options
}: StartArgs<M>): CancellableSearch => {
  const searchId = genId()
  const didMatch = options.didMatch || ((): void => {})
  const didSearchPaths = options.didSearchPaths || ((): void => {})

  let offMatch: (() => void) | null = null
  let offProgress: (() => void) | null = null
  let offDone: (() => void) | null = null
  let offError: (() => void) | null = null
  let offCancelled: (() => void) | null = null
  let cancelled = false

  const cleanup = (): void => {
    if (offMatch) offMatch()
    if (offProgress) offProgress()
    if (offDone) offDone()
    if (offError) offError()
    if (offCancelled) offCancelled()
    offMatch = offProgress = offDone = offError = offCancelled = null
  }

  const promise = new Promise<void>((resolve, reject) => {
    offMatch = window.ripgrep.onMatch((event: RgMatchEvent) => {
      if (event.searchId !== searchId) return
      try {
        // The IPC payload is RgTextMatchResult | string — the generic M
        // narrows this at the call site, but at runtime both shapes pass
        // through unchanged so the cast is safe.
        didMatch(event.payload as MatchPayload<M>)
      } catch (err) {
        console.error(err)
      }
    })
    offProgress = window.ripgrep.onProgress((event: RgProgressEvent) => {
      if (event.searchId !== searchId) return
      try {
        didSearchPaths(event.num)
      } catch (err) {
        console.error(err)
      }
    })
    offDone = window.ripgrep.onDone((event: RgDoneEvent) => {
      if (event.searchId !== searchId) return
      cleanup()
      resolve()
    })
    offError = window.ripgrep.onError((event: RgErrorEvent) => {
      if (event.searchId !== searchId) return
      cleanup()
      reject(new Error(event.error || 'Ripgrep search failed'))
    })
    offCancelled = window.ripgrep.onCancelled((event: RgCancelledEvent) => {
      if (event.searchId !== searchId) return
      cleanup()
      resolve()
    })

    // Strip non-serializable callbacks before shipping options across IPC.
    // Pinia/Vue can hand us reactive Proxies that fail structured clone, so
    // do a JSON round-trip on the remaining options to get plain values.

    const { didMatch: _a, didSearchPaths: _b, ...rest } = options
    let serializable: RgSearchOptions
    try {
      serializable = deepClone(rest) as RgSearchOptions
    } catch {
      serializable = rest as RgSearchOptions
    }
    window.ripgrep
      .start({
        searchId,
        mode,
        directories,
        pattern,
        options: serializable
      })
      .catch((err) => {
        cleanup()
        reject(err)
      })
  }) as CancellableSearch

  promise.cancel = (): void => {
    if (cancelled) return
    cancelled = true
    window.ripgrep.cancel(searchId)
  }
  return promise
}

class RipgrepDirectorySearcher {
  rgPath: string

  constructor() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const marktext = (window as any).marktext
    this.rgPath = marktext?.paths?.ripgrepBinaryPath || window.rgPath || ''
  }

  search(
    directories: string[],
    pattern: string,
    options: RipgrepSearchOptions<'text'>
  ): CancellableSearch {
    return startSearch({ mode: 'text', directories, pattern, options })
  }
}

export default RipgrepDirectorySearcher

export class FileSearcher {
  search(
    directories: string[],
    _pattern: string,
    options: RipgrepSearchOptions<'files'>
  ): CancellableSearch {
    return startSearch({ mode: 'files', directories, pattern: '', options })
  }
}

import { ref, onBeforeUnmount } from 'vue'
import type { Ref } from 'vue'
import codeMirror, { setCursorAtFirstLine, setTextDirection } from '../../codeMirror'
import { wordCount as getWordCount } from '@muyajs/core'
import { adjustCursor } from '../../util'
import { oneDarkThemes, railscastsThemes } from '@/config'

// CodeMirror 5 ships no first-party types; the wrapper keeps the surface loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CMInstance = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CMCursor = any

interface MuyaIndexCursorLike {
  anchor: CMCursor
  focus: CMCursor
}

export interface UseCodeMirrorOptions {
  container: Ref<HTMLDivElement | null>
  theme: Ref<string>
  textDirection: Ref<string>
  initialMarkdown?: string
  initialMuyaIndexCursor?: unknown
}

export interface UseCodeMirrorReturn {
  editor: Ref<CMInstance>
  tabId: Ref<string | null>
  getMarkdownAndCursor: () => { cursor: { focus: CMCursor; anchor: CMCursor }; markdown: string }
  prepareTabSwitch: () => void
  setEditorValue: (markdown: string) => void
  handleFileChange: (payload: unknown) => void
  handleImageAction: (payload: unknown) => void
  handleInvalidateImageCache: () => void
  handleSelectAll: (sourceCodeEnabled: boolean) => void
  init: (id: string, currentTab: { scrollTop: number; blocks?: unknown; cursor?: unknown }) => void
  destroy: () => { cursor: { focus: CMCursor; anchor: CMCursor }; markdown: string } | null
}

const isValidMuyaIndexCursor = (cursor: unknown): cursor is MuyaIndexCursorLike => {
  const c = cursor as MuyaIndexCursorLike | null | undefined
  return !!(c && c.anchor && c.focus)
}

export function useCodeMirror(options: UseCodeMirrorOptions): UseCodeMirrorReturn {
  const { container, theme, textDirection, initialMarkdown, initialMuyaIndexCursor } = options

  const editor = ref<CMInstance>(null)
  const tabId = ref<string | null>(null)

  const getMarkdownAndCursor = (cm: CMInstance) => {
    let focus = cm.getCursor('head')
    let anchor = cm.getCursor('anchor')

    const markdown: string = cm.getValue()
    const convertToMuyaCursor = (cursor: CMCursor) => {
      const line = cm.getLine(cursor.line)
      const preLine = cm.getLine(cursor.line - 1)
      const nextLine = cm.getLine(cursor.line + 1)
      return adjustCursor(
        cursor,
        preLine,
        line,
        nextLine,
        (lineNumber: number) => cm.getLine(lineNumber),
        cm.lineCount()
      )
    }

    anchor = convertToMuyaCursor(anchor)
    focus = convertToMuyaCursor(focus)

    // Normalize: anchor is always before focus (Muya convention).
    if (anchor && focus && anchor.line > focus.line) {
      const tmp = focus
      focus = anchor
      anchor = tmp
    }
    return { cursor: { focus, anchor }, markdown }
  }

  const prepareTabSwitch = () => {
    if (tabId.value && editor.value) {
      const { cursor, markdown: newMarkdown } = getMarkdownAndCursor(editor.value)
      return { id: tabId.value, markdown: newMarkdown, muyaIndexCursor: cursor }
    }
    return null
  }

  const setEditorValue = (markdown: string) => {
    if (editor.value) editor.value.setValue(markdown)
  }

  const restoreScroll = (scrollTargets: Array<{ el: HTMLElement; top: number }>) => {
    for (const { el, top } of scrollTargets) el.scrollTop = top
  }

  interface FileChangePayloadLike {
    id: string
    markdown?: string
    muyaIndexCursor?: unknown
  }

  const handleFileChange = (payload: unknown) => {
    const { id, markdown: newMarkdown, muyaIndexCursor } = payload as FileChangePayloadLike
    if (!editor.value) return

    const isSameTabReload = tabId.value === id
    const scrollTargets: Array<{ el: HTMLElement; top: number }> = []

    if (isSameTabReload) {
      const seen = new Set<HTMLElement>()
      const consider = (el: HTMLElement | null | undefined) => {
        if (el && !seen.has(el)) {
          seen.add(el)
          scrollTargets.push({ el, top: el.scrollTop })
        }
      }
      consider(container.value)
      consider(editor.value.getScrollerElement?.() as HTMLElement | null | undefined)
      let node: HTMLElement | null = container.value?.parentElement ?? null
      while (node && node !== document.body) {
        const overflowY = window.getComputedStyle(node).overflowY
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight
        ) {
          consider(node)
          break
        }
        node = node.parentElement
      }
    } else {
      tabId.value = id
    }

    if (typeof newMarkdown === 'string') {
      editor.value.setValue(newMarkdown)
    }

    if (isValidMuyaIndexCursor(muyaIndexCursor)) {
      const { anchor, focus } = muyaIndexCursor
      editor.value.setSelection(anchor, focus, { scroll: true })
    } else if (scrollTargets.length) {
      restoreScroll(scrollTargets)
      queueMicrotask(() => restoreScroll(scrollTargets))
      requestAnimationFrame(() => restoreScroll(scrollTargets))
    } else {
      setCursorAtFirstLine(editor.value)
    }

    return !isSameTabReload ? { id, newMarkdown, muyaIndexCursor } : null
  }

  const handleInvalidateImageCache = () => {
    if (editor.value) editor.value.invalidateImageCache()
  }

  const handleSelectAll = (sourceCodeEnabled: boolean) => {
    if (!sourceCodeEnabled) return

    if (editor.value && editor.value.hasFocus()) {
      editor.value.execCommand('selectAll')
    } else {
      const activeElement = document.activeElement as HTMLElement | null
      const nodeName = activeElement?.nodeName
      if (nodeName === 'INPUT' || nodeName === 'TEXTAREA') {
        const selectable = activeElement as HTMLInputElement | HTMLTextAreaElement | null
        if (selectable && typeof selectable.select === 'function') {
          selectable.select()
        }
      }
    }
  }

  interface ImageActionPayload {
    id: string
    result: string
    alt: string
  }

  const handleImageAction = (payload: unknown) => {
    if (!editor.value) return
    const { id, result, alt } = payload as ImageActionPayload
    const value: string = editor.value.getValue()
    const focus = editor.value.getCursor('focus')
    const anchor = editor.value.getCursor('anchor')
    const lines: string[] = value.split('\n')
    const index = lines.findIndex((line: string) => line.indexOf(id) > 0)

    if (index > -1) {
      const oldLine = lines[index]
      lines[index] = oldLine.replace(new RegExp(`!\\[${id}\\]\\(.*\\)`), `![${alt}](${result})`)
      const newValue = lines.join('\n')
      editor.value.setValue(newValue)
      const match = /(!\[.*\]\(.*\))/.exec(oldLine)
      if (!match) return
      const range = { start: match.index, end: match.index + match[1].length }
      const delta = alt.length + result.length + 5 - match[1].length

      const adjustPointer = (pointer: CMCursor) => {
        if (!pointer || pointer.line !== index) return
        if (pointer.ch <= range.start) {
          // unchanged
        } else if (pointer.ch < range.end) {
          pointer.ch = range.start + alt.length + result.length + 5
        } else {
          pointer.ch += delta
        }
      }

      adjustPointer(focus)
      adjustPointer(anchor)
      if (focus && anchor) {
        editor.value.setSelection(anchor, focus, { scroll: true })
      } else {
        setCursorAtFirstLine(editor.value)
      }
    }
  }

  const setupChangeListener = (onContentChange: (data: {
    id: string
    markdown: string
    wordCount: ReturnType<typeof getWordCount>
    muyaIndexCursor: { focus: CMCursor; anchor: CMCursor }
  }) => void) => {
    if (!editor.value) return
    editor.value.on('cursorActivity', (cm: CMInstance) => {
      if (!tabId.value) return
      const { cursor, markdown: newMarkdown } = getMarkdownAndCursor(cm)
      onContentChange({
        id: tabId.value,
        markdown: newMarkdown,
        wordCount: getWordCount(newMarkdown),
        muyaIndexCursor: cursor
      })
    })
  }

  const init = (id: string, currentTab: { scrollTop: number; blocks?: unknown; cursor?: unknown }) => {
    currentTab.scrollTop = 0
    currentTab.blocks = undefined
    currentTab.cursor = undefined

    const codeMirrorConfig: Record<string, unknown> = {
      value: initialMarkdown,
      lineNumbers: true,
      autofocus: true,
      lineWrapping: true,
      styleActiveLine: true,
      direction: textDirection.value,
      viewportMargin: Infinity,
      lineNumberFormatter(line: number) {
        return line % 10 === 0 || line === 1 ? line : ''
      }
    }

    if (railscastsThemes.includes(theme.value)) {
      codeMirrorConfig.theme = 'railscasts'
    } else if (oneDarkThemes.includes(theme.value)) {
      codeMirrorConfig.theme = 'one-dark'
    }

    const instance = codeMirror(container.value, codeMirrorConfig)
    instance.setOption('mode', 'markdown-math')

    instance.on('contextmenu', (_cm: CMInstance, event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    })

    if (isValidMuyaIndexCursor(initialMuyaIndexCursor)) {
      const { anchor, focus } = initialMuyaIndexCursor
      instance.setSelection(anchor, focus, { scroll: true })
    } else {
      setCursorAtFirstLine(instance)
    }

    editor.value = instance
    tabId.value = id

    return setupChangeListener
  }

  const destroy = () => {
    if (!editor.value) return null
    const { cursor, markdown: newMarkdown } = getMarkdownAndCursor(editor.value)
    return { cursor, markdown: newMarkdown }
  }

  return {
    editor,
    tabId,
    getMarkdownAndCursor,
    prepareTabSwitch,
    setEditorValue,
    handleFileChange,
    handleImageAction,
    handleInvalidateImageCache,
    handleSelectAll,
    init,
    destroy
  }
}

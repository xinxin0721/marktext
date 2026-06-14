import { shallowRef, watch, onMounted } from 'vue'
import type { Ref, ShallowRef } from 'vue'
import codeMirror, { setCursorAtFirstLine, setTextDirection } from '../../codeMirror'
import { adjustCursor } from '../../util'
import { oneDarkThemes, railscastsThemes } from '@/config'

// CodeMirror 5 ships no first-party types; the wrapper in src/renderer/src/
// codeMirror/index.ts also keeps the surface intentionally loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CMInstance = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CMCursor = any

export interface MuyaIndexCursorLike {
  anchor: CMCursor
  focus: CMCursor
}

export type GetMarkdownAndCursorFn = (cm: CMInstance) => {
  cursor: { focus: CMCursor; anchor: CMCursor }
  markdown: string
}

export function isValidMuyaIndexCursor(cursor: unknown): cursor is MuyaIndexCursorLike {
  const c = cursor as MuyaIndexCursorLike | null | undefined
  return !!(c && c.anchor && c.focus)
}

export const getMarkdownAndCursor: GetMarkdownAndCursorFn = (cm) => {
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

  // Normalize so that anchor is always before focus because
  // this is the expected behavior in Muya.
  if (anchor && focus && anchor.line > focus.line) {
    const tmpCursor = focus
    focus = anchor
    anchor = tmpCursor
  }
  return { cursor: { focus, anchor }, markdown }
}

export function useCodeMirror(
  containerRef: Ref<HTMLDivElement | null>,
  props: { markdown?: string; muyaIndexCursor?: unknown; textDirection: string },
  theme: Ref<string>
): {
    editor: ShallowRef<CMInstance>
    getMarkdownAndCursor: GetMarkdownAndCursorFn
  } {
  const editor = shallowRef<CMInstance>(null)

  watch(
    () => props.textDirection,
    (value, oldValue) => {
      if (value !== oldValue && editor.value) {
        setTextDirection(editor.value, value)
      }
    }
  )

  onMounted(() => {
    const { markdown, muyaIndexCursor, textDirection } = props
    const container = containerRef.value
    const codeMirrorConfig: Record<string, unknown> = {
      value: markdown,
      lineNumbers: true,
      autofocus: true,
      lineWrapping: true,
      styleActiveLine: true,
      direction: textDirection,
      viewportMargin: Infinity,
      lineNumberFormatter(line: number) {
        if (line % 10 === 0 || line === 1) {
          return line
        } else {
          return ''
        }
      }
    }

    if (railscastsThemes.includes(theme.value)) {
      codeMirrorConfig.theme = 'railscasts'
    } else if (oneDarkThemes.includes(theme.value)) {
      codeMirrorConfig.theme = 'one-dark'
    }

    // For some reason, code mirror does not seem to play well with Vue's refs if we reference editor.value directly.
    // See https://github.com/codemirror/codemirror5/issues/6886 - hence, we need to use a local variable first.
    const codeMirrorInstance = codeMirror(container, codeMirrorConfig)

    // `markdown-math` wraps the standard Markdown mode and delegates `$...$` and
    // `$$...$$` spans to stex so subscript underscores in math do not flip the
    // outer mode into emphasis. See src/renderer/src/codeMirror/markdownMathMode.js.
    codeMirrorInstance.setOption('mode', 'markdown-math')

    codeMirrorInstance.on('contextmenu', (_cm: CMInstance, event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    })

    if (isValidMuyaIndexCursor(muyaIndexCursor)) {
      const { anchor, focus } = muyaIndexCursor
      codeMirrorInstance.setSelection(anchor, focus, { scroll: true })
    } else {
      setCursorAtFirstLine(codeMirrorInstance)
    }

    editor.value = codeMirrorInstance
  })

  return { editor, getMarkdownAndCursor }
}

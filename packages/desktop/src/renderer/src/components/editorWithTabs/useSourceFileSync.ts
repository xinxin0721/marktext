import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import type { Ref, ShallowRef } from 'vue'
import { wordCount as getWordCount } from '@muyajs/core'
import { setCursorAtFirstLine } from '../../codeMirror'
import bus from '../../bus'
import type { FileWordCount } from '@shared/types/files'
import { isValidMuyaIndexCursor } from './useCodeMirror'
import type { CMInstance, CMCursor, GetMarkdownAndCursorFn } from './useCodeMirror'

interface FileChangePayloadLike {
  id: string
  markdown?: string
  muyaIndexCursor?: unknown
}

interface ImageActionPayload {
  id: string
  result: string
  alt: string
}

interface TabLike {
  id: string
  scrollTop: number
  blocks?: unknown
  cursor: unknown
}

interface EditorStoreLike {
  LISTEN_FOR_CONTENT_CHANGE(payload: {
    id: string
    markdown: string
    wordCount?: FileWordCount
    muyaIndexCursor?: { focus: CMCursor; anchor: CMCursor }
  }): void
}

export function useSourceFileSync(
  editor: ShallowRef<CMInstance>,
  containerRef: Ref<HTMLDivElement | null>,
  getMarkdownAndCursor: GetMarkdownAndCursorFn,
  editorStore: EditorStoreLike,
  currentTab: Ref<TabLike | null>,
  sourceCode: Ref<boolean>
): void {
  const commitTimer = ref<ReturnType<typeof setTimeout> | null>(null)
  const viewDestroyed = ref(false)
  const tabId = ref<string | null>(null)

  /**
   * Write the OLD content of the editor before switching to another tab.
   */
  const prepareTabSwitch = () => {
    if (commitTimer.value) clearTimeout(commitTimer.value)
    if (tabId.value) {
      const { cursor, markdown: newMarkdown } = getMarkdownAndCursor(editor.value)
      editorStore.LISTEN_FOR_CONTENT_CHANGE({
        id: tabId.value,
        markdown: newMarkdown,
        muyaIndexCursor: cursor
      })
      tabId.value = null
    }
  }

  const handleFileChange = (payload: unknown) => {
    const { id, markdown: newMarkdown, muyaIndexCursor } = payload as FileChangePayloadLike
    if (!editor.value) return

    // On same-tab reload (external file change), preserve scroll across
    // setValue. Snapshot every plausible scroll element (the outer
    // .source-code div, CodeMirror's own scroller, and the nearest scrollable
    // ancestor) and restore each, since which one is actually active depends
    // on CodeMirror's height:auto + outer overflow:auto interplay. Re-apply
    // on nextTick and the next animation frame to outlast layout side-effects
    // from sibling handlers: muya editor.vue also listens for file-changed.
    // A cross-tab switch must instead commit the outgoing tab's state; the
    // fresh markdown from disk would otherwise overwrite uncommitted edits.
    const isSameTabReload = tabId.value && tabId.value === id
    const scrollTargets: Array<{ el: HTMLElement; top: number }> = []
    if (isSameTabReload) {
      const seen = new Set<HTMLElement>()
      const consider = (el: HTMLElement | null | undefined) => {
        if (el && !seen.has(el)) {
          seen.add(el)
          scrollTargets.push({ el, top: el.scrollTop })
        }
      }
      consider(containerRef.value)
      consider(editor.value.getScrollerElement?.() as HTMLElement | null | undefined)
      let node: HTMLElement | null = containerRef.value?.parentElement ?? null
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
      prepareTabSwitch()
      tabId.value = id
    }

    if (typeof newMarkdown === 'string') {
      editor.value.setValue(newMarkdown)
    }

    if (isValidMuyaIndexCursor(muyaIndexCursor)) {
      const { anchor, focus } = muyaIndexCursor
      editor.value.setSelection(anchor, focus, { scroll: true }) // Scroll the focus into view.
    } else if (scrollTargets.length) {
      const restoreScroll = () => {
        for (const { el, top } of scrollTargets) el.scrollTop = top
      }
      restoreScroll()
      nextTick(restoreScroll)
      requestAnimationFrame(restoreScroll)
    } else {
      setCursorAtFirstLine(editor.value)
    }
  }

  const handleInvalidateImageCache = () => {
    if (editor.value) {
      editor.value.invalidateImageCache()
    }
  }

  const handleSelectAll = () => {
    if (!sourceCode.value) {
      return
    }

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

  const handleImageAction = (payload: unknown) => {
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
      if (!match) {
        // t('editor.sourceCode.imageStructureDeletedComment')
        return
      }
      const range = {
        start: match.index,
        end: match.index + match[1].length
      }
      const delta = alt.length + result.length + 5 - match[1].length

      const adjustPointer = (pointer: CMCursor) => {
        if (!pointer) {
          return
        }
        if (pointer.line !== index) {
          return
        }
        if (pointer.ch <= range.start) {
          // do nothing.
        } else if (pointer.ch > range.start && pointer.ch < range.end) {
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

  const saveContent = (cm: CMInstance) => {
    const { cursor, markdown: newMarkdown } = getMarkdownAndCursor(cm)
    // Attention: the cursor may be `{focus: null, anchor: null}` when press `backspace`
    const wordCount = getWordCount(newMarkdown)
    // See "beforeDestroy" note
    if (!viewDestroyed.value) {
      if (tabId.value) {
        editorStore.LISTEN_FOR_CONTENT_CHANGE({
          id: tabId.value,
          markdown: newMarkdown,
          wordCount,
          muyaIndexCursor: cursor
        })
      } else {
        // This may occur during tab switching but should not occur otherwise.
        console.warn('LISTEN_FOR_CONTENT_CHANGE: Cannot commit changes because not tab id was set!')
      }
    }
  }

  const listenChange = () => {
    editor.value.on('cursorActivity', (cm: CMInstance) => {
      saveContent(cm)
    })
  }

  onMounted(() => {
    if (!currentTab.value) return
    const { id } = currentTab.value
    // reset currentTab scrollTop position because the codeMirror scroll position is completely different from the muya scroll position
    // reset blocks as well because the blocks are only valid in muya
    // reset cursor because this is a direct "key-cursor", not a muyaIndexCursor, which is {focus: number, anchor: number}
    currentTab.value.scrollTop = 0
    currentTab.value.blocks = undefined
    currentTab.value.cursor = undefined

    bus.on('file-loaded', handleFileChange)
    bus.on('invalidate-image-cache', handleInvalidateImageCache)
    bus.on('file-changed', handleFileChange)
    bus.on('selectAll', handleSelectAll)
    bus.on('image-action', handleImageAction)

    tabId.value = id
    listenChange()
  })

  onBeforeUnmount(() => {
    viewDestroyed.value = true
    if (commitTimer.value) clearTimeout(commitTimer.value)

    bus.off('file-loaded', handleFileChange)
    bus.off('invalidate-image-cache', handleInvalidateImageCache)
    bus.off('file-changed', handleFileChange)
    bus.off('selectAll', handleSelectAll)
    bus.off('image-action', handleImageAction)

    const { cursor, markdown: newMarkdown } = getMarkdownAndCursor(editor.value)
    bus.emit('file-changed', {
      id: tabId.value,
      markdown: newMarkdown,
      muyaIndexCursor: cursor,
      renderCursor: true
    })
  })
}

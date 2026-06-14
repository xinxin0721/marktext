<template>
  <div
    ref="sourceCodeContainer"
    class="source-code"
  />
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useEditorStore } from '@/store/editor'
import { usePreferencesStore } from '@/store/preferences'
import { storeToRefs } from 'pinia'
import { setTextDirection } from '../../codeMirror'
import bus from '../../bus'
import { useCodeMirror } from './useCodeMirror'

const props = defineProps<{
  markdown?: string
  muyaIndexCursor?: unknown
  textDirection: string
}>()

const editorStore = useEditorStore()
const preferencesStore = usePreferencesStore()

const sourceCodeContainer = ref<HTMLDivElement | null>(null)

const { theme, sourceCode } = storeToRefs(preferencesStore)
const { currentFile: currentTab } = storeToRefs(editorStore)

const cm = useCodeMirror({
  container: sourceCodeContainer,
  theme,
  textDirection: ref(props.textDirection),
  initialMarkdown: props.markdown,
  initialMuyaIndexCursor: props.muyaIndexCursor
})

watch(
  () => props.textDirection,
  (value, oldValue) => {
    if (value !== oldValue && cm.editor.value) {
      setTextDirection(cm.editor.value, value)
    }
  }
)

// Stable handler references so bus.off can unsubscribe correctly.
const onFileChange = (payload: unknown) => {
  // Cross-tab switch: commit outgoing tab state before loading new content.
  const commitData = cm.tabId.value ? cm.prepareTabSwitch() : null
  if (commitData) {
    editorStore.LISTEN_FOR_CONTENT_CHANGE(commitData)
  }
  cm.handleFileChange(payload)
}

const onSelectAll = () => cm.handleSelectAll(sourceCode.value)

bus.on('file-loaded', onFileChange)
bus.on('file-changed', onFileChange)
bus.on('invalidate-image-cache', cm.handleInvalidateImageCache)
bus.on('selectAll', onSelectAll)
bus.on('image-action', cm.handleImageAction)

onMounted(() => {
  if (!currentTab.value) return
  const { id } = currentTab.value

  const setupChangeListener = cm.init(id, currentTab.value)
  if (setupChangeListener) {
    setupChangeListener((data) => {
      editorStore.LISTEN_FOR_CONTENT_CHANGE(data)
    })
  }
})

onBeforeUnmount(() => {
  bus.off('file-loaded', onFileChange)
  bus.off('file-changed', onFileChange)
  bus.off('invalidate-image-cache', cm.handleInvalidateImageCache)
  bus.off('selectAll', onSelectAll)
  bus.off('image-action', cm.handleImageAction)

  const finalState = cm.destroy()
  if (finalState) {
    bus.emit('file-changed', {
      id: cm.tabId.value,
      markdown: finalState.markdown,
      muyaIndexCursor: finalState.cursor,
      renderCursor: true
    })
  }
})
</script>

<style>
.source-code {
  height: calc(100vh - var(--titleBarHeight));
  box-sizing: border-box;
  overflow: auto;
}
.source-code .CodeMirror {
  height: auto;
  margin: 50px auto;
  max-width: var(--editorAreaWidth);
  background: transparent;
}
.source-code .CodeMirror-gutters {
  border-right: none;
}
.source-code .CodeMirror-activeline-background,
.source-code .CodeMirror-activeline-gutter {
  background: var(--floatHoverColor);
}
</style>

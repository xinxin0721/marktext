/**
 * Pure helper consumed by sourceCode.vue to replace an image upload
 * placeholder (`![id](…)`) with the final `![alt](result)` text.
 *
 * The `id` is treated as a **literal** string — regex meta-characters are
 * escaped so that ids containing `.`, `[`, `+`, etc. match exactly.
 */

export interface ImageReplaceResult {
  newValue: string
  lineIndex: number
  /** Character range of the old image syntax on the matched line. */
  oldRange: { start: number; end: number }
  /** Character delta caused by the replacement. */
  delta: number
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function replaceImagePlaceholder(
  value: string,
  id: string,
  alt: string,
  result: string,
): ImageReplaceResult | null {
  const lines = value.split('\n')
  const lineIndex = lines.findIndex((line) => line.indexOf(id) > 0)
  if (lineIndex < 0) return null

  const oldLine = lines[lineIndex]
  const escapedId = escapeRegExp(id)
  lines[lineIndex] = oldLine.replace(
    new RegExp(`!\\[${escapedId}\\]\\(.*\\)`),
    `![${alt}](${result})`,
  )

  const match = /(!\[.*\]\(.*\))/.exec(oldLine)
  if (!match) return null

  const oldRange = {
    start: match.index,
    end: match.index + match[1].length,
  }
  const delta = alt.length + result.length + 5 - match[1].length

  return { newValue: lines.join('\n'), lineIndex, oldRange, delta }
}

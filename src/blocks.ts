// Keep empty lines inside code while splitting prose into paragraphs.
// Triple-tilde fences are used by the native article extractor.
export type ArticleBlock = { type: 'paragraph' | 'heading' | 'code'; text: string }
export function articleBlocks(input: string): ArticleBlock[] {
  const result: ArticleBlock[] = []
  let lines: string[] = []
  let code = false
  function flush() {
    if (!lines.length) return
    const text = lines.join('\n')
    const heading = !code && text.startsWith('## ')
    result.push({
      type: code ? 'code' : heading ? 'heading' : 'paragraph',
      text: heading ? text.slice(3) : text,
    })
    lines = []
  }
  for (const line of input.split(/\r?\n/)) {
    if (line === '~~~') {
      flush()
      code = !code
      continue
    }
    if (!line && !code) {
      flush()
      continue
    }
    lines.push(line)
  }
  flush()
  return result
}

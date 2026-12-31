import type { Row } from './model'

export function coverPath(doc: Pick<Row, 'url' | 'id'>, artwork: 'lake' | 'score') {
  const heroSeed = doc.url.includes('open-source-codex-orchestration-symphony')
    ? 0
    : doc.url.includes('anthropic.com/')
      ? 1
      : doc.url.includes('cursor.com/')
        ? 4
        : doc.url.includes('cloud.google.com/')
          ? 2
          : (doc.id * 3 + 1) % 5
  return './covers/' + artwork + '-' + (artwork === 'lake' ? heroSeed % 3 : heroSeed) + '.webp'
}

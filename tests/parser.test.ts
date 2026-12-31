import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scan, fromSavory, canonical, isGitHubReference, captureLinks } from '../src/parsing.ts'
import { articleBlocks } from '../src/blocks.ts'

test('GitHub project references are opt-in, without hiding engineering articles or Pages', () => {
  const repo = 'https://github.com/openai/symphony'
  const refs = scan(
    [
      '[仓库](' + repo + ')',
      '[规范][1]',
      '[1]: ' + repo + '/blob/main/SPEC.md',
      repo + '?utm_source=chat',
      'https://raw.githubusercontent.com/openai/symphony/main/SPEC.md',
      'https://gist.github.com/reader/12',
      'https://github.blog/engineering/sample',
      'https://docs.github.com/en/get-started',
      'https://openai.github.io/symphony/',
      'https://example.org/github.com',
    ].join('\n'),
    [{ url: repo + '/blob/main/WORKFLOW.md', title: 'WORKFLOW' }],
  )
  const { reading, skipped } = captureLinks(refs)
  assert.equal(skipped, 5)
  assert.equal(refs.length, 9)
  assert.deepEqual(
    reading.map((r) => new URL(r.url).hostname),
    ['github.blog', 'docs.github.com', 'openai.github.io', 'example.org'],
  )
  for (const host of ['www.github.com', 'GITHUB.com', 'codeload.github.com', 'objects.githubusercontent.com']) {
    assert.ok(isGitHubReference('https://' + host + '/a/b'))
  }
  for (const host of ['notgithub.com', 'github.com.example.org', 'notgithubusercontent.com']) {
    assert.ok(!isGitHubReference('https://' + host + '/github.com'))
  }
})

test('generic link labels still request titles, real titles take precedence', () => {
  const [p] = scan('[X 原帖](https://x.com/u/status/1987654321098765432)')
  assert.equal(p.autoTitle, true)
  const [r] = scan('[来源](https://example.org)\n[实测报告](https://example.org)')
  assert.equal(r.title, '实测报告')
  assert.equal(r.autoTitle, false)
})
test('blank lines in code survive display and export', () => {
  assert.deepEqual(articleBlocks('## 标题\n\n~~~\na\n\n b\n~~~\n\n结束'), [
    { type: 'heading', text: '标题' },
    { type: 'code', text: 'a\n\n b' },
    { type: 'paragraph', text: '结束' },
  ])
})

test('mixed chat, citation definitions, repeated X and arXiv versions', () => {
  const a = scan(
    '读 [示例](https://e.org/test_(one)?utm_source=x)。\n[编排][1]\n[1]: https://e.org/b\nhttps://x.com/U/status/1234567890123456789?s=20 https://twitter.com/U/status/1234567890123456789\narXiv:2310.12345v2 和 https://arxiv.org/pdf/2310.12345.pdf\nDOI: 10.1002/abc.123',
  )
  assert.equal(a.length, 5)
  assert.equal(a.find((x) => x.title === '示例')?.url, 'https://e.org/test_(one)')
  assert.equal(a.find((x) => x.title === '编排')?.url, 'https://e.org/b')
  assert.equal(a.filter((x) => x.kind === 'paper').length, 2)
  assert.equal(a.filter((x) => x.kind === 'post').length, 1)
})
test('reject local paths, local hosts, scripts and X profiles', () => {
  assert.equal(
    scan(
      'C:\\data\\x.md file:///tmp/a https://x.com/a javascript:void(0) http://localhost:8000 http://127.0.0.1/test',
    ).length,
    0,
  )
  assert(!canonical('https://uat:p@foo.com'))
})
test('keep selected rich text over bare url and preserve meaningful query parameters', () => {
  const x = scan('https://e.org/path?page=3&utm_source=abc https://e.org/path?page=4', [
    { title: '已知题名', url: 'https://e.org/path?page=3' },
  ])
  assert.equal(x.length, 2)
  assert.equal(x[0].title, '已知题名')
})
test('Savory-style nested export does not round long numeric IDs', () => {
  const rows = fromSavory(
    '{"bookmarks":[{"tweetId":1987654321098765432,"user":{"screen_name":"a"},"text":"正文"}]}',
  )
  assert.equal(rows[0].url, 'https://x.com/a/status/1987654321098765432')
  assert.equal(rows[0].body, '正文')
})
test('verified publisher redirects fold the two Anthropic links without discarding a section anchor', () => {
  const docs = scan(
    'https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents?utm_source=mail#code\nhttps://www.anthropic.com/research/effective-harnesses-for-long-running-agents',
  )
  assert.equal(docs.length, 1)
  assert.equal(
    docs[0].url,
    'https://www.anthropic.com/research/effective-harnesses-for-long-running-agents#code',
  )
})

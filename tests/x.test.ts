import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { canonical, scan } from '../src/parsing.ts'
import '../extension/shared.js'

const x = (globalThis as any).GlossCaseX

test('extension and host use the same pinned ID and grant access only to X pages', () => {
  const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'))
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.version, JSON.parse(readFileSync('package.json', 'utf8')).version)
  const id = createHash('sha256')
    .update(Buffer.from(manifest.key, 'base64'))
    .digest('hex')
    .slice(0, 32)
    .split('')
    .map((n) => String.fromCharCode(97 + parseInt(n, 16)))
    .join('')
  assert.ok(readFileSync('crates/library/src/browser.rs', 'utf8').includes('chrome-extension://' + id + '/'))
  assert.deepEqual(new Set(manifest.permissions), new Set(['nativeMessaging', 'activeTab', 'storage']))
  assert.equal(manifest.externally_connectable, undefined)
  assert.equal(manifest.host_permissions, undefined)
  assert.equal(manifest.incognito, 'not_allowed')
  assert.equal(manifest.content_scripts.length, 1)
  for (const match of manifest.content_scripts[0].matches) {
    assert.match(match, /^https:\/\/(?:(?:www|mobile)\.)?(?:twitter|x)\.com\/\*$/)
    assert.ok(x.isX(match))
  }
  assert.ok(readFileSync('public/mark.png').equals(readFileSync('extension/mark.png')))
})
test('one 64-bit post is one queue entry across share, analytics and profile variants', () => {
  const id = '2123456789012345678'
  for (const raw of [
    'https://x.com/author/status/' + id + '?s=20#detail',
    'https://x.com/i/web/status/' + id,
    'https://twitter.com/author/statuses/' + id + '/photo/1',
    'https://mobile.x.com/author/status/' + id + '/video/3',
    'https://www.x.com/author/status/' + id + '/analytics',
    'https://x.com/author/status/' + id + '/article',
  ]) {
    const link = x.permalink(raw)
    assert.ok(link, raw)
    assert.equal(link.key, 'x:' + id)
    assert.equal(link.key, canonical(raw)?.key)
    assert.match(link.url, /^https:\/\/x\.com\/(?:author|i)\/status\/2123456789012345678$/)
  }
})
test('direct X articles are eligible for both the extension and manual paste', () => {
  const links = [
    'https://x.com/i/article/1234567890123456789',
    'https://x.com/i/articles/1234567890123456789?foo=1',
    'https://x.com/author/article/1234567890123456789',
  ]
  for (const raw of links) {
    const item = x.permalink(raw)
    assert.equal(item.key, canonical(raw)?.key)
    assert.equal(canonical(raw)?.kind, 'article')
    assert.equal(item.article, true)
  }
  assert.equal(scan(links.join('\n')).length, 1)
})
test('the extension accepts no unrelated links, credentials, profiles or invalid IDs', () => {
  for (const raw of [
    'https://x.com/home',
    'https://x.com/i/bookmarks',
    'https://x.com/alice',
    'https://x.com/messages/123',
    'https://x.com.evil.org/u/status/42',
    'https://example.org/a/status/42',
    'https://www.x.com:81/name/status/42',
    'https://github.com/abc/1234',
    'http://x.com/author/status/1',
    'https://alice@x.com/author/status/1',
    'https://x.com/author/status/1a',
    'https://x.com/author/status/3/other',
    'https://x.com/i/article/abc',
    'https://x.com/author/status/123456789012345678901234567890',
    undefined,
  ]) {
    assert.equal(x.permalink(raw), null, raw)
  }
})
test('one visible article is sent as text, without a folder, star, cookies or nested saves', () => {
  const body = '问题与答案\n\nhttps://github.com/example/repo\nhttps://example.org/inner'
  const item = x.normalize({
    via: 'bookmark',
    url: 'https://x.com/alice/status/42?ref=test',
    author: 'alice',
    title: '  从   何开始  ',
    body,
    folder: 'unsafe',
    op: 'get',
    star: true,
    cookie: 'fake',
    article: true,
  })
  assert.deepEqual(item, {
    v: 1,
    op: 'capture',
    via: 'bookmark',
    url: 'https://x.com/alice/status/42',
    author: 'alice',
    title: '从 何开始',
    summary: body.replace(/\s+/g, ' '),
    body,
    article: true,
  })
  assert.deepEqual(x.normalize(item), item)
  assert.equal(x.normalize({ ...item, body: '字'.repeat(50001) }).body, '')
  assert.equal(x.normalize({ ...item, via: 'background' }), null)
})

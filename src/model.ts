export type Kind = 'article' | 'post' | 'paper' | 'chat'
export type Stage = 'later' | 'reading' | 'done'
export type CaptureMode = 'links' | 'article' | 'chat'
export type Destination = 'queue' | 'library'
export type View =
  | 'queue'
  | 'all'
  | 'star'
  | 'done'
  | 'notes'
  | 'updates'
  | 'digest'
  | 'preview'
  | 'feed'
  | 'folder'
  | 'search'
  | 'trash'
export type Entry = {
  url: string
  title: string
  kind?: Kind
  subtitle?: string
  site?: string
  folder?: string
  summary?: string
  body?: string
  prompt?: string
  autoTitle?: boolean
}
export type Row = Required<Pick<Entry, 'url' | 'title' | 'subtitle' | 'site' | 'folder'>> & {
  id: number
  kind: Kind
  stage: Stage
  queued: boolean
  star: boolean
  progress: number
  created: number
  saved: number | null
  updated: number
  notesCount: number
  bodyLength: number
  hidden: boolean
  reason?: string
  published?: number
}
export type Note = { id?: number; quote: string; discussion: string; content: string; updated?: number }
export type Doc = Row & { body: string; summary: string; prompt: string; notes: Note[]; origins: string[] }
export type Source = { url: string; name: string; group?: string }
export type Feed = Source & { id: number; checked: number | null; count: number; failure: string | null }
export type FolderPreview = Pick<Row, 'folder' | 'id' | 'title' | 'site' | 'url' | 'kind'> & {
  saved: number
  excerpt: string
}
export type Boot = {
  counts: Record<string, number>
  folders: { name: string; count: number; tone: number }[]
  feeds: Feed[]
  seeded: boolean
  topic: string
  trash: number
}
export type Listing = { items: Row[]; total: number }
export type Query = {
  view: View
  sort: 'new' | 'old' | 'title' | 'edited'
  kind: Kind | ''
  folder: string
  feed: number
  search: string
  matched: boolean
}
export type AddResult = {
  ids: number[]
  queued: number[]
  enqueued: number
  archived: number
  pending: number[]
  added: number
  duplicates: number
  invalid: number
}
export type Flash = (message: string) => void
export const labels: Record<View, string> = {
  queue: '待读清单',
  star: '已加星标',
  done: '已读归档',
  notes: '共读笔记',
  all: '全部内容',
  folder: '文件夹',
  feed: '订阅源',
  updates: '订阅更新',
  digest: '今日精选',
  preview: '往期试排',
  search: '搜索结果',
  trash: '回收站',
}
export const kinds: Record<Kind, string> = { article: '文章', paper: '论文', post: '帖子', chat: '对话' }
export const DEFAULT: Query = {
  view: 'queue',
  sort: 'new',
  kind: '',
  folder: '',
  feed: 0,
  search: '',
  matched: false,
}
export const prettyDate = (t: number) =>
  new Date(t * 1000).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })

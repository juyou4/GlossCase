import { useMemo, useState, useRef, useEffect } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronRight,
  CircleAlert,
  Plus,
  RefreshCw,
  Rss,
  Search,
  X,
} from 'lucide-react'
import sourcesXml from './data/sources.opml?raw'
import { Brand, Empty, FieldCheck, fileText, Modal } from './Common'
import { run, exportSources, reason } from './bridge'
import { brand, canonical, parseOpml } from './parsing'
import { Tabs, MotionIcon } from './motion/Motion'
import type { Boot, Feed, Flash, Source } from './model'

type Props = {
  boot: Boot
  close: () => void
  open: (id: number) => void
  reload: () => Promise<void>
  refresh: (ids: number[]) => Promise<void>
  active: Set<number>
  flash: Flash
  initial?: boolean | File
}
export function Sources({ boot, close, open, reload, refresh, active, flash, initial }: Props) {
  const { feeds } = boot
  const [tab, setTab] = useState<'mine' | 'add'>(feeds.length && !initial ? 'mine' : 'add')
  const [custom, setCustom] = useState<Source[] | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [manual, setManual] = useState('')
  const [find, setFind] = useState('')
  const [error, setError] = useState('')
  const [remove, setRemove] = useState(0)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (initial instanceof File) void read(initial)
  }, [initial])
  const featured = useMemo(() => parseOpml(sourcesXml), [])
  const available = useMemo(
    () => (custom || featured).filter((s) => !feeds.some((f) => f.url === s.url)),
    [custom, featured, feeds],
  )
  const visible = available.filter((f) =>
    (f.name + ' ' + f.url + ' ' + f.group).toLowerCase().includes(find.toLowerCase()),
  )
  async function read(f: File) {
    try {
      const list = parseOpml(await fileText(f))
      if (!list.length) throw Error('没有找到有效的订阅地址')
      setCustom(list)
      setFind('')
      setChecked(new Set())
      setError('')
    } catch (e) {
      setError(reason(e))
    }
  }
  async function add() {
    const urls = available.filter((s) => checked.has(s.url))
    if (manual.trim()) {
      if (!canonical(manual.trim())) {
        setError('请填写完整的 RSS 或 Atom 网址')
        return
      }
      urls.unshift({ url: manual.trim(), name: brand(manual.trim()) })
    }
    if (!urls.length || busy) return
    setBusy(true)
    setError('')
    try {
      const r = await run<{ ids: number[]; invalid: number }>('subscribe', { feeds: urls })
      await reload()
      if (!r.ids.length) throw Error('没有新增来源，请检查地址或重复订阅')
      setTab('mine')
      setChecked(new Set())
      setManual('')
      flash('已添加 ' + r.ids.length + ' 个来源，正在读取历史文章')
      await refresh(r.ids)
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  async function unsubscribe(f: Feed) {
    if (remove !== f.id) {
      setRemove(f.id)
      return
    }
    try {
      await run('unsubscribe', { id: f.id })
      await reload()
      setRemove(0)
      flash('已退订，收藏和笔记已保留')
    } catch (e) {
      setError(reason(e))
    }
  }
  return (
    <Modal title="管理订阅" onClose={close} wide>
      <div className="splitline">
        <Tabs<'mine' | 'add'>
          label="订阅管理"
          options={[
            ['mine', '已订阅 ' + feeds.length],
            ['add', '添加来源'],
          ]}
          value={tab}
          change={(v) => {
            setTab(v)
            setError('')
            setRemove(0)
          }}
        />
        {tab === 'mine' ? (
          <button
            className="quiet"
            disabled={!feeds.length}
            onClick={() =>
              void exportSources(feeds)
                .then((ok) => {
                  if (ok) flash('已导出 OPML')
                })
                .catch((e) => setError(reason(e)))
            }
          >
            <ArrowUpFromLine />
            导出 OPML
          </button>
        ) : (
          <button className="quiet" onClick={() => input.current?.click()}>
            <ArrowDownToLine />
            导入 OPML
          </button>
        )}
        <input
          type="file"
          hidden
          ref={input}
          accept=".opml,.xml"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void read(f)
            e.target.value = ''
          }}
        />
      </div>
      {tab === 'mine' ? (
        <>
          <p className="hint">首次同步的历史文章只在来源里展示。下次发现的新文章会进入「订阅更新」。</p>
          <div className="source-list">
            {!feeds.length && (
              <Empty
                title="还没有订阅"
                icon={<Rss />}
                action={
                  <button className="primary" onClick={() => setTab('add')}>
                    选择来源
                  </button>
                }
              >
                可以从精选来源开始，也能导入自己的订阅清单。
              </Empty>
            )}
            {feeds.map((f) => (
              <div key={f.id} className="feed-line">
                <Brand url={f.url} size={23} />
                <button className="main-line" title={f.url} onClick={() => open(f.id)}>
                  <b>{f.name}</b>
                  <small className={f.failure && !active.has(f.id) ? 'bad' : ''}>
                    {active.has(f.id) ? (
                      <span className="shimmer-text">正在同步…</span>
                    ) : f.failure ? (
                      f.failure
                    ) : f.checked ? (
                      f.count + ' 项 · ' + new Date(f.checked * 1000).toLocaleString('zh-CN')
                    ) : (
                      '尚未检查'
                    )}
                  </small>
                </button>
                {remove === f.id ? (
                  <>
                    <button className="danger quiet" onClick={() => void unsubscribe(f)}>
                      确认退订
                    </button>
                    <button className="icon" onClick={() => setRemove(0)} aria-label="取消退订">
                      <X />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="icon"
                      title="刷新来源"
                      aria-label="刷新来源"
                      disabled={active.has(f.id)}
                      onClick={() => void refresh([f.id])}
                    >
                      <RefreshCw className={active.has(f.id) ? 'loading' : ''} />
                    </button>
                    <button className="quiet danger" onClick={() => void unsubscribe(f)}>
                      退订
                    </button>
                    <button className="icon" aria-label={'查看 ' + f.name} onClick={() => open(f.id)}>
                      <ChevronRight />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="footer">
            <button
              className="muted-btn"
              disabled={!feeds.length || !!active.size}
              onClick={() => void refresh(feeds.map((f) => f.id))}
            >
              <MotionIcon type="refresh" play={!!active.size} />
              {active.size ? <span className="shimmer-text">正在检查</span> : '全部刷新'}
            </button>
            <button className="primary" onClick={close}>
              完成
            </button>
          </div>
        </>
      ) : (
        <>
          <input
            type="url"
            className="field"
            placeholder="粘贴 RSS 或 Atom 订阅地址"
            aria-label="订阅地址"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
          />
          <div className="splitline">
            <b>
              {custom ? '文件中的来源' : '精选来源'} · {available.length}
            </b>
            <div className="actions">
              {custom && (
                <button
                  className="quiet"
                  onClick={() => {
                    setCustom(null)
                    setFind('')
                    setChecked(new Set())
                  }}
                >
                  返回精选
                </button>
              )}
              <button
                className="quiet"
                onClick={() =>
                  setChecked(checked.size ? new Set() : new Set(visible.slice(0, 500).map((v) => v.url)))
                }
              >
                {checked.size ? '清空选择' : visible.length > 500 ? '选前 500 项' : '全选'}
              </button>
            </div>
          </div>
          {custom && (
            <label className="search-source">
              <Search size={15} />
              <input placeholder="查找来源或分组" value={find} onChange={(e) => setFind(e.target.value)} />
            </label>
          )}
          <div className="source-list">
            {!visible.length && <p className="hint">{find ? '没有匹配的来源' : '这些来源都已添加。'}</p>}
            {visible.slice(0, 500).map((f, i) => (
              <div key={f.url}>
                {f.group && visible[i - 1]?.group !== f.group && <h4>{f.group}</h4>}
                <button
                  className="source-choice"
                  aria-pressed={checked.has(f.url)}
                  title={f.url}
                  onClick={() => {
                    const next = new Set(checked)
                    if (next.has(f.url)) next.delete(f.url)
                    else next.add(f.url)
                    setChecked(next)
                  }}
                >
                  <FieldCheck checked={checked.has(f.url)} />
                  <Brand url={f.url} />
                  <span>{f.name}</span>
                </button>
              </div>
            ))}
          </div>
          <div className="footer">
            <span className="hint push-left">确认后联网，首次同步不推送旧文章。</span>
            <button
              className="primary"
              disabled={(!checked.size && !manual.trim()) || busy}
              onClick={() => void add()}
            >
              <Plus />
              添加订阅 {checked.size + (manual.trim() ? 1 : 0) || ''}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          <CircleAlert size={15} />
          {error}
        </p>
      )}
    </Modal>
  )
}

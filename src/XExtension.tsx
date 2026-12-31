import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowRight, Check, Copy, FolderOpen, Link2, RefreshCw } from 'lucide-react'
import { Modal } from './Common'
import { Tabs, MotionIcon } from './motion/Motion'
import { reason } from './bridge'
import './x-extension.css'

type Browser = 'chrome' | 'edge'
type Setup = { prepared: boolean; registered: boolean; folder: string; browser: Browser }
type Action = 'status' | 'install' | 'reveal' | 'remove'
const request = (browserName: Browser, action: Action) => invoke<Setup>('x_extension', { browserName, action })
export function XExtension({ close }: { close: () => void }) {
  const [browser, setBrowser] = useState<Browser>(() =>
    localStorage.getItem('gc-browser') === 'edge' ? 'edge' : 'chrome',
  )
  const [setup, setSetup] = useState<Setup>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [copied, setCopied] = useState('')
  const url = browser + '://extensions'
  const label = browser === 'chrome' ? 'Chrome' : 'Edge'
  const prepared = setup?.browser === browser && setup.prepared
  useEffect(() => {
    let live = true
    setConfirm(false)
    setCopied('')
    setError('')
    setSetup(undefined)
    void request(browser, 'status')
      .then((info) => {
        if (live) setSetup(info)
      })
      .catch((e) => {
        if (live) setError(reason(e))
      })
    return () => {
      live = false
    }
  }, [browser])
  async function run(action: Action) {
    if (busy) return
    setBusy(true)
    setConfirm(false)
    setError('')
    try {
      const info = await request(browser, action)
      setSetup(info)
      if (action === 'install') localStorage.setItem('gc-browser', browser)
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(value)
      setError('')
    } catch {
      setError('请直接选中并复制地址。')
    }
  }
  function path(value: string, name: string) {
    return (
      <div className="x-path">
        <code title={value}>{value}</code>
        <button
          className="icon"
          aria-label={'复制' + name}
          title={'复制' + name}
          onClick={() => void copy(value)}
        >
          {copied === value ? <Check /> : <Copy />}
        </button>
      </div>
    )
  }
  return (
    <Modal title="X 浏览器扩展" onClose={close} wide>
      <div className="x-connect">
        <div className="x-route">
          <span className="x-symbol">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M2.4 2.5H8.9L14 9.3l6-6.8h2.1l-7.1 8.1 7.7 10.9h-6.4l-5.4-7.7-6.7 7.7H1.6l7.9-9L2.4 2.5Zm3 1.5 11.3 16h2.6L8 4Z" />
            </svg>
          </span>
          <ArrowRight size={17} />
          <span className="x-inbox">
            <MotionIcon type="inbox" size={25} />
          </span>
          <div>
            <strong>把 X 书签放进待读清单</strong>
            <p className="hint">可以只点帖子旁的纸袋。关闭 GlossCase 也能保存。</p>
          </div>
        </div>
        <div className="x-controls">
          <Tabs<Browser>
            label="浏览器"
            options={[
              ['chrome', 'Chrome'],
              ['edge', 'Edge'],
            ]}
            value={browser}
            change={(b) => {
              if (!busy) setBrowser(b)
            }}
          />
          {prepared && (
            <span className="x-prepared">
              <Check size={15} /> 本机连接已准备
            </span>
          )}
        </div>
        <ol>
          <li>
            <div>
              <b>{prepared ? '在 ' + label + ' 打开扩展管理页' : '准备 ' + label + ' 的本机连接'}</b>
              {prepared ? (
                path(url, '扩展管理页地址')
              ) : (
                <p className="hint">
                  将扩展文件放在本机，并为当前用户注册接收程序。浏览器中的加载步骤由你完成。
                </p>
              )}
            </div>
          </li>
          {prepared && setup ? (
            <li>
              <div>
                <b>打开「开发者模式」，点「加载已解压的扩展程序」</b>
                <p className="hint">选择下面整个文件夹。更新时，点已加载扩展旁的刷新按钮。</p>
                {path(setup.folder, '扩展文件夹路径')}
              </div>
            </li>
          ) : (
            <li>
              <div>
                <b>在浏览器加载扩展</b>
                <p className="hint">准备好后，这里会显示扩展管理页地址和文件夹路径。</p>
              </div>
            </li>
          )}
          <li>
            <div>
              <b>刷新 X 页面，再添加一条书签</b>
              <p className="hint">
                只同步这个浏览器中新加的书签。取消书签会保留本地文章。要单独添加，可在扩展图标里关闭书签同步。
              </p>
            </div>
          </li>
        </ol>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        {confirm && (
          <p role="alert" className="hint">
            断开后，请在 {label} 扩展管理页移除插件。已存入文库的内容会保留。
          </p>
        )}
      </div>
      <div className="footer x-footer">
        {setup?.registered && (
          <button
            className="quiet push-left"
            disabled={busy}
            onClick={() => (confirm ? void run('remove') : setConfirm(true))}
          >
            {confirm ? '确认断开' : '断开本机连接'}
          </button>
        )}
        {confirm ? (
          <button className="muted-btn" onClick={() => setConfirm(false)}>
            取消
          </button>
        ) : prepared ? (
          <>
            <button className="muted-btn" onClick={() => void run('reveal')} disabled={busy}>
              <FolderOpen size={16} /> 打开文件夹
            </button>
            <button className="primary" onClick={close}>
              完成
            </button>
          </>
        ) : (
          <button className="primary" disabled={busy || !setup} onClick={() => void run('install')}>
            {busy ? <RefreshCw size={16} /> : <Link2 size={16} />}
            {busy ? '正在准备…' : setup?.registered ? '更新本机连接' : '准备本机连接'}
          </button>
        )}
      </div>
    </Modal>
  )
}

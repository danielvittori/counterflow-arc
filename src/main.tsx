import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  History,
  Info,
  LoaderCircle,
  RefreshCw,
  Settings2,
  Wallet as WalletIcon,
  X,
  FlaskConical,
  LogOut,
  AlertTriangle,
  ArrowLeftRight,
  ShieldCheck,
  FileCode2,
  CirclePlay,
  ChartNoAxesCombined,
  Sun,
  Moon,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import './voyage.css'
import { Harbor } from './Harbor.tsx'
import { Replay } from './Replay.tsx'
import { exampleHash } from './proof.ts'
import { MarketView, PoolComparison } from './MarketView.tsx'
import {
  TEST,
  NETWORK,
  published,
  HOME,
  DEPLOY,
  allowance,
  amountOf,
  balances,
  checkCode,
  compact,
  getQuote,
  minimum,
  other,
  simulate,
  units,
} from './protocol.ts'
import type { Quote, Direction, RecordTx, Plan, Pending } from './protocol.ts'
import {
  connect,
  follow,
  getSaved,
  historyRows,
  pendingKey,
  providers,
  review,
  savedAddress,
  sign,
  KEY,
  clearPending,
} from './wallet.ts'
import type { Injected, Review, Wallet } from './wallet.ts'
import {
  ArcIcon,
  Coin,
  ContractPage,
  InfoPanel,
  Line,
  Modal,
  Receipt,
  RefLink,
  ReviewPanel,
  precision,
} from './parts.tsx'
import type { Market } from './parts.tsx'

const params = new URLSearchParams(location.search)
const isDeploy =
  new URLSearchParams(location.search).has('deploy') || /^\/deploy\/?$/.test(location.pathname)
const titles = {
  replay: 'Swap replay',
  market: 'Compare rates',
  net: 'Choose network',
  wallet: 'Connect wallet',
  account: 'Your wallet',
  info: 'How it works',
  activity: 'Activity',
  settings: 'Swap settings',
  receipt: 'Receipt',
  simulate: 'Swap simulation',
  restore: 'Restore deployment',
  review: 'Review',
  tokens: 'Select token',
}
type Pane = keyof typeof titles
function msg(e: unknown) {
  const err = e as { code?: number; message?: string }
  if (err.code === 4001 || /user (denied|rejected)/i.test(err.message ?? ''))
    return 'Request cancelled in your wallet.'
  if (/insufficient funds/i.test(err.message ?? '')) return 'Insufficient USDC for the network fee.'
  if (/revert/i.test(err.message ?? '') && !err.message?.includes('reverted on Arc'))
    return 'The network declined the simulation. Check funds and refresh the quote.'
  if (err.code === -32002) return 'A wallet request is already open. Check your extension.'
  return err.message?.slice(0, 245) || 'Could not finish the request. Please try again.'
}
function usd(n: bigint, asset: Direction, m?: Market) {
  if (!m?.circle) return '—'
  const value = Number(units(n)) * m.circle[asset]
  return value > 0 && value < 0.01
    ? '< $0.01'
    : value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}
function useMarket() {
  const [data, setData] = useState<Market>()
  useEffect(() => {
    let active = true
    const load = () =>
      fetch('/api/market?chain=' + (TEST ? 'testnet' : 'mainnet'), { signal: AbortSignal.timeout(8500) })
        .then((res) => res.json())
        .then((r) => {
          if (active) setData(r.checkedAt ? r : undefined)
        })
        .catch(() => {
          if (active) setData(undefined)
        })
    load()
    const timer = setInterval(load, 60000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])
  return data
}
function App() {
  const [night, setNight] = useState(() => {
    const theme = params.get('theme')
    if (theme === 'night' || theme === 'day') return theme === 'night'
    try {
      return localStorage.getItem('counterflow:theme') !== 'day'
    } catch {
      return true
    }
  })
  const switchTheme = () => {
    const theme = night ? 'day' : 'night'
    setNight(!night)
    try {
      localStorage.setItem('counterflow:theme', theme)
    } catch {
      /* optional preference */
    }
    if (params.has('theme')) {
      const url = new URL(location.href)
      url.searchParams.delete('theme')
      history.replaceState(null, '', url)
    }
  }
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', night ? '#051322' : '#f9efdf')
  }, [night])
  const [replayHash, setReplayHash] = useState(params.get('replay') || exampleHash)
  const [input, choose] = useState<Direction>('USDC')
  const [raw, setRaw] = useState('1')
  const [side, setSide] = useState<'in' | 'out'>('in')
  const [bps, setBps] = useState(30)
  const [more, setMore] = useState(false)
  const [reading, read] = useState(false)
  const [failed, setFail] = useState('')
  const [q, setQuote] = useState<Quote>()
  const [refresh, update] = useState(0)
  const [devices, setDevices] = useState<Injected[]>([])
  const [wallet, setWallet] = useState<Wallet>()
  const [funds, setFunds] = useState<Record<Direction, bigint>>()
  const [permission, setPermission] = useState<{ key: string; value: bigint | null }>()
  const [address, setAddress] = useState('')
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState('')
  const [busy, work] = useState('')
  const [pending, setPending] = useState<Pending | null>(() => getSaved(pendingKey, null))
  const [list, setList] = useState(historyRows)
  const [pane, show] = useState<Pane | undefined>(!TEST && params.has('replay') ? 'replay' : undefined)
  const [snapshot, setSnapshot] = useState<Plan>()
  const [record, setRecord] = useState<RecordTx>()
  const [request, setRequest] = useState<Review>()
  const [hash, setHash] = useState('')
  const [notice, setNotice] = useState('')
  const [forget, setForget] = useState(false)
  const lock = useRef(false)
  const market = useMarket()
  const amount = amountOf(raw)
  const output = other(input)
  const quote = q && q.input === input && q.amount === amount ? q : undefined
  const deployment = list.find((r) => r.kind === 'deploy' && r.contract === address)
  const insufficient = funds && funds[input] < amount
  const allowanceKey = wallet && address && !isDeploy ? [wallet.address, input, address].join(':') : ''
  const allowed = allowanceKey && permission?.key === allowanceKey ? permission.value : undefined
  const approved = amount > 0n && allowed === amount
  const gap =
    market?.circle && quote
      ? 100 * (1 - (Number(quote.out) * market.circle[output]) / (Number(amount) * market.circle[input]))
      : null
  const high = !TEST && gap != null && gap > 1
  const open = (p?: Pane) => {
    setError('')
    setForget(false)
    show(p)
  }
  const close = () => {
    if (pane === 'replay' && params.has('replay')) {
      const url = new URL(location.href)
      url.searchParams.delete('replay')
      history.replaceState(null, '', url)
    }
    open()
  }
  const replay = (hash: string) => {
    setReplayHash(hash)
    open('replay')
  }
  const run = async (label: string, fn: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setError('')
    work(label)
    try {
      await fn()
    } catch (e) {
      setError(msg(e))
      setPending(getSaved(pendingKey, null))
      update((v) => v + 1)
    } finally {
      lock.current = false
      work('')
    }
  }
  useEffect(() => providers(setDevices), [])
  useEffect(() => {
    if (!wallet) return
    const disconnect = () => {
      setWallet(undefined)
      setFunds(undefined)
      show(undefined)
      setError('Wallet changed. Reconnect to continue.')
    }
    const w = wallet.provider
    const events = ['accountsChanged', 'chainChanged', 'disconnect']
    events.forEach((e) => w.on?.(e, disconnect))
    return () => events.forEach((e) => w.removeListener?.(e, disconnect))
  }, [wallet])
  useEffect(() => {
    let active = true
    const activeContract = async () => {
      const saved = savedAddress()
      setAddress('')
      setChecking(true)
      try {
        if (saved) {
          const ok = await checkCode(saved)
          if (active) setAddress(ok)
        }
      } catch (e) {
        if (active) setError(msg(e))
      } finally {
        if (active) setChecking(false)
      }
    }
    activeContract()
    function sync(e: StorageEvent) {
      if (e.key?.startsWith(KEY)) {
        setList(historyRows())
        setPending(getSaved(pendingKey, null))
        if (e.key === KEY + 'contract') activeContract()
      }
    }
    window.addEventListener('storage', sync)
    return () => {
      active = false
      window.removeEventListener('storage', sync)
    }
  }, [])
  useEffect(() => {
    if (!wallet) {
      setFunds(undefined)
      return
    }
    let active = true
    const load = () =>
      balances(wallet.address)
        .then((b) => {
          if (active) setFunds(b)
        })
        .catch(() => {
          if (active) setFunds(undefined)
        })
    load()
    const t = setInterval(load, 25000)
    return () => {
      active = false
      clearInterval(t)
    }
  }, [wallet, list])
  useEffect(() => {
    if (!wallet || !allowanceKey) {
      setPermission(undefined)
      return
    }
    let active = true
    const load = () =>
      allowance(wallet.address, input, address)
        .then((value) => {
          if (active) setPermission({ key: allowanceKey, value })
        })
        .catch(() => {
          if (active) setPermission({ key: allowanceKey, value: null })
        })
    load()
    const timer = setInterval(load, 25000)
    window.addEventListener('focus', load)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [wallet, input, address, allowanceKey, list, refresh])
  useEffect(() => {
    if (isDeploy || amount === 0n) {
      setQuote(undefined)
      read(false)
      setFail('')
      return
    }
    let active = true
    const load = () => {
      if (document.hidden) return
      read(true)
      getQuote(input, amount)
        .then((r) => {
          if (active) {
            setQuote(r)
            setFail('')
          }
        })
        .catch((e) => {
          if (active) {
            setQuote(undefined)
            setFail(msg(e))
          }
        })
        .finally(() => {
          if (active) read(false)
        })
    }
    read(true)
    setFail('')
    const debounce = setTimeout(load, 240),
      timer = setInterval(load, 25000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      clearTimeout(debounce)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [input, amount, refresh])
  function saved(row: RecordTx) {
    setList(historyRows())
    setRecord(row)
    setPending(null)
    if (row.kind === 'deploy') setAddress(row.contract)
    if (row.kind === 'approve' && row.approved && !isDeploy) {
      choose(row.input)
      setRaw(row.approved)
    }
    update((v) => v + 1)
    open('receipt')
  }
  const track = (p: Pending) => run('Checking Arc…', async () => saved(await follow(p, 4)))
  useEffect(() => {
    const p = getSaved<Pending | null>(pendingKey, null)
    if (p) {
      show('activity')
      track(p)
    }
  }, [])
  const goWallet = () => open(wallet ? 'account' : 'wallet')
  const connectOne = (device: Injected) =>
    run('Connecting…', async () => {
      setWallet(await connect(device))
      close()
    })
  function swapDirection() {
    choose(output)
    if (quote) setRaw(units(quote.out))
    setError('')
    setFail('')
  }
  function pick(dir: Direction) {
    if (dir !== (side === 'in' ? input : output)) swapDirection()
    close()
  }
  const maxAmount = () => {
    if (!funds) return
    const n = funds[input] - (input === 'USDC' ? 30000n : 0n)
    setRaw(n > 0n ? units(n) : '0')
    setNotice(input === 'USDC' ? 'Max keeps up to 0.03 USDC for network fees.' : '')
  }
  const action = () => {
    if (pending) {
      open('activity')
      return
    }
    if (!wallet) {
      goWallet()
      return
    }
    if (!isDeploy && !address) {
      location.assign(DEPLOY)
      return
    }
    if (!isDeploy && allowed === null) {
      setPermission(undefined)
      update((v) => v + 1)
      return
    }
    if (!isDeploy && (!quote || !amount || insufficient || allowed === undefined)) return
    run('Checking Arc…', async () => {
      const r = await review(
        wallet,
        isDeploy
          ? undefined
          : {
              q: approved ? await getQuote(input, amount) : quote!,
              contract: address,
              bps,
              kind: approved ? 'swap' : 'approve',
            },
      )
      setRequest(r)
      open('review')
    })
  }
  const reviewApprovedSwap = (row: RecordTx) =>
    run('Refreshing quote…', async () => {
      if (!wallet || row.from !== wallet.address || row.contract !== address || !row.approved)
        throw Error('Reconnect the approving wallet to continue.')
      const q = await getQuote(row.input, amountOf(row.approved))
      const r = await review(wallet, { q, contract: address, bps, kind: 'swap' })
      choose(row.input)
      setRaw(row.approved)
      setQuote(q)
      setRequest(r)
      open('review')
    })
  const confirmRequest = () =>
    run('Confirm in wallet…', async () => {
      if (!wallet || !request) throw Error('Reconnect your wallet.')
      const p = await sign(wallet, request)
      setPending(p)
      show('activity')
      work('Confirming on Arc…')
      saved(await follow(p))
    })
  const demo = () =>
    run('Simulating…', async () => {
      if (!quote) throw Error('Wait for a live quote.')
      setSnapshot(await simulate(quote, bps, address || undefined))
      open('simulate')
    })
  const button = pending
    ? 'Check transaction'
    : !wallet
      ? 'Connect wallet'
      : !address
        ? 'Set up contract'
        : !amount
          ? 'Enter an amount'
          : insufficient
            ? 'Insufficient ' + input
            : !quote
              ? 'Waiting for quote'
              : allowed === undefined
                ? 'Checking allowance…'
                : allowed === null
                  ? 'Retry allowance check'
                  : approved
                    ? 'Review swap'
                    : 'Review approval'
  const disabled =
    !!busy ||
    checking ||
    (!pending && !!wallet && !!address && (!quote || !!insufficient || allowed === undefined))
  const restore = () =>
    run('Checking Arc…', async () => {
      saved(
        await follow(
          { kind: 'deploy', from: '', hash: hash.toLowerCase().trim(), created: Date.now() },
          1,
        ),
      )
    })
  const inputStyle = (text: string) => ({
    fontSize:
      text.length > 12
        ? '1.15rem'
        : text.length > 9
          ? '1.52rem'
          : text.length > 7
            ? '1.87rem'
            : undefined,
  })
  const tokenButton = (asset: Direction, s: 'in' | 'out') => (
    <button
      type="button"
      className="token"
      aria-label={(s === 'in' ? 'Pay' : 'Receive') + ' token ' + asset}
      onClick={() => {
        setSide(s)
        open('tokens')
      }}
    >
      <Coin name={asset} />
      {asset}
      <ChevronDown size={16} strokeWidth={2.2} />
    </button>
  )
  const problem = error && (
    <div className="problem" role="alert">
      <span>{error}</span>
      <button aria-label="Dismiss error" onClick={() => setError('')}>
        <X size={15} />
      </button>
    </div>
  )
  return (
    <div className="world" data-theme={night ? 'night' : 'day'}>
      <Harbor night={night} />
      <header>
        <a href={HOME} className="brand">
          <img src={night ? '/mark-night.svg' : '/mark.svg'} alt="" width="39" />
          Counterflow
        </a>
        <nav aria-label="Main">
          <a
            href={HOME}
            aria-current={!isDeploy ? 'page' : undefined}
            className={!isDeploy ? 'current' : ''}
          >
            <ArrowLeftRight /> Swap
          </a>
          <button onClick={() => open('activity')}>
            <History /> Activity{pending && <span className="pending-dot" />}
          </button>
          <a
            aria-current={isDeploy ? 'page' : undefined}
            className={isDeploy ? 'current' : ''}
            href={DEPLOY}
          >
            <FileCode2 /> {address || checking ? 'Contract' : 'Deploy'}
          </a>
        </nav>
        <div className="connect">
          <button
            type="button"
            className="scheme-button"
            aria-label={night ? 'Switch to day' : 'Switch to night'}
            title={night ? 'Daylight' : 'Moonlight'}
            onClick={switchTheme}
          >
            {night ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="network" data-live={!TEST} aria-label={NETWORK} onClick={() => open('net')}>
            <ArcIcon /> <span>{NETWORK}</span>
            <ChevronDown size={14} />
          </button>
          <button className="wallet" onClick={goWallet} disabled={!!busy} title={wallet?.address}>
            <WalletIcon size={17} />
            {wallet ? (
              <>
                <span className="wallet-full">{compact(wallet.address)}</span>
                <span className="wallet-short">
                  {wallet.address.slice(0, 4)}…{wallet.address.slice(-3)}
                </span>
              </>
            ) : (
              'Connect'
            )}
          </button>
        </div>
      </header>
      <main>
        <div className="stack">
          {isDeploy ? (
            <ContractPage
              address={address}
              deployment={deployment}
              wallet={wallet?.address}
              action={action}
              disabled={!!busy || checking}
              busy={busy || (pending ? 'Check transaction' : '')}
              restore={() => open('restore')}
              m={market}
            />
          ) : (
            <>
              <section className="panel swap">
                <div className="heading">
                  <h1>Swap</h1>
                  <div className="tools">
                    <button
                      className="icon refresh-quote"
                      aria-label="Refresh quote"
                      title="Refresh quote"
                      onClick={() => update((v) => v + 1)}
                      disabled={reading || !!busy}
                    >
                      {quote && (
                        <svg
                          key={quote.at}
                          className="countdown"
                          width="36"
                          height="36"
                          viewBox="0 0 36 36"
                          aria-hidden="true"
                        >
                          <circle cx="18" cy="18" r="16" pathLength="100" />
                        </svg>
                      )}
                      <RefreshCw size={16} className={reading ? 'spin' : ''} />
                    </button>
                    <button
                      className="icon"
                      aria-label="Swap settings"
                      title="Swap settings"
                      onClick={() => open('settings')}
                    >
                      <Settings2 size={21} />
                    </button>
                  </div>
                </div>
                <div className="trays">
                  <div className="tray">
                    <div className="line">
                      <label htmlFor="pay">You pay</label>
                      {wallet && (
                        <div className="balance">
                          <WalletIcon size={14} />
                          {funds ? precision(funds[input]) : '—'}
                          <button disabled={!funds} onClick={maxAmount}>
                            Max
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="amount">
                      {tokenButton(input, 'in')}
                      <input
                        id="pay"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0"
                        value={raw}
                        onFocus={(e) => e.target.select()}
                        style={inputStyle(raw)}
                        onChange={(e) => {
                          const v = e.target.value.replace(',', '.')
                          if (/^\d{0,10}(\.\d{0,6})?$/.test(v)) {
                            setRaw(v)
                            setError('')
                            setNotice('')
                          } else setNotice('Use up to six decimal places.')
                        }}
                      />
                    </div>
                    <div className="subamount">
                      <span>{input === 'USDC' ? 'USD Coin' : 'Euro Coin'}</span>
                      <span>{usd(amount, input, market)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="flip"
                    aria-label="Reverse swap"
                    onClick={swapDirection}
                  >
                    <ArrowDownUp size={21} strokeWidth={2.4} />
                  </button>
                  <div className="tray">
                    <div className="line">
                      <span>You receive</span>
                      {wallet && (
                        <div className="balance">
                          <WalletIcon size={14} />
                          {funds ? precision(funds[output]) : '—'}
                        </div>
                      )}
                    </div>
                    <div className="amount">
                      {tokenButton(output, 'out')}
                      <output
                        key={output + (quote?.out ?? '')}
                        aria-label="You receive"
                        aria-live="polite"
                        style={inputStyle(quote ? units(quote.out) : '')}
                      >
                        {!amount ? '0' : quote ? precision(quote.out) : reading ? '…' : '—'}
                      </output>
                    </div>
                    <div className="subamount">
                      <span>{output === 'USDC' ? 'USD Coin' : 'Euro Coin'}</span>
                      <span>{quote ? usd(quote.out, output, market) : '—'}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="rate"
                  aria-expanded={more}
                  onClick={() => setMore(!more)}
                >
                  <span>
                    {quote
                      ? '1 ' +
                        input +
                        ' = ' +
                        (Number(quote.out) / Number(amount)).toFixed(6) +
                        ' ' +
                        output
                      : reading
                        ? 'Getting pool quotes…'
                        : amount
                          ? 'Quote unavailable'
                          : 'Enter an amount'}
                  </span>
                  <span className="route">
                    {bps / 100}% slippage <ChevronDown size={15} className={more ? 'rot' : ''} />
                  </span>
                </button>
                {more && (
                  <div className="details">
                    <Line label="Minimum received">
                      {quote ? units(minimum(quote.out, bps)) + ' ' + output : '—'}
                    </Line>
                    {quote && <PoolComparison quote={quote} />}
                    <Line label="App fee">0 USDC</Line>
                    <Line label="Gas paid in">USDC</Line>
                    {gap != null && <Line label="USD value change">{(-gap).toFixed(3)}%</Line>}
                    <button className="how" onClick={() => open('market')}>
                      <ChartNoAxesCombined size={15} /> Compare trade sizes
                    </button>
                  </div>
                )}
                {notice && <p className="tip">{notice}</p>}
                {failed && <p className="problem">{failed}</p>}
                {TEST && (
                  <p className="test-note">
                    <Info size={14} /> Test pool rates differ from real FX rates.
                  </p>
                )}
                {high && (
                  <p className="tip warning">
                    <AlertTriangle size={17} /> Estimated output is {gap.toFixed(2)}% below Circle’s USD
                    reference. Try a smaller amount.
                  </p>
                )}
                {wallet && address && amount > 0n && !pending && allowed != null && (
                  <div className="steps" aria-label="Swap progress">
                    <span className={approved ? 'complete' : 'current'}>
                      {approved ? <Check size={14} /> : <b>1</b>} {approved ? 'Approved' : 'Approve'}{' '}
                      {input}
                    </span>
                    <i />
                    <span className={approved ? 'current' : ''}>
                      <b>2</b> Direct swap
                    </span>
                  </div>
                )}
                {!!allowed && !approved && !pending && (
                  <p className="tip">
                    Current approval is {units(allowed)} {input}. A new approval replaces it.{' '}
                    {amountOf(units(allowed)) > 0n && (
                      <button className="how" onClick={() => setRaw(units(allowed))}>
                        Use approved amount
                      </button>
                    )}
                  </p>
                )}
                <button className="primary" disabled={disabled} onClick={action}>
                  {busy ? (
                    <>
                      <LoaderCircle className="spin" size={18} />
                      {busy}
                    </>
                  ) : (
                    <>
                      {!wallet && !pending && <WalletIcon size={20} />}
                      {button}
                      {wallet && <ArrowRight size={17} />}
                    </>
                  )}
                </button>
                <div className="swap-actions">
                  <button className="textbtn" disabled={!quote || !!busy || checking} onClick={demo}>
                    <FlaskConical size={15} /> Simulate swap
                  </button>
                  <i />
                  {TEST ? (
                    <a
                      className="textbtn replay-action"
                      target="_blank"
                      rel="noreferrer"
                      href={'/?network=mainnet&replay=' + exampleHash}
                    >
                      <CirclePlay size={16} /> Mainnet replay
                    </a>
                  ) : (
                    <button
                      className="textbtn replay-action"
                      disabled={!!busy}
                      onClick={() => replay(exampleHash)}
                    >
                      <CirclePlay size={16} /> Replay a swap
                    </button>
                  )}
                </div>
              </section>
              <button
                className="ticker"
                onClick={() => open('market')}
                aria-label="Compare rates with Variational Omni"
                title="Compare rates by trade size"
              >
                {market?.omni && <span className="market-dot" aria-hidden="true" />}
                <span className="symbol">EUR/USD</span>
                <strong>{market?.omni?.toFixed(5) ?? '—'}</strong>
                <i /> <span>Variational Omni</span>
                <span className="compare-cta">
                  <ChartNoAxesCombined size={15} />
                  <span>Compare</span>
                </span>
              </button>
            </>
          )}
          {!pane && problem}
        </div>
      </main>
      {pane && (
        <Modal
          key={pane}
          title={
            pane === 'review'
              ? request?.kind === 'deploy'
                ? 'Review deployment'
                : request?.kind === 'approve'
                  ? 'Review approval'
                  : 'Review swap'
              : titles[pane]
          }
          close={close}
          busy={!!busy && pane !== 'activity'}
        >
          {pane === 'replay' && <Replay start={replayHash} />}
          {pane === 'market' && (
            <MarketView initial={quote} source={input} market={market} info={() => open('info')} />
          )}
          {pane === 'net' && (
            <>
              <a className="rowbtn" href={isDeploy ? '/?deploy=testnet' : '/'}>
                <ArcIcon />
                Arc Testnet<span>Test tokens</span>
                {TEST && <Check size={17} />}
              </a>
              <a className="rowbtn" href={isDeploy ? '/?deploy=mainnet' : '/?network=mainnet'}>
                <ArcIcon />
                Arc Mainnet<span>Real funds</span>
                {!TEST && <Check size={17} />}
              </a>
              <p className="small">
                Each network has separate wallet balances, deployments and receipts. Check the selected
                network before signing.
              </p>
              <a className="textbtn" href="https://faucet.circle.com/" target="_blank" rel="noreferrer">
                Get test tokens <ArrowUpRight size={14} />
              </a>
            </>
          )}
          {pane === 'wallet' && (
            <>
              {devices.length ? (
                <>
                  <p>Choose an EVM wallet. Connecting will switch to {NETWORK} without spending USDC.</p>
                  {devices.map((d, i) => (
                    <button key={i} className="rowbtn" disabled={!!busy} onClick={() => connectOne(d)}>
                      <WalletIcon size={20} />
                      {busy || d.name}
                      <ChevronRight size={18} />
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <p>
                    Open this page in a browser with an EVM wallet extension or your wallet’s mobile
                    browser.
                  </p>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    className="rowbtn"
                    href="https://metamask.io/download/"
                  >
                    <WalletIcon size={19} />
                    Get MetaMask <ArrowUpRight size={19} />
                  </a>
                  {!isDeploy && (
                    <button className="textbtn" disabled={!quote || !!busy} onClick={demo}>
                      Simulate without a wallet <ArrowRight size={15} />
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {pane === 'account' && wallet && (
            <>
              <div className="detailbox">
                <Line label={wallet.name}>
                  <RefLink value={wallet.address} />
                </Line>
                <Line label="Arc USDC">{funds ? precision(funds.USDC) : '—'}</Line>
                <Line label="Arc EURC">{funds ? precision(funds.EURC) : '—'}</Line>
              </div>
              <button
                className="textbtn"
                onClick={() => {
                  setWallet(undefined)
                  close()
                }}
              >
                <LogOut size={15} />
                Disconnect
              </button>
            </>
          )}
          {pane === 'tokens' && (
            <>
              <p>Supported tokens on {NETWORK}</p>
              {(['USDC', 'EURC'] as const).map((d) => (
                <button className="rowbtn" key={d} onClick={() => pick(d)}>
                  <Coin name={d} />
                  {d}
                  <span>{d === 'USDC' ? 'USD Coin' : 'Euro Coin'}</span>
                  {(side === 'in' ? input : output) === d ? (
                    <Check size={18} />
                  ) : (
                    <ArrowDownUp size={18} />
                  )}
                </button>
              ))}
            </>
          )}
          {pane === 'settings' && (
            <>
              <h3>Slippage tolerance</h3>
              <div className="choices">
                {[10, 30, 50, 100].map((n) => (
                  <button key={n} aria-pressed={n === bps} onClick={() => setBps(n)}>
                    {n / 100}%
                  </button>
                ))}
              </div>
              <p className="small">
                If the output falls by more than {bps / 100}% from the reviewed quote, your swap reverts.
                Network fees may apply.
              </p>
              <button className="primary" onClick={close}>
                Done
              </button>
              <button className="textbtn" onClick={() => open('info')}>
                How it works <Info size={15} />
              </button>
            </>
          )}
          {pane === 'info' && <InfoPanel address={address} m={market} />}
          {pane === 'restore' && (
            <>
              <p>
                Paste a deployment transaction hash from {NETWORK}. We check the creator, bytecode and
                deployed router before saving the address.
              </p>
              <label className="restore">
                Transaction hash
                <input value={hash} placeholder="0x…" onChange={(e) => setHash(e.target.value)} />
              </label>
              <button className="primary" disabled={!hash || !!busy} onClick={restore}>
                {busy || 'Check and restore'}
              </button>
            </>
          )}
          {pane === 'review' && request && (
            <ReviewPanel r={request} approve={confirmRequest} busy={busy} />
          )}
          {pane === 'activity' && (
            <>
              {pending && (
                <div className="detailbox">
                  <Line label={busy || 'Pending'}>
                    <RefLink value={pending.hash} tx />
                  </Line>
                  {!busy && (
                    <>
                      <button className="textbtn" onClick={() => track(pending)}>
                        Check status
                      </button>
                      {forget ? (
                        <>
                          <p className="small">
                            This only clears local tracking. A transaction can still confirm. Check the
                            explorer before resubmitting.
                          </p>
                          <button
                            className="textbtn"
                            onClick={() => {
                              clearPending(pending)
                              setPending(null)
                              setForget(false)
                            }}
                          >
                            Stop tracking
                          </button>
                        </>
                      ) : (
                        <button className="how" onClick={() => setForget(true)}>
                          Missing from wallet?
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
              {!list.length && !pending ? (
                <div className="empty">
                  <Clock3 size={28} />
                  <h3>No activity yet</h3>
                  <p>Your approvals, swaps and deployments will appear here on this device.</p>
                </div>
              ) : (
                <div className="activity">
                  {list.map((row) => (
                    <button
                      className="rowbtn"
                      key={row.hash}
                      onClick={() => {
                        setRecord(row)
                        open('receipt')
                      }}
                    >
                      {row.kind === 'deploy' ? (
                        <FileCode2 size={20} />
                      ) : row.kind === 'approve' ? (
                        <ShieldCheck size={20} />
                      ) : (
                        <ArrowDownUp size={20} />
                      )}
                      <span>
                        {row.kind === 'deploy'
                          ? 'Contract deployed'
                          : row.kind === 'approve'
                            ? 'Approved ' + row.approved + ' ' + row.input
                            : row.paid + ' ' + row.input + ' → ' + row.received + ' ' + other(row.input)}
                        <small>Block {row.block.toLocaleString('en-US')}</small>
                      </span>
                      <ChevronRight size={17} />
                    </button>
                  ))}
                </div>
              )}
              {!pending && (
                <button className="textbtn" onClick={() => open('restore')}>
                  Restore deployment <ChevronRight size={15} />
                </button>
              )}
            </>
          )}
          {pane === 'simulate' && snapshot && <Receipt sim={snapshot} close={close} />}
          {pane === 'receipt' && record && (
            <>
              <Receipt
                row={record}
                busy={busy}
                next={
                  record.kind === 'approve' &&
                  !pending &&
                  !isDeploy &&
                  record.from === wallet?.address &&
                  record.contract === address &&
                  record.approved === raw &&
                  record.input === input &&
                  (approved || record.hash === list[0]?.hash)
                    ? () => reviewApprovedSwap(record)
                    : undefined
                }
                close={() => {
                  if (record.kind === 'deploy') location.assign(HOME)
                  else close()
                }}
              />
              {record.kind === 'swap' &&
                record.data &&
                !TEST &&
                published?.contract === record.contract && (
                  <button className="textbtn" onClick={() => replay(record.hash)}>
                    <CirclePlay size={16} /> Replay and save receipt
                  </button>
                )}
            </>
          )}
          {problem}
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

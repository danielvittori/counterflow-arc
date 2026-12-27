import { useState, useEffect } from 'react'
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronDown,
  Download,
  LoaderCircle,
  RotateCcw,
  Search,
} from 'lucide-react'
import { compact, other, pools, EXPLORER } from './protocol.ts'
import { Coin, RefLink } from './parts.tsx'
import { exampleHash, inspectSwap, type SwapProof } from './proof.ts'

function Trace({ proof }: { proof: SwapProof }) {
  const { row, amountIn, amountOut, minOut, pool } = proof
  const to = other(row.input)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState(false)
  const [run, setRun] = useState(0)
  async function save() {
    if (saving) return
    setSaving(true)
    setFailure(false)
    try {
      const { saveTicket } = await import('./ticket.ts')
      await saveTicket(proof)
    } catch {
      setFailure(true)
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <div key={run} className="voyage">
        <section className="pass">
          <div className="pass-head">
            <span>ARC MAINNET</span>
            <a target="_blank" rel="noreferrer" href={EXPLORER + '/block/' + row.block}>
              BLOCK {row.block.toLocaleString('en-US')} <ArrowUpRight size={12} />
            </a>
          </div>
          <div className="crossing">
            <div className="port">
              <span>
                <Coin name={row.input} />
                {row.input}
              </span>
              <strong>{amountIn}</strong>
            </div>
            <svg className="pass-route" viewBox="0 0 94 52" fill="none" aria-hidden="true">
              <path d="M4 35Q47 -6 90 35" stroke="currentColor" strokeDasharray="3 4" strokeWidth="1.5" />
              <circle cx="4" cy="35" r="3" fill="currentColor" />
              <circle cx="90" cy="35" r="3" fill="currentColor" />
              <g className="vessel">
                <path d="M-12 1H12L6 6H-7Z M-1 -13L-10 -1H-1ZM1 -13V-1H9Z" fill="#fc5e27" />
              </g>
            </svg>
            <div className="port">
              <span>
                <Coin name={to} />
                {to}
              </span>
              <strong>{amountOut}</strong>
            </div>
          </div>
          <div className="pass-scene" aria-hidden="true" />
          <div className="validation">
            <BadgeCheck size={17} /> Verified on Arc
          </div>
        </section>
        <ol className="trace">
          <li>
            <i>
              <Check size={13} />
            </i>
            <div>
              <strong>Direct call to Counterflow</strong>
              <RefLink value={row.contract} />
            </div>
          </li>
          <li>
            <i>
              <Check size={13} />
            </i>
            <div>
              <strong>Uniswap v4 · {pools[pool][0] / 10000}% pool</strong>
              <span>
                Minimum {minOut} {to}
              </span>
            </div>
          </li>
          <li>
            <i>
              <Check size={13} />
            </i>
            <div>
              <strong>Both transfers matched</strong>
              <span>Gas paid {row.gas} USDC</span>
            </div>
          </li>
        </ol>
      </div>
      <div className="proof-links">
        <a target="_blank" rel="noreferrer" href={EXPLORER + '/tx/' + row.hash} title={row.hash}>
          {compact(row.hash)} <ArrowUpRight size={14} />
        </a>
        <button onClick={() => setRun(run + 1)}>
          <RotateCcw size={14} /> Replay
        </button>
      </div>
      <button className="primary" onClick={save} disabled={saving}>
        {saving ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />}
        {saving ? 'Preparing ticket…' : 'Save receipt · PNG'}
      </button>
      {failure && (
        <p className="problem" role="alert">
          Could not save an image. Open the transaction in Arc Explorer.
        </p>
      )}
    </>
  )
}

export function Replay({ start }: { start: string }) {
  const [hash, setHash] = useState(start)
  const [entry, setEntry] = useState('')
  const [proof, setProof] = useState<SwapProof>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState(false)
  useEffect(() => {
    let active = true
    inspectSwap(hash)
      .then((p) => {
        if (active) setProof(p)
      })
      .catch((e) => {
        if (active) setError(e.message || 'Unable to check the transaction.')
      })
    return () => {
      active = false
    }
  }, [hash, attempt])
  function verify(value: string) {
    setProof(undefined)
    setError('')
    setSearch(false)
    setHash(value.trim())
    setEntry('')
    setAttempt((n) => n + 1)
  }
  return (
    <section className="replay">
      {proof ? (
        <Trace proof={proof} />
      ) : error ? (
        <div>
          <p className="problem" role="alert">
            {error}
          </p>
          <div className="downloads">
            <button onClick={() => verify(hash)}>Retry</button>
            {hash !== exampleHash && <button onClick={() => verify(exampleHash)}>Load example</button>}
          </div>
        </div>
      ) : (
        <div className="proof-loading" role="status">
          <LoaderCircle size={23} className="spin" /> Checking Arc Mainnet…
        </div>
      )}
      {(proof || error) && (
        <>
          <button className="textbtn" aria-expanded={search} onClick={() => setSearch(!search)}>
            <Search size={14} /> Check another swap{' '}
            <ChevronDown size={14} className={search ? 'rot' : ''} />
          </button>
          {search && (
            <div className="lookup">
              <label className="restore">
                Counterflow transaction hash
                <input
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && entry.trim()) verify(entry)
                  }}
                />
              </label>
              <button className="wallet" disabled={!entry.trim()} onClick={() => verify(entry)}>
                Check transaction
              </button>
              <p className="small">
                Only direct swaps on the published Arc Mainnet contract can be verified here.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  )
}

import { useEffect, useState, useMemo } from 'react'
import { AlertTriangle, ArrowDownUp, Check, ChevronRight, RefreshCw, TrendingUp } from 'lucide-react'
import { quoteSizes, NETWORK, TEST, pools, units, other, type Direction, type Quote } from './protocol.ts'
import { Coin, Line, precision, type Market } from './parts.tsx'

export function PoolComparison({ quote }: { quote: Quote }) {
  const routes = quote.routes
  const runnerUp = routes.find((r) => r.pool !== quote.pool)
  const diff = runnerUp ? quote.out - runnerUp.out : 0n
  const output = other(quote.input)
  return (
    <div className="pool-list">
      {pools.map(([fee], i) => {
        const entry = routes.find((r) => r.pool === i)
        const selected = i === quote.pool
        return (
          <div key={i} className="pool-row" data-selected={selected}>
            <span>
              {selected && <Check size={14} strokeWidth={2.5} />}v4 · {fee / 10000}%
            </span>
            <strong>{entry ? precision(entry.out) + ' ' + output : 'Unavailable'}</strong>
          </div>
        )
      })}
      {!!runnerUp && (
        <p className="edge">
          {diff > 0n
            ? '+' + units(diff) + ' ' + output + ' from the better quote'
            : 'Both pools quoted the same output'}
        </p>
      )}
    </div>
  )
}

const presets = [1_000_000n, 100_000_000n, 1_000_000_000n, 10_000_000_000n]

function RatePlot({
  quotes,
  index,
  input,
}: {
  quotes: (Quote | undefined)[]
  index: number
  input: Direction
}) {
  const values = quotes.map((q) => q && Number(q.out) / Number(q.amount))
  const valid = values.filter((x): x is number => x !== undefined)
  const low = Math.min(...valid),
    high = Math.max(...valid)
  const x = (i: number) => ((i + 0.5) * 360) / quotes.length
  const y = (v: number) => (high === low ? 29 : 49 - (40 * (v - low)) / (high - low))
  const quote = values[index]
  return (
    <div className="rate-plot">
      <div>
        <span>
          {other(input)} per {input} by trade size
        </span>
        <strong>{quote?.toFixed(6) ?? '—'}</strong>
      </div>
      <svg viewBox="0 0 360 58" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 9H360M0 29H360M0 49H360" stroke="var(--line)" strokeDasharray="3 4" />
        <path
          d={values
            .map((v, i) =>
              v === undefined ? '' : (values[i - 1] === undefined ? 'M' : 'L') + x(i) + ' ' + y(v),
            )
            .join(' ')}
          fill="none"
          stroke="var(--accent-ink)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {values.map((v, i) =>
          v === undefined ? null : (
            <g key={i}>
              <path
                d={'M' + x(i) + ' ' + y(v) + 'V58'}
                stroke={i === index ? 'var(--accent-ink)' : 'var(--line)'}
                strokeDasharray="2 3"
              />
              {i === index && <circle cx={x(i)} cy={y(v)} r={9} fill="var(--accent-ink)" opacity=".22" />}
              <circle
                cx={x(i)}
                cy={y(v)}
                r={i === index ? 4.5 : 3.2}
                strokeWidth="1.7"
                fill={i === index ? 'var(--accent-ink)' : 'var(--cream)'}
                stroke="var(--accent-ink)"
              />
            </g>
          ),
        )}
      </svg>
    </div>
  )
}

export function MarketView({
  initial,
  source,
  market,
  info,
}: {
  initial?: Quote
  source: Direction
  market?: Market
  info: () => void
}) {
  const [input, choose] = useState(source)
  const [original] = useState(initial?.amount ?? presets[0])
  const [size, select] = useState(original)
  const sizes = useMemo(
    () => [...new Set([...presets, original])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    [original],
  )
  const [result, setResult] = useState<(Quote | undefined)[]>([])
  const [refresh, update] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState(false)
  useEffect(() => {
    let active = true
    let inFlight = false
    async function load() {
      if (document.hidden || inFlight) return
      inFlight = true
      setLoading(true)
      setFailure(false)
      try {
        const q = await quoteSizes(input, sizes)
        if (active) setResult(q)
      } catch {
        if (active) {
          setResult([])
          setFailure(true)
        }
      } finally {
        inFlight = false
        if (active) setLoading(false)
      }
    }
    load()
    const id = setInterval(load, 25000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', load)
    }
  }, [input, sizes, refresh])
  const quotes = sizes.map((_, i) => (result[i]?.input === input ? result[i] : undefined))
  const q = quotes[sizes.indexOf(size)]
  const unit = quotes[sizes.indexOf(presets[0])]
  const loss =
    q && unit && size > unit.amount
      ? 100 * (1 - Number(q.out * unit.amount) / Number(unit.out * q.amount))
      : 0
  const rate =
    q && (input === 'USDC' ? Number(q.amount) / Number(q.out) : Number(q.out) / Number(q.amount))
  const usdPerEUR = rate && market?.circle ? rate * market.circle.USDC : null
  const delta = usdPerEUR && market?.omni ? 10000 * (usdPerEUR / market.omni - 1) : null
  return (
    <section className="market-view">
      <div className="market-head">
        <span>{NETWORK} · Read only</span>
        <button
          className="icon"
          aria-label="Refresh market"
          disabled={loading}
          onClick={() => update((v) => v + 1)}
        >
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
        </button>
      </div>
      <div className="trade-size">
        <div>
          <Coin name={input} />
          <strong>{units(size)}</strong>
          <span>{input}</span>
        </div>
        <button className="icon" aria-label="Reverse comparison" onClick={() => choose(other(input))}>
          <ArrowDownUp size={18} />
        </button>
      </div>
      <RatePlot input={input} index={sizes.indexOf(size)} quotes={quotes} />
      <div className="sizes" role="group" aria-label="Compare sizes">
        {sizes.map((n, i) => (
          <button
            key={String(n)}
            aria-pressed={size === n}
            onClick={() => select(n)}
            title={
              units(n) +
              ' ' +
              input +
              (quotes[i] ? ' → ' + units(quotes[i].out) + ' ' + other(input) : '')
            }
          >
            {presets.includes(n) ? precision(n) : 'Custom'}
          </button>
        ))}
      </div>
      <h3>Uniswap v4 quotes</h3>
      <div aria-live="polite">
        {q ? (
          <>
            <PoolComparison quote={q} />
            {loss > 1 && (
              <div className="rate-impact">
                <AlertTriangle size={15} />
                <span>
                  At this size you get {loss.toFixed(2)}% less {other(input)} per {input} than on a 1{' '}
                  {input} swap.
                </span>
              </div>
            )}
          </>
        ) : (
          <p className="tip">
            {failure
              ? 'Unable to reach the pools. Try refreshing.'
              : loading
                ? 'Checking pools…'
                : 'No quote for this size.'}
          </p>
        )}
      </div>
      <h3>
        <TrendingUp size={17} /> EUR/USD reference
      </h3>
      <div className="detailbox">
        <Line label="Variational Omni mark">{market?.omni?.toFixed(5) ?? '—'}</Line>
        <Line label="Circle EURC in USD">{market?.circle?.EURC.toFixed(5) ?? '—'}</Line>
        {!TEST && (
          <>
            <Line label="Implied USD per EUR">{usdPerEUR?.toFixed(5) ?? '—'}</Line>
            <Line label="Quote vs. Omni">
              {delta == null
                ? '—'
                : (delta > 0 ? '+' : '') +
                  (Math.abs(delta) >= 100 ? (delta / 100).toFixed(2) + '%' : delta.toFixed(2) + ' bps')}
            </Line>
          </>
        )}
      </div>
      <p className="small">
        {TEST
          ? 'Testnet prices can differ sharply from live markets.'
          : 'The implied rate uses Circle’s USDC price. 1 bp is 0.01%.'}{' '}
        Omni is a reference. Gas is excluded.
      </p>
      <button className="textbtn" onClick={info}>
        Sources and execution <ChevronRight size={14} />
      </button>
    </section>
  )
}

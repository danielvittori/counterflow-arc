import { useState, useRef, useEffect, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Copy,
  Check,
  X,
  ExternalLink,
  ReceiptText,
  FileDown,
  ChevronRight,
  Wallet as WalletIcon,
  ArrowRight,
  ShieldCheck,
  Globe2,
  CircleCheck,
  Info,
} from 'lucide-react'
import {
  TEST,
  HOME,
  DEPLOY,
  NETWORK,
  ARC,
  published,
  EXPLORER,
  tokenAddress,
  previewAddress,
  USDC,
  EURC,
  MANAGER,
  other,
  compact,
  units,
  version,
} from './protocol.ts'
import type { Direction, RecordTx, Plan } from './protocol.ts'
import type { Review } from './wallet.ts'

export type Market = {
  circle: { USDC: number; EURC: number; fetchedAt: number } | null
  access: 'key' | 'key-error' | 'public' | 'unavailable'
  omni: number | null
  checkedAt: number
}
export const fee = (n: string) =>
  Number(n).toLocaleString('en-US', { maximumFractionDigits: 7 }) + ' USDC'
export const precision = (amount: bigint) => {
  const [whole, fraction] = units(amount).split('.')
  return BigInt(whole).toLocaleString('en-US') + (fraction ? '.' + fraction : '')
}
export const access = (m?: Market) =>
  !m
    ? 'Checking…'
    : {
        key: 'Console key active',
        public: 'Public quota',
        'key-error': 'Check key or permissions',
        unavailable: 'Unavailable',
      }[m.access]
export function Coin({ name }: { name: Direction }) {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill={name === 'USDC' ? '#2675ca' : '#123fae'} />
      <g fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round">
        <path d="M12 5.6a11.2 11.2 0 0 0 0 20.8m8-20.8a11.2 11.2 0 0 1 0 20.8" />
        {name === 'USDC' ? (
          <path d="M19.7 12.5c-.6-3.5-7.4-3.5-7.4.3 0 4.1 7.6 1.6 7.6 6 0 3.9-7.4 4.2-8 .2M16 8.3v1.9m0 11.6v1.9" />
        ) : (
          <path d="M20 11c-2.9-2.4-7.2-.3-7.2 5s4.3 7.4 7.2 5M11 14.4h7.6M11 17.6h6.6" />
        )}
      </g>
    </svg>
  )
}
export function ArcIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M2 19V5h20v14h-3a7 7 0 0 0-14 0z" />
    </svg>
  )
}
export function Modal({
  title,
  children,
  close,
  busy,
}: {
  title: string
  children: ReactNode
  close: () => void
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close()
      }}
    >
      <div className="dialogbody">
        <div className="heading">
          <h2 id="modal-heading">{title}</h2>
          <button className="icon" aria-label="Close" disabled={busy} onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function CopyValue({ value }: { value: string }) {
  const [copied, set] = useState(false)
  const [manual, show] = useState(false)
  return (
    <>
      <button
        type="button"
        className="copy"
        aria-label={copied ? 'Copied' : 'Copy ' + value}
        title={copied ? 'Copied' : 'Copy'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set(true)
            setTimeout(() => set(false), 1800)
          } catch {
            show(true)
          }
        }}
      >
        {copied ? <Check size={15} /> : <Copy size={15} />}
      </button>
      {manual && <input className="manual" readOnly value={value} onFocus={(e) => e.target.select()} />}
    </>
  )
}
export function RefLink({ value, tx = false }: { value: string; tx?: boolean }) {
  return (
    <span className="reflink">
      <a
        className="mono"
        target="_blank"
        rel="noreferrer"
        href={EXPLORER + (tx ? '/tx/' : '/address/') + value}
      >
        {compact(value)}
        <ArrowUpRight size={14} />
      </a>
      <CopyValue value={value} />
    </span>
  )
}
export function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="line">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  )
}
export function FileLinks() {
  return (
    <div className="downloads">
      <a download href="/verify/Counterflow.sol">
        <FileDown size={16} /> Solidity
      </a>
      <a download href="/verify/Counterflow.standard.json">
        <FileDown size={16} /> Standard JSON
      </a>
    </div>
  )
}
export function ContractPage({
  address,
  wallet,
  action,
  disabled,
  busy,
  restore,
  deployment,
  m,
}: {
  address: string
  wallet?: string
  action: () => void
  disabled: boolean
  busy: string
  restore: () => void
  deployment?: RecordTx
  m?: Market
}) {
  const verified = published?.contract === address ? published : undefined
  const origin = verified ?? deployment
  return (
    <section className="panel deployment">
      <div className="heading">
        <h1>{address ? 'Contract' : 'Deploy contract'}</h1>
        <span className="lozenge">ARC · {ARC}</span>
      </div>
      <p>
        {address
          ? 'Counterflow is ready to use on this device. The router matches the compiled runtime.'
          : 'Deploy the USDC and EURC swap router from your wallet. You pay only the Arc network fee in USDC.'}
      </p>
      {TEST && (
        <a className="faucet" href="https://faucet.circle.com/" target="_blank" rel="noreferrer">
          Get test USDC from Circle Faucet <ArrowUpRight size={14} />
        </a>
      )}
      <div className="detailbox">
        {address && (
          <Line label="Router">
            <RefLink value={address} />
          </Line>
        )}
        {origin && (
          <Line label="Deployment">
            <RefLink value={origin.hash} tx />
          </Line>
        )}
        {address && (
          <Line label="Direct swaps">
            <a href={EXPLORER + '/address/' + address + '?tab=txs'} target="_blank" rel="noreferrer">
              Transactions <ArrowUpRight size={14} />
            </a>
          </Line>
        )}
        <Line label={origin ? 'Deployer' : 'Wallet'}>
          {origin ? <RefLink value={origin.from} /> : wallet ? compact(wallet) : 'Not connected'}
        </Line>
        <Line label="Liquidity">
          <a href={EXPLORER + '/address/' + MANAGER} target="_blank" rel="noreferrer">
            Uniswap v4 <ArrowUpRight size={14} />
          </a>
        </Line>
        <Line label="Compiler">Solidity {version.split('+')[0]} · Cancun</Line>
        <Line label="Optimizer">200 runs</Line>
        <Line label="Circle Swap Kit">{access(m)}</Line>
      </div>
      {address ? (
        <a className="primary" href={HOME}>
          Open swap <ArrowRight size={18} />
        </a>
      ) : (
        <button className="primary" onClick={action} disabled={disabled}>
          {busy || (wallet ? 'Review deployment' : 'Connect wallet')}
          {!busy && <WalletIcon size={18} />}
        </button>
      )}
      {!address && (
        <button className="textbtn" disabled={!!busy} onClick={restore}>
          Restore with transaction hash <ChevronRight size={15} />
        </button>
      )}
      <div className="cut" />
      {verified ? (
        <>
          <h3>Source verified</h3>
          <p className="small">The creation and runtime bytecode match the published source.</p>
          <div className="downloads">
            <a href={EXPLORER + '/address/' + address + '?tab=contract'} target="_blank" rel="noreferrer">
              Arc Explorer <ArrowUpRight size={14} />
            </a>
            <a href={'https://repo.sourcify.dev/' + ARC + '/' + address} target="_blank" rel="noreferrer">
              Sourcify <ArrowUpRight size={14} />
            </a>
          </div>
        </>
      ) : (
        <>
          <h3>Source verification</h3>
          <p className="small">
            Verify separately in Arc Explorer with the exact compiler input. There are no constructor
            arguments.
          </p>
        </>
      )}
      <FileLinks />
    </section>
  )
}
export function ReviewPanel({ r, busy, approve }: { r: Review; busy: string; approve: () => void }) {
  const [time, tick] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const expired = time - r.at > 90000
  const p = r.plan
  const approval = r.kind === 'approve'
  return (
    <>
      {p && (
        <div className="review-summary">
          <div>
            <Coin name={p.input} />
            <strong>
              {units(p.amount)} {p.input}
            </strong>
          </div>
          {approval ? (
            <span>Spending limit</span>
          ) : (
            <>
              <ArrowRight size={17} />
              <div>
                <Coin name={other(p.input)} />
                <strong>
                  {units(p.out)} {other(p.input)}
                </strong>
              </div>
            </>
          )}
        </div>
      )}
      <div className="detailbox">
        <Line label="Network">{NETWORK}</Line>
        <Line label="Wallet">
          <RefLink value={r.owner} />
        </Line>
        {p && approval ? (
          <>
            <Line label="Step">1 of 2 · Approve</Line>
            <Line label={p.input + ' contract'}>
              <RefLink value={tokenAddress(p.input)} />
            </Line>
            <Line label="Spender">
              <RefLink value={p.contract} />
            </Line>
          </>
        ) : p ? (
          <>
            <Line label="Step">2 of 2 · Direct swap</Line>
            <Line label="Minimum">
              {units(p.minOut)} {other(p.input)}
            </Line>
            <Line label="Swap destination">
              <RefLink value={p.contract} />
            </Line>
            <Line label="Deadline">{new Date(p.deadline * 1000).toLocaleTimeString()}</Line>
          </>
        ) : (
          <>
            <Line label="Contract">Counterflow.sol</Line>
            <Line label="Compiler">{version.split('+')[0]} · Cancun</Line>
            <Line label="Value">0 USDC</Line>
          </>
        )}
        <Line label="Est. network fee">≈ {fee(r.fee)}</Line>
        <Line label="Requested fee cap">{r.maxFee} USDC</Line>
      </div>
      <p className="small">
        {approval
          ? 'Approve this amount for Counterflow. The swap has its own signature and fee. Unused approval stays active.'
          : p
            ? 'The output is an estimate. Your wallet calls Counterflow directly. The approval stays active if you cancel or the swap fails.'
            : 'Your wallet creates one contract. No funds are transferred to the router.'}{' '}
        Check the final fee in your wallet.
      </p>
      {expired && !busy && <p className="problem">Review expired. Close this window and start again.</p>}
      <button className="primary" disabled={!!busy || expired} onClick={approve}>
        {busy || (approval ? 'Approve ' + p!.input : p ? 'Confirm swap' : 'Deploy on ' + NETWORK)}
      </button>
    </>
  )
}
export function Receipt({
  row,
  sim,
  close,
  next,
  busy,
}: {
  row?: RecordTx
  sim?: Plan
  close: () => void
  next?: () => void
  busy?: string
}) {
  const input = row?.input ?? sim!.input
  const deploy = row?.kind === 'deploy'
  const approval = row?.kind === 'approve'
  return (
    <>
      <div className="receipt-head">
        {sim ? <ReceiptText /> : <CircleCheck />}
        <strong>
          {sim
            ? 'Read-only simulation'
            : deploy
              ? 'Contract deployed'
              : approval
                ? 'Approval confirmed'
                : 'Swap confirmed'}
        </strong>
      </div>
      <div className="detailbox">
        {approval && (
          <>
            <Line label="Approved">
              {row.approved} {input}
            </Line>
            <Line label="Token contract">
              <RefLink value={tokenAddress(input)} />
            </Line>
          </>
        )}
        {!deploy && !approval && (
          <>
            <Line label="Paid">
              {row?.paid ?? units(sim!.amount)} {input}
            </Line>
            <Line label="Received">
              {row?.received ?? units(sim!.out)} {other(input)}
            </Line>
          </>
        )}
        {sim && (
          <>
            <Line label="Minimum">
              {units(sim.minOut)} {other(input)}
            </Line>
            <Line label="Liquidity">Uniswap v4 · Arc</Line>
          </>
        )}
        {row && (
          <>
            <Line label={approval ? 'Spender' : 'Contract'}>
              <RefLink value={row.contract} />
            </Line>
            <Line label="Transaction">
              <RefLink value={row.hash} tx />
            </Line>
            <Line label="Block">{row.block.toLocaleString('en-US')}</Line>
            <Line label="Network fee">{fee(row.gas)}</Line>
            {row.kind === 'swap' && row.data && (
              <Line label="Direct swap">
                <a
                  href={EXPLORER + '/address/' + row.contract + '?tab=txs'}
                  target="_blank"
                  rel="noreferrer"
                >
                  Transactions <ArrowUpRight size={14} />
                </a>
              </Line>
            )}
          </>
        )}
      </div>
      {sim ? (
        <p className="small">
          Arc simulated the approval and direct swap with a temporary balance and allowance
          {sim.contract === previewAddress ? ' and a simulated router' : ''}. No funds moved and no
          transaction was published.
        </p>
      ) : null}
      {deploy && (
        <>
          <p className="small">
            Saved in this browser. Keep the transaction hash to restore it elsewhere and verify the source
            later.
          </p>
          <FileLinks />
        </>
      )}
      {approval && (
        <p className="small">
          This transaction only set the spending limit.{' '}
          {next
            ? 'Review a fresh quote before signing the swap.'
            : 'Reconnect and enter the approved amount to continue if the allowance is still available.'}
        </p>
      )}
      <button className="primary" onClick={next ?? close} disabled={!!busy}>
        {busy || (next ? 'Review swap' : deploy ? 'Open swap' : 'Done')}
      </button>
    </>
  )
}
export function InfoPanel({ m, address }: { m?: Market; address: string }) {
  return (
    <>
      <h3>
        <ShieldCheck size={18} /> Execution
      </h3>
      <p>
        {TEST
          ? 'Counterflow uses a v4 pool on Arc Testnet. Test tokens have no monetary value.'
          : 'Counterflow compares two Uniswap v4 pools on Arc.'}{' '}
        Approve the exact amount on the token contract, then sign a separate swap directly with
        Counterflow. Each transaction has its own fee. An exact approval can be reused if you cancel or
        the swap reverts. The swap deadline only applies to the exchange.
      </p>
      <div className="detailbox">
        <Line label="USDC">
          <RefLink value={USDC} />
        </Line>
        <Line label="EURC">
          <RefLink value={EURC} />
        </Line>
        <Line label="Router">
          {address ? (
            <RefLink value={address} />
          ) : (
            <a href={DEPLOY}>
              Deploy <ArrowUpRight size={14} />
            </a>
          )}
        </Line>
      </div>
      <h3>
        <Globe2 size={17} /> Reference prices
      </h3>
      <p>
        Circle Swap Kit provides approximate USD values. Variational Omni supplies the EUR/USD mark, which
        may stay unchanged when FX markets close. Neither price is used to execute a swap.
      </p>
      <div className="detailbox">
        <Line label="Circle Swap Kit">{access(m)}</Line>
        {m?.circle && (
          <Line label="USD rates as of">{new Date(m.circle.fetchedAt).toLocaleTimeString()}</Line>
        )}
        <Line label="Omni mark">
          <a href="https://omni.variational.io/swap/EURUSDS" target="_blank" rel="noreferrer">
            {m?.omni?.toFixed(5) ?? 'Unavailable'} <ExternalLink size={14} />
          </a>
        </Line>
      </div>
      <p className="small">
        <Info size={14} /> This independent app is unaudited. No wallet access is required for
        simulations.
      </p>
    </>
  )
}

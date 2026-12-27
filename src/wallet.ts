import { getAddress, toQuantity, formatUnits } from 'ethers'
import {
  ARC,
  TEST,
  NETWORK,
  published,
  ownDeployment,
  EXPLORER,
  RPC,
  balances,
  bytecode,
  rpc,
  allowance,
  approveTx,
  swapTx,
  minimum,
  nowSec,
  checkCode,
  checkApprovalResult,
  checkSwapResult,
  runtime,
  confirmed,
} from './protocol.ts'
import type { Tx, Plan, Quote, Pending, RecordTx } from './protocol.ts'

type Provider = {
  request(request: { method: string; params?: unknown[] }): Promise<any>
  on?(event: string, handler: () => void): void
  removeListener?(event: string, handler: () => void): void
}
export type Injected = { provider: Provider; name: string }
export type Wallet = Injected & { address: string }
declare global {
  interface Window {
    ethereum?: Provider & { providers?: Provider[] }
  }
}
export const KEY = 'counterflow:' + ARC + ':'
export const pendingKey = KEY + 'pending'
const stored = KEY + 'contract',
  historyKey = KEY + 'receipts'
export function getSaved<T>(key: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial
  } catch {
    return initial
  }
}
export function archive(row: RecordTx) {
  const prior = getSaved<RecordTx[]>(historyKey, []).filter((r) => r.hash !== row.hash)
  if (row.kind === 'deploy') localStorage.setItem(stored, row.contract)
  localStorage.setItem(historyKey, JSON.stringify([row, ...prior].slice(0, 40)))
}
export function savedAddress() {
  return (
    (TEST
      ? import.meta.env?.VITE_COUNTERFLOW_TESTNET_ADDRESS
      : import.meta.env?.VITE_COUNTERFLOW_ADDRESS) ||
    localStorage.getItem(stored) ||
    (!ownDeployment && published?.contract) ||
    ''
  ).trim()
}
export function historyRows() {
  return getSaved<RecordTx[]>(historyKey, [])
}

export function providers(announce: (list: Injected[]) => void) {
  const found: Injected[] = []
  const collect = (e: Event) => {
    const { info, provider } = (e as CustomEvent).detail ?? {}
    if (!provider?.request || !info?.name || found.some((p) => p.provider === provider)) return
    found.push({ provider, name: String(info.name).slice(0, 32) })
    announce([...found])
  }
  window.addEventListener('eip6963:announceProvider', collect)
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  if (!found.length && window.ethereum) {
    const choices = window.ethereum.providers ?? [window.ethereum]
    announce(
      choices.map((provider, i) => ({
        name: choices.length === 1 ? 'Browser wallet' : 'Wallet ' + (i + 1),
        provider,
      })),
    )
  }
  return () => window.removeEventListener('eip6963:announceProvider', collect)
}
const chainId = toQuantity(ARC)
export async function connect(device: Injected): Promise<Wallet> {
  const { provider } = device
  const allowed = await provider.request({ method: 'eth_requestAccounts' })
  if (!allowed[0]) throw Error('Choose a wallet account and try again.')
  const switchToArc = () =>
    provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] })
  const chain = async () => Number(await provider.request({ method: 'eth_chainId' }))
  if ((await chain()) !== ARC) {
    try {
      await switchToArc()
    } catch (e: any) {
      if ((e?.data?.originalError?.code ?? e?.code) !== 4902) throw e
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId,
            chainName: NETWORK,
            nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
            rpcUrls: [RPC],
            blockExplorerUrls: [EXPLORER],
          },
        ],
      })
      if ((await chain()) !== ARC) await switchToArc()
    }
  }
  const wallet = { ...device, address: getAddress(allowed[0]) }
  await assertWallet(wallet)
  return wallet
}
async function assertWallet(w: Wallet) {
  const chain = await w.provider.request({ method: 'eth_chainId' })
  const [addr] = await w.provider.request({ method: 'eth_accounts' })
  if (Number(chain) !== ARC || !addr || getAddress(addr) !== w.address)
    throw Error('Your account or network changed. Reconnect on ' + NETWORK + '.')
}
type Request = { owner: string; kind: Pending['kind']; plan?: Plan; at: number }
type Limits = { gas: string; maxFeePerGas: string; maxPriorityFeePerGas: string }
export type Review = Request & { fee: string; maxFee: string; limits: Limits }
function transaction(r: Request): Tx {
  if (r.kind === 'deploy') return { from: r.owner, data: bytecode }
  if (r.kind === 'approve') return approveTx(r.plan!, r.owner)
  return swapTx(r.plan!, r.owner)
}
async function preflight(r: Request) {
  const tx = transaction(r)
  if (r.plan) {
    const plan = r.plan
    const [, allowed] = await Promise.all([
      checkCode(plan.contract),
      allowance(r.owner, plan.input, plan.contract),
    ])
    if ((r.kind === 'swap') !== (allowed === plan.amount))
      throw Error('Allowance changed. Close this window and review the next step again.')
  }
  const [result, gas, price, tip, code, balance, chain] = await Promise.all([
    rpc('eth_call', [tx, 'latest']),
    rpc('eth_estimateGas', [tx]),
    rpc('eth_gasPrice'),
    rpc('eth_maxPriorityFeePerGas'),
    rpc('eth_getCode', [tx.from, 'latest']),
    rpc('eth_getBalance', [tx.from, 'latest']),
    rpc('eth_chainId'),
  ])
  if (Number(chain) !== ARC) throw Error('Incorrect RPC network.')
  if (code !== '0x' && !/^0xef0100[0-9a-f]{40}$/i.test(code))
    throw Error('Select an account that signs directly on Arc.')
  if (r.kind === 'approve') checkApprovalResult(result)
  else if (r.plan) checkSwapResult(result, r.plan)
  else if (result !== runtime)
    throw Error('Unexpected deployment result. Please check the contract build.')
  const gasLimit = (BigInt(gas) * 120n + 99n) / 100n
  const priceCap = BigInt(price)
  const priority = BigInt(tip)
  if (priceCap <= 0n || priority < 0n || priority > priceCap)
    throw Error('Invalid Arc fee quote. Please review again.')
  const maximum = gasLimit * priceCap
  const amount = r.plan?.input === 'USDC' ? r.plan.amount * 10n ** 12n : 0n
  if (BigInt(balance) < amount + maximum)
    throw Error('Keep enough USDC in this wallet for Arc network fees.')
  return {
    fee: formatUnits(BigInt(gas) * priceCap, 18),
    maxFee: formatUnits(maximum, 18),
    limits: {
      gas: toQuantity(gasLimit),
      maxFeePerGas: toQuantity(priceCap),
      maxPriorityFeePerGas: toQuantity(priority),
    },
  }
}
export async function review(
  w: Wallet,
  swap?: { q: Quote; bps: number; contract: string; kind: 'approve' | 'swap' },
): Promise<Review> {
  await assertWallet(w)
  const r: Request = { owner: w.address, kind: swap?.kind ?? 'deploy', at: Date.now() }
  if (swap) {
    const { q, bps, contract } = swap
    if (Date.now() - q.at > 45000) throw Error('Refresh the quote before reviewing.')
    const funds = await balances(w.address)
    if (funds[q.input] < q.amount) throw Error('Insufficient ' + q.input + ' on ' + NETWORK + '.')
    r.plan = { ...q, minOut: minimum(q.out, bps), contract, deadline: nowSec() + 180 }
  }
  return { ...r, ...(await preflight(r)) }
}
export async function sign(w: Wallet, r: Review): Promise<Pending> {
  const send = async () => {
    if (getSaved(pendingKey, null)) throw Error('A previous transaction is still pending. Open Activity.')
    if (r.kind === 'deploy' && savedAddress()) throw Error('This browser already has a deployment.')
    if (w.address !== r.owner || Date.now() - r.at > 90000)
      throw Error('Review expired or account changed. Start again.')
    if (r.plan && r.plan.contract !== getAddress(savedAddress()))
      throw Error('Contract changed. Please start again.')
    // Fail before requesting a signature if recovery data cannot be saved.
    localStorage.setItem(KEY + 'test', '1')
    localStorage.removeItem(KEY + 'test')
    const { limits } = await preflight(r)
    if (
      BigInt(limits.gas) * BigInt(limits.maxFeePerGas) >
        BigInt(r.limits.gas) * BigInt(r.limits.maxFeePerGas) ||
      BigInt(limits.maxPriorityFeePerGas) > BigInt(r.limits.maxPriorityFeePerGas)
    )
      throw Error('Network fees changed. Review the fee again.')
    await assertWallet(w)
    if (Date.now() - r.at > 90000) throw Error('Review expired. Please start again.')
    const tx = transaction(r)
    const hash = String(
      await w.provider.request({
        method: 'eth_sendTransaction',
        params: [
          {
            ...tx,
            chainId,
            ...limits,
            value: '0x0',
          },
        ],
      }),
    ).toLowerCase()
    if (!/^0x[0-9a-f]{64}$/.test(hash))
      throw Error('Missing transaction hash. Check your wallet before retrying.')
    const pending: Pending = {
      hash,
      from: w.address,
      kind: r.kind,
      contract: r.plan?.contract,
      data: r.plan ? tx.data : undefined,
      created: Date.now(),
    }
    try {
      localStorage.setItem(pendingKey, JSON.stringify(pending))
    } catch {
      throw Error('Copy the transaction hash before leaving this page. ' + hash)
    }
    return pending
  }
  return navigator.locks
    ? navigator.locks.request(KEY + 'signature', { ifAvailable: true }, (lock) => {
        if (!lock) throw Error('Another tab has a signature request open.')
        return send()
      })
    : send()
}
export async function follow(p: Pending, attempts = 25) {
  for (let i = 0; i < attempts; i++) {
    let row
    try {
      row = await confirmed(p)
    } catch (e) {
      if ((e as Error).message.includes('reverted on Arc')) clearPending(p)
      throw e
    }
    if (row) {
      archive(row)
      clearPending(p)
      return row
    }
    if (i + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 1500))
  }
  throw Error('Confirmation pending. Open Activity to check the transaction again.')
}
export function clearPending(p: Pending) {
  if (getSaved<Pending | null>(pendingKey, null)?.hash === p.hash) localStorage.removeItem(pendingKey)
}

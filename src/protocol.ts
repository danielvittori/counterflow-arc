import {
  AbiCoder,
  Interface,
  formatUnits,
  getAddress,
  getCreateAddress,
  keccak256,
  parseUnits,
  toBeHex,
  toQuantity,
  ZeroAddress,
} from 'ethers'
import artifact from '../generated/Counterflow.json' with { type: 'json' }
import mainnet from '../deployments/mainnet.json' with { type: 'json' }
import testnet from '../deployments/testnet.json' with { type: 'json' }

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
export const TEST =
  typeof location === 'undefined'
    ? !process.argv.includes('--mainnet')
    : (query.get('deploy') ?? query.get('network')) !== 'mainnet'
export const ARC = TEST ? 5042002 : 5042
export const published = [testnet, mainnet].find((deployment) => deployment.chainId === ARC)
export const ownDeployment =
  query.get('deploy') === (TEST ? 'testnet' : 'mainnet') && query.get('new') === '1'
export const NETWORK = TEST ? 'Arc Testnet' : 'Arc Mainnet'
export const HOME = TEST ? '/' : '/?network=mainnet'
export const DEPLOY = TEST ? '/?deploy=testnet' : '/?deploy=mainnet'
export const RPC = TEST ? 'https://rpc.testnet.arc.io' : 'https://rpc.mainnet.arc.io'
export const EXPLORER = TEST ? 'https://explorer.testnet.arc.io' : 'https://explorer.arc.io'
export const USDC = '0x3600000000000000000000000000000000000000'
export const EURC = TEST
  ? '0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a'
  : '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1'
export const BATCH = '0x522fAf9A91c41c443c66765030741e4AaCe147D0'
export const MANAGER = '0x8366a39CC670B4001A1121B8F6A443A643e40951'
export const QUOTER = '0x8Dc178eFB8111BB0973Dd9d722ebeFF267c98F94'
export const pools = TEST
  ? [[500, 10]]
  : [
      [500, 10],
      [180, 2],
    ]
export const { runtime, bytecode, version } = artifact
export const router = new Interface(artifact.abi)
export const token = new Interface([
  'function balanceOf(address) view returns(uint256)',
  'function allowance(address owner,address spender) view returns(uint256)',
  'function approve(address spender,uint256 amount) returns(bool)',
  'event Approval(address indexed owner,address indexed spender,uint256 value)',
  'event Transfer(address indexed from,address indexed to,uint256 amount)',
])
export const quoter = new Interface([
  'function quoteExactInputSingle(((address,address,uint24,int24,address),bool,uint128,bytes)) returns(uint256,uint256)',
])
export const batch = new Interface([
  'function aggregate3((address,bool,bytes)[]) returns((bool,bytes)[])',
])
const demoUser = toBeHex(0xc0ffee21, 20)
export const previewAddress = getAddress(toBeHex(0xc0ffee23, 20))
export type Direction = 'USDC' | 'EURC'
export type Quote = {
  input: Direction
  amount: bigint
  out: bigint
  pool: number
  at: number
  compared: number
  routes: { pool: number; out: bigint }[]
}
export type Plan = Quote & { minOut: bigint; deadline: number; contract: string }
export type Tx = { from: string; to?: string; data: string }
export const other = (dir: Direction) => (dir === 'USDC' ? 'EURC' : 'USDC')
export const tokenAddress = (dir: Direction) => (dir === 'USDC' ? USDC : EURC)
export const units = (amount: bigint) => formatUnits(amount, 6).replace(/\.0$/, '')
export const nowSec = () => Math.floor(Date.now() / 1000)
export const compact = (address: string) => address.slice(0, 6) + '…' + address.slice(-4)
export function amountOf(raw: string) {
  if (!/^(?:\d{1,10}(?:\.\d{0,6})?|\.\d{1,6})$/.test(raw)) return 0n
  return parseUnits(raw, 6)
}
export function minimum(out: bigint, bps: number) {
  if (!Number.isInteger(bps) || bps < 0 || bps > 100 || out <= 0n)
    throw Error('Invalid slippage or quote.')
  // Round up so rounding cannot increase the user's loss tolerance.
  return (out * BigInt(10000 - bps) + 9999n) / 10000n
}
let seq = 0
export async function rpc(method: string, params: unknown[] = [], retry = true): Promise<any> {
  if (
    ![
      'eth_getTransactionByHash',
      'eth_getTransactionReceipt',
      'eth_chainId',
      'eth_getCode',
      'eth_getBalance',
      'eth_call',
      'eth_estimateGas',
      'eth_gasPrice',
      'eth_maxPriorityFeePerGas',
    ].includes(method)
  )
    throw Error('Read-only RPC.')
  const requestId = ++seq
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: requestId }),
    signal: AbortSignal.timeout(12500),
  })
  if (res.status === 429 && retry) {
    await new Promise((r) => setTimeout(r, 1600))
    return rpc(method, params, false)
  }
  if (!res.ok) throw Error('Arc RPC is unavailable. Try again shortly.')
  const r = await res.json()
  if (r.error?.code === -32005) {
    if (retry) {
      await new Promise((r) => setTimeout(r, 1600))
      return rpc(method, params, false)
    }
    throw Error('Arc is busy. Please retry in a few seconds.')
  }
  if (r.error || r.id !== requestId || !('result' in r))
    throw Error(r.error?.message?.slice(0, 180) || 'Invalid Arc RPC response.')
  return r.result
}
const aggregate = (calls: unknown[]) => batch.encodeFunctionData('aggregate3', [calls])
const decode = (result: string) => batch.decodeFunctionResult('aggregate3', result)[0]
export async function getQuote(input: Direction, amount: bigint): Promise<Quote> {
  const [quote] = await quoteSizes(input, [amount])
  if (!quote) throw Error('No route for this amount. Try a different size.')
  return quote
}

// Use one read so every size and pool sees the same state, even in a moving market.
export async function quoteSizes(input: Direction, sizes: bigint[]): Promise<(Quote | undefined)[]> {
  if (!sizes.length || sizes.some((n) => n <= 0n || n >= 1n << 127n)) throw Error('Enter a valid amount.')
  const calls = sizes.flatMap((amount) =>
    pools.map(([fee, tick]) => [
      QUOTER,
      true,
      quoter.encodeFunctionData('quoteExactInputSingle', [
        [[USDC, EURC, fee, tick, ZeroAddress], input === 'USDC', amount, '0x'],
      ]),
    ]),
  )
  const result = await rpc('eth_call', [{ from: demoUser, to: BATCH, data: aggregate(calls) }, 'latest'])
  const all = decode(result)
  if (all.length !== calls.length) throw Error('Missing pool data.')
  const at = Date.now()
  return sizes.map((amount, slot) => {
    const rows = all.slice(slot * pools.length, (slot + 1) * pools.length)
    const routes: Quote['routes'] = []
    let pool = -1,
      out = 0n
    for (const [index, [success, data]] of rows.entries()) {
      if (!success || data === '0x') continue
      const [n] = quoter.decodeFunctionResult('quoteExactInputSingle', data)
      if (n > 0n) routes.push({ pool: index, out: n })
      if (n > out) {
        pool = index
        out = n
      }
    }
    if (out === 0n) return undefined
    return { input, amount, out, pool, at, compared: routes.length, routes }
  })
}
export async function balances(address: string): Promise<Record<Direction, bigint>> {
  const owner = getAddress(address)
  const data = aggregate(
    [USDC, EURC].map((t) => [t, false, token.encodeFunctionData('balanceOf', [owner])]),
  )
  const rows = decode(await rpc('eth_call', [{ from: demoUser, to: BATCH, data }, 'latest']))
  const [u, e] = Array.from(
    rows,
    (item: any) => token.decodeFunctionResult('balanceOf', item[1])[0] as bigint,
  )
  return { USDC: u, EURC: e }
}
export async function allowance(owner: string, input: Direction, contract: string): Promise<bigint> {
  const data = token.encodeFunctionData('allowance', [getAddress(owner), getAddress(contract)])
  const result = await rpc('eth_call', [{ to: tokenAddress(input), data }, 'latest'])
  return token.decodeFunctionResult('allowance', result)[0]
}
export function approveTx(p: Plan, account: string): Tx {
  return {
    from: getAddress(account),
    to: tokenAddress(p.input),
    data: token.encodeFunctionData('approve', [getAddress(p.contract), p.amount]),
  }
}
export function swapTx(p: Plan, account: string): Tx {
  return {
    from: getAddress(account),
    to: getAddress(p.contract),
    data: router.encodeFunctionData('swap', [p.input === 'USDC', p.pool, p.amount, p.minOut, p.deadline]),
  }
}
// Reconstruct previously signed batches only when checking old receipts.
function legacyBatch(p: Plan, account: string): Tx {
  const approval = approveTx(p, account)
  const swap = swapTx(p, account)
  return {
    from: swap.from,
    to: BATCH,
    data: aggregate([
      [approval.to, false, approval.data],
      [swap.to, false, swap.data],
    ]),
  }
}
export function checkApprovalResult(raw: string) {
  if (!token.decodeFunctionResult('approve', raw)[0]) throw Error('Exact approval failed.')
}
export function checkSwapResult(raw: string, p: Plan): bigint {
  const [out] = router.decodeFunctionResult('swap', raw)
  if (out < p.minOut) throw Error('The market moved. Refresh the quote.')
  return out
}
// eth_call only. The placeholder and token overrides are never used by the wallet.
export function simulation(q: Quote, bps: number, contract?: string) {
  const plan = {
    ...q,
    minOut: minimum(q.out, bps),
    deadline: nowSec() + 180,
    contract: contract || previewAddress,
  }
  const overrides: Record<string, unknown> = {
    [demoUser]: { balance: toQuantity((q.amount + 1000000n) * 10n ** 12n) },
  }
  if (!contract) overrides[previewAddress] = { code: runtime }
  // Independent eth_call requests do not persist state. Supply only the simulated
  // owner's exact allowance in the second call (Circle allowance mapping at slot 10).
  const slot = (address: string, index: string | number) =>
    keccak256(AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [address, index]))
  const amount = toBeHex(q.amount, 32)
  const stateDiff = { [slot(plan.contract, slot(demoUser, 10))]: amount }
  if (q.input === 'EURC') stateDiff[slot(demoUser, 9)] = amount
  overrides[tokenAddress(q.input)] = { stateDiff }
  return {
    plan,
    approval: approveTx(plan, demoUser),
    params: [swapTx(plan, demoUser), 'latest', overrides],
  }
}
export async function simulate(q: Quote, bps: number, contract?: string) {
  if (contract) await checkCode(contract)
  const { plan, approval, params } = simulation(q, bps, contract)
  checkApprovalResult(await rpc('eth_call', [approval, 'latest']))
  return { ...plan, out: checkSwapResult(await rpc('eth_call', params), plan) }
}
export async function checkCode(address: string) {
  const a = getAddress(address)
  const code = await rpc('eth_getCode', [a, 'latest'])
  if (code !== runtime)
    throw Error(
      'The address does not match this build of Counterflow on ' + NETWORK + '. Check the deployment.',
    )
  return a
}
export type Pending = {
  hash: string
  from: string
  kind: 'deploy' | 'approve' | 'swap'
  contract?: string
  data?: string
  created: number
}
export type RecordTx = Pending & {
  contract: string
  block: number
  paid: string
  received: string
  approved?: string
  gas: string
  input: Direction
}
export async function confirmed(p: Pending, { directOnly = false } = {}): Promise<RecordTx | null> {
  if (!/^0x[0-9a-f]{64}$/i.test(p.hash))
    throw Error('Enter the 66-character deployment transaction hash.')
  const receipt = await rpc('eth_getTransactionReceipt', [p.hash])
  if (!receipt) return null
  if (receipt.transactionHash !== p.hash) throw Error('The receipt belongs to a different transaction.')
  if (receipt.status === '0x0' || receipt.status === 0)
    throw Error('The transaction reverted on Arc. Network fees may apply.')
  if (receipt.status !== '0x1' && receipt.status !== 1)
    throw Error('Unknown transaction status. Try again shortly.')
  const tx = await rpc('eth_getTransactionByHash', [p.hash])
  if (
    !tx ||
    tx.hash !== p.hash ||
    !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash) ||
    tx.blockHash !== receipt.blockHash ||
    !Number.isSafeInteger(Number(receipt.blockNumber)) ||
    Number(receipt.blockNumber) <= 0 ||
    (tx.blockNumber !== undefined && Number(tx.blockNumber) !== Number(receipt.blockNumber)) ||
    getAddress(tx.from) !== getAddress(receipt.from) ||
    (p.from && getAddress(tx.from) !== getAddress(p.from)) ||
    BigInt(tx.value) !== 0n ||
    Number(tx.chainId) !== ARC
  )
    throw Error('Cannot confirm the sender or network.')
  const from = getAddress(receipt.from)
  const gas = formatUnits(BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice), 18)
  const base = { ...p, from, block: Number(receipt.blockNumber), gas }
  if (p.kind === 'deploy') {
    if (
      tx.to ||
      receipt.to ||
      !receipt.contractAddress ||
      tx.input !== bytecode ||
      getCreateAddress({ from, nonce: tx.nonce }) !== getAddress(receipt.contractAddress)
    )
      throw Error('This is not a Counterflow deployment.')
    const contract = await checkCode(receipt.contractAddress)
    return { ...base, contract, paid: '0', received: '0', input: 'USDC' }
  }
  const contract = await checkCode(p.contract!)
  if (directOnly && (!tx.to || !receipt.to || getAddress(tx.to) !== contract))
    throw Error('Enter a direct swap with the published Counterflow contract.')
  const target = getAddress(tx.to)
  if (target !== getAddress(receipt.to) || (p.data !== undefined && tx.input !== p.data))
    throw Error('The transaction differs from the reviewed request.')
  if (p.kind === 'approve') {
    if (!p.data || (target !== USDC && target !== EURC)) throw Error('Unexpected approval target.')
    const [spender, amount] = token.decodeFunctionData('approve', tx.input)
    const event = receipt.logs.filter(
      (log: any) =>
        getAddress(log.address) === target && log.topics[0] === token.getEvent('Approval')!.topicHash,
    )
    if (spender !== contract || amount <= 0n || event.length !== 1)
      throw Error('Cannot confirm the token approval.')
    const [owner, operator, value] = token.parseLog(event[0])!.args
    if (owner !== from || operator !== contract || value !== amount)
      throw Error('Approval does not match the reviewed amount or spender.')
    return {
      ...base,
      contract,
      input: target === USDC ? 'USDC' : 'EURC',
      paid: '0',
      received: '0',
      approved: units(amount),
    }
  }
  // Old pending swaps did not store their calldata and used Multicall3From.
  const legacy = target === BATCH && p.data === undefined
  if (!legacy && target !== contract) throw Error('Unexpected transaction target.')
  if (
    !Array.isArray(receipt.logs) ||
    receipt.logs.some(
      (log: any) =>
        log.removed ||
        (log.transactionHash != null && log.transactionHash !== p.hash) ||
        (log.blockHash != null && log.blockHash !== receipt.blockHash),
    )
  )
    throw Error('The swap logs do not match this transaction.')
  const event = receipt.logs.filter(
    (log: any) =>
      getAddress(log.address) === contract && log.topics[0] === router.getEvent('Swapped')!.topicHash,
  )
  if (event.length !== 1) throw Error('No unique swap event in the receipt.')
  const [trader, dir, index, amount, out] = router.parseLog(event[0])!.args
  const input: Direction = dir ? 'USDC' : 'EURC'
  const swapData = legacy ? batch.decodeFunctionData('aggregate3', tx.input)[0][1][2] : tx.input
  const [, , , minOut, deadline] = router.decodeFunctionData('swap', swapData)
  const expected = (legacy ? legacyBatch : swapTx)(
    {
      contract,
      input,
      pool: Number(index),
      amount,
      minOut,
      out,
      deadline: Number(deadline),
      at: 0,
      compared: 0,
      routes: [],
    },
    from,
  )
  const transfer = (asset: string, a: string, b: string, n: bigint) => {
    const logs = receipt.logs.filter(
      (log: any) =>
        getAddress(log.address) === asset && log.topics[0] === token.getEvent('Transfer')!.topicHash,
    )
    if (logs.length !== 1) return false
    const args = token.parseLog(logs[0])!.args
    return args[0] === a && args[1] === b && args[2] === n
  }
  if (
    trader !== from ||
    out < minOut ||
    expected.data !== tx.input ||
    !transfer(dir ? USDC : EURC, from, MANAGER, amount) ||
    !transfer(dir ? EURC : USDC, MANAGER, from, out)
  )
    throw Error('The swap could not be reconciled with token transfers.')
  return {
    ...base,
    contract,
    input,
    data: legacy ? undefined : tx.input,
    paid: units(amount),
    received: units(out),
  }
}

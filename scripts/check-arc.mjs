import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { formatUnits, toBeHex } from 'ethers'
import {
  rpc,
  ARC,
  NETWORK,
  confirmed,
  published,
  router,
  USDC,
  EURC,
  MANAGER,
  bytecode,
  runtime,
  simulate,
  getQuote,
  other,
  units,
} from '../src/protocol.ts'
assert.equal(Number(await rpc('eth_chainId')), ARC)
const deployment = { from: toBeHex(0xc0ffee21, 20), data: bytecode }
assert.equal(await rpc('eth_call', [deployment, 'latest']), runtime)
const gas = BigInt(await rpc('eth_estimateGas', [deployment]))
const fee = gas * BigInt(await rpc('eth_gasPrice'))
console.log(
  NETWORK,
  'read-only creation check passed. Estimated deployment fee',
  formatUnits(fee, 18),
  'USDC',
)
if (published) {
  const receipt = await confirmed({
    kind: 'deploy',
    hash: published.hash,
    from: published.from,
    created: Date.now(),
  })
  assert.equal(receipt?.contract, published.contract)
  assert.equal(receipt.block, published.block)
  for (const [name, expected] of Object.entries({ USDC, EURC, MANAGER })) {
    const tx = { to: published.contract, data: router.encodeFunctionData(name) }
    const raw = await rpc('eth_call', [tx, 'latest'])
    assert.equal(router.decodeFunctionResult(name, raw)[0], expected)
  }
  console.log('Confirmed deployment and token addresses', receipt.contract, 'at block', receipt.block)
}
for (const input of ['USDC', 'EURC']) {
  await wait(1400)
  const q = await getQuote(input, 1000000n)
  const sim = await simulate(q, 30, published?.contract)
  assert(sim.out >= sim.minOut)
  console.log(
    '1',
    input,
    '→',
    units(sim.out),
    other(input),
    'via pool',
    q.pool,
    'of',
    q.compared,
    'quoted. Minimum',
    units(sim.minOut),
  )
}

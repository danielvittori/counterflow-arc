import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { getMarket } from '../api/market.mjs'
import {
  amountOf,
  minimum,
  simulation,
  token,
  router,
  USDC,
  EURC,
  ARC,
  BATCH,
  checkSwapResult,
  checkApprovalResult,
  rpc,
  TEST,
  bytecode,
  runtime,
} from '../src/protocol.ts'
import solc from 'solc'

test('testnet is the default, with exact six-decimal amounts and rounded-up minimum output', async () => {
  assert.equal(ARC, 5042002)
  assert(TEST)
  assert.equal(amountOf('.003'), 3000n)
  assert.equal(amountOf('0.000001'), 1n)
  for (const s of ['0', '123abc', '-2', '0.0000001', '1e9', 'NaN', '', '0x10'])
    assert.equal(amountOf(s), 0n)
  assert.equal(minimum(1n, 30), 1n)
  assert.equal(minimum(1234567n, 30), 1230864n)
  assert.throws(() => minimum(1n, 500))
  await assert.rejects(rpc('eth_sendTransaction', []), /Read-only/)
})
test('the preview checks one exact token approval and a separate direct swap', () => {
  for (const input of ['USDC', 'EURC']) {
    const { plan, params, approval } = simulation(
      { input, pool: 0, amount: 123000n, out: 103010n, at: 1, compared: 1 },
      30,
    )
    assert.equal(params[0].to, plan.contract)
    assert.notEqual(params[0].to, BATCH)
    assert.equal(approval.to, input === 'USDC' ? USDC : EURC)
    assert.equal(approval.from, params[0].from)
    const [spender, amount] = token.decodeFunctionData('approve', approval.data)
    assert.equal(spender, params[0].to)
    assert.equal(amount, 123000n)
    const [dir, pool, amountIn, minOut] = router.decodeFunctionData('swap', params[0].data)
    assert.equal(dir, input === 'USDC')
    assert.equal(pool, 0n)
    assert.equal(amountIn, amount)
    assert.equal(minOut, plan.minOut)
    assert.doesNotThrow(() => checkApprovalResult(token.encodeFunctionResult('approve', [true])))
    assert.throws(() => checkApprovalResult(token.encodeFunctionResult('approve', [false])))
    assert.equal(checkSwapResult(router.encodeFunctionResult('swap', [plan.out]), plan), plan.out)
    assert.throws(() => checkSwapResult(router.encodeFunctionResult('swap', [plan.minOut - 1n]), plan))
  }
})
test('exact standard JSON recompiles the deployment and runtime served by the site', () => {
  const text = readFileSync('public/verify/Counterflow.standard.json', 'utf8')
  assert.equal(text, readFileSync('generated/input.json', 'utf8'))
  const evm = JSON.parse(solc.compile(text)).contracts['contracts/Counterflow.sol'].Counterflow.evm
  assert.equal('0x' + evm.bytecode.object, bytecode)
  assert.equal('0x' + evm.deployedBytecode.object, runtime)
})
test('each key only reaches Circle on its own network, never Omni or the client', async () => {
  for (const testnet of [true, false]) {
    let keys = 0
    const key = (testnet ? 'TEST' : 'LIVE') + '_API_KEY:dummy'
    const fake = async (url, opt) => {
      const u = new URL(url)
      if (u.hostname === 'api.circle.com') {
        assert.equal(opt.headers.Authorization, 'Bearer ' + key)
        keys++
        const chain = testnet ? 'Arc_Testnet' : 'Arc'
        assert.equal(u.searchParams.get('chain'), chain)
        const tokens = Object.fromEntries(
          u.searchParams
            .get('addresses')
            .split(',')
            .map((addr) => [addr, { fetchedAt: Date.now(), priceUSD: '1' }]),
        )
        return Response.json({ rates: { [chain]: tokens }, ignore: key })
      }
      assert.equal(opt.headers.Authorization, undefined)
      return Response.json({ listings: [{ ticker: 'EURUSD-SWAP', mark_price: '1.06' }] })
    }
    const result = await getMarket(key, fake, testnet)
    assert.equal(result.access, 'key')
    assert.equal(result.circle.EURC, 1)
    assert.equal(result.omni, 1.06)
    assert(!JSON.stringify(result).includes(key))
    assert.equal((await getMarket(key, fake, !testnet)).access, 'key-error')
    assert.equal(keys, 1)
  }
})

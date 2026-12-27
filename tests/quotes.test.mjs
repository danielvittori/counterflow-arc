import assert from 'node:assert/strict'
import { test } from 'node:test'

// Use the two-pool configuration without changing the default for other imports.
process.argv.push('--mainnet')
const { batch, BATCH, getQuote, quoteSizes, pools, quoter, QUOTER } =
  await import('../src/protocol.ts?quotes').finally(() => process.argv.pop())

const success = (out) => [true, quoter.encodeFunctionResult('quoteExactInputSingle', [out, 100000n])]
const failed = [false, '0xdeadbeef']

function mockBatch(t, rows) {
  const result = batch.encodeFunctionResult('aggregate3', [rows])
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const { id, method, params } = JSON.parse(body)
    assert.equal(method, 'eth_call')
    assert.equal(params[0].to, BATCH)
    assert.equal(params[1], 'latest')
    return Response.json({ id, result })
  })
  t.after(() => assert.equal(fetch.mock.callCount(), 1))
  return fetch
}

test('one batch quotes the full input on both pools and retains pool order when the second wins', async (t) => {
  const amount = 9_100_000_000_000_001n
  const fetch = mockBatch(t, [success(amount), success(amount + 1n)])
  const quote = await getQuote('EURC', amount)
  const { params } = JSON.parse(fetch.mock.calls[0].arguments[1].body)
  const [calls] = batch.decodeFunctionData('aggregate3', params[0].data)
  assert.equal(calls.length, 2)
  for (const [index, [target, allowFailure, data]] of calls.entries()) {
    assert.equal(target, QUOTER)
    assert.equal(allowFailure, true)
    const [[key, usdcIn, amountIn]] = quoter.decodeFunctionData('quoteExactInputSingle', data)
    assert.deepEqual([key[2], key[3]], pools[index].map(BigInt))
    assert.equal(usdcIn, false)
    assert.equal(amountIn, amount)
  }
  assert.equal(quote.input, 'EURC')
  assert.equal(quote.amount, amount)
  assert.equal(quote.pool, 1)
  assert.equal(quote.out, amount + 1n)
  assert.equal(quote.compared, 2)
  assert.deepEqual(quote.routes, [
    { pool: 0, out: amount },
    { pool: 1, out: amount + 1n },
  ])
})

for (const second of [89n, 90n]) {
  const reason = second === 90n ? 'tie' : 'lower output from the second pool'
  test(`keeps both routes and selects the first pool on a ${reason}`, async (t) => {
    mockBatch(t, [success(90n), success(second)])
    const quote = await getQuote('USDC', 100n)
    assert.equal(quote.pool, 0)
    assert.equal(quote.out, 90n)
    assert.equal(quote.compared, 2)
    assert.deepEqual(quote.routes, [
      { pool: 0, out: 90n },
      { pool: 1, out: second },
    ])
  })
}

for (const [name, row] of [
  ['failed', failed],
  ['empty', [true, '0x']],
  ['zero-output', success(0n)],
]) {
  test(`skips ${name} results without renumbering the remaining pool`, async (t) => {
    mockBatch(t, [row, success(90n)])
    const quote = await getQuote('USDC', 100n)
    assert.equal(quote.pool, 1)
    assert.equal(quote.out, 90n)
    assert.equal(quote.compared, 1)
    assert.deepEqual(quote.routes, [{ pool: 1, out: 90n }])
  })
}

test('no positive result preserves the no-route error', async (t) => {
  mockBatch(t, [failed, success(0n)])
  await assert.rejects(getQuote('USDC', 100n), /No route for this amount\. Try a different size\./)
})

test('an incomplete batch still fails even when the first row is usable', async (t) => {
  mockBatch(t, [success(90n)])
  await assert.rejects(getQuote('USDC', 100n), /Missing pool data\./)
})

test('market comparison uses a single state for both pools at all sizes and isolates unavailable sizes', async (t) => {
  const fetch = mockBatch(t, [success(93n), success(94n), failed, failed, success(905n), success(901n)])
  const sizes = [100n, 500n, 1000n]
  const [small, middle, large] = await quoteSizes('USDC', sizes)
  const { params } = JSON.parse(fetch.mock.calls[0].arguments[1].body)
  const [calls] = batch.decodeFunctionData('aggregate3', params[0].data)
  assert.deepEqual(
    calls.map((c) => quoter.decodeFunctionData('quoteExactInputSingle', c[2])[0][2]),
    sizes.flatMap((n) => [n, n]),
  )
  assert.equal(small.out, 94n)
  assert.equal(small.pool, 1)
  assert.equal(middle, undefined)
  assert.equal(large.pool, 0)
  assert.equal(large.out, 905n)
  assert.equal(small.at, large.at)
})

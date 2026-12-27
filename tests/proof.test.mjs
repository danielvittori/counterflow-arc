import assert from 'node:assert/strict'
import { test } from 'node:test'

// Each test file runs in its own Node worker. Select mainnet before protocol.ts initializes.
process.argv.push('--mainnet')
const { exampleHash, inspectSwap } = await import('../src/proof.ts')
const { ARC, BATCH, EURC, MANAGER, RPC, USDC, published, router, runtime, token } =
  await import('../src/protocol.ts')
process.argv.pop()

const sender = '0x' + '11'.repeat(20)
const contract = published.contract
const blockHash = '0x' + 'ab'.repeat(32)
const blockNumber = '0x24c6b82'

function fixture(t, usdcIn = true) {
  const pool = usdcIn ? 1 : 0
  const amount = usdcIn ? 1_000_000n : 900_000n
  const minimum = usdcIn ? 931_282n : 1_000_000n
  const out = usdcIn ? 934_084n : 1_000_000n
  const common = { from: sender, to: contract.toLowerCase(), blockHash, blockNumber }
  const tx = {
    ...common,
    hash: exampleHash,
    chainId: '0x13b2',
    value: '0x0',
    input: router.encodeFunctionData('swap', [usdcIn, pool, amount, minimum, 1_800_000_000]),
  }
  const log = (address, abi, name, args) => ({
    address,
    ...abi.encodeEventLog(abi.getEvent(name), args),
  })
  const receipt = {
    ...common,
    status: '0x1',
    transactionHash: exampleHash,
    gasUsed: '0x2170f',
    effectiveGasPrice: '0x6fc23ac00',
    logs: [
      log(usdcIn ? USDC : EURC, token, 'Transfer', [sender, MANAGER, amount]),
      log(usdcIn ? EURC : USDC, token, 'Transfer', [MANAGER, sender, out]),
      log(contract, router, 'Swapped', [sender, usdcIn, pool, amount, out]),
    ],
  }
  const result = {
    eth_chainId: tx.chainId,
    eth_getTransactionByHash: tx,
    eth_getTransactionReceipt: receipt,
    eth_getCode: runtime,
  }
  const calls = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, RPC)
    const { method, params, id } = JSON.parse(init.body)
    assert.ok(Object.hasOwn(result, method), 'Unexpected RPC method ' + method)
    const args = method === 'eth_getCode' ? [contract, 'latest'] : [exampleHash]
    assert.deepEqual(params, method === 'eth_chainId' ? [] : args)
    return Response.json({ jsonrpc: '2.0', id, result: result[method] })
  })
  return { tx, receipt, result, calls }
}

for (const usdcIn of [true, false]) {
  test('inspects a direct ' + (usdcIn ? 'USDC' : 'EURC') + ' swap from RPC records', async (t) => {
    const { tx, calls } = fixture(t, usdcIn)
    const { row, ...details } = await inspectSwap(' ' + exampleHash.toUpperCase() + ' ')
    assert.equal(ARC, 5042)
    assert.equal(row.hash, exampleHash)
    assert.equal(row.contract, contract)
    assert.equal(row.from, sender)
    assert.equal(row.block, 38562690)
    assert.equal(row.gas, '0.00410925')
    assert.equal(row.input, usdcIn ? 'USDC' : 'EURC')
    assert.equal(row.data, tx.input)
    assert.deepEqual(
      details,
      usdcIn
        ? { pool: 1, minOut: '0.931282', amountIn: '1', amountOut: '0.934084' }
        : { pool: 0, minOut: '1', amountIn: '0.9', amountOut: '1' },
    )
    assert.equal(calls.mock.callCount(), 4)
  })
}

test('rejects invalid hashes before contacting Arc', async (t) => {
  const { calls } = fixture(t)
  await assert.rejects(inspectSwap('0x1234'), /hash/)
  assert.equal(calls.mock.callCount(), 0)
})

const invalid = [
  ['wrong RPC network', ({ result }) => (result.eth_chainId = '0x1'), /Mainnet/],
  ['wrong transaction chain', ({ tx }) => (tx.chainId = '0x1'), /network/],
  ['missing transaction', ({ result }) => (result.eth_getTransactionByHash = null), /confirm/],
  ['missing receipt', ({ result }) => (result.eth_getTransactionReceipt = null), /No confirmed/],
  ['unknown status', ({ receipt }) => delete receipt.status, /Unknown transaction status/],
  ['invalid status', ({ receipt }) => (receipt.status = true), /Unknown transaction status/],
  ['revert', ({ receipt }) => (receipt.status = '0x0'), /reverted/],
  ['wrong hash', ({ tx }) => (tx.hash = blockHash), /confirm/],
  ['different block', ({ tx }) => (tx.blockNumber = '0x1'), /confirm/],
  ['other recipient', ({ tx, receipt }) => (tx.to = receipt.to = MANAGER), /direct swap/],
  ['legacy batch', ({ tx, receipt }) => (tx.to = receipt.to = BATCH), /direct swap/],
  ['wrong code', ({ result }) => (result.eth_getCode = '0x'), /build/],
  ['invalid calldata', ({ tx }) => (tx.input = '0x'), /decode/],
  ['missing input transfer', ({ receipt }) => receipt.logs.shift(), /transfers/],
  ['missing output transfer', ({ receipt }) => receipt.logs.splice(1, 1), /transfers/],
  ['duplicate input transfer', ({ receipt }) => receipt.logs.push(receipt.logs[0]), /transfers/],
  ['wrong output asset', ({ receipt }) => (receipt.logs[1].address = MANAGER), /transfers/],
  ['removed log', ({ receipt }) => (receipt.logs[0].removed = true), /logs/],
  ['duplicate event', ({ receipt }) => receipt.logs.push(receipt.logs[2]), /unique/],
  [
    'pool mismatch with event',
    ({ tx }) => (tx.input = router.encodeFunctionData('swap', [true, 0, 1_000_000n, 931_282n, 1])),
    /transfers/,
  ],
  [
    'output below signed minimum',
    ({ tx }) => (tx.input = router.encodeFunctionData('swap', [true, 1, 1_000_000n, 934_085n, 1])),
    /transfers/,
  ],
]

for (const [name, change, reason] of invalid) {
  test('rejects ' + name, async (t) => {
    change(fixture(t))
    await assert.rejects(inspectSwap(exampleHash), reason)
  })
}

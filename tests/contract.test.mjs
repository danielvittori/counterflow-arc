import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BrowserProvider, Contract, ContractFactory, MaxUint256 } from 'ethers'
import ganache from 'ganache'
import solc from 'solc'

const usdc = '0x3600000000000000000000000000000000000000'
const eurc = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1'
const manager = '0x8366a39CC670B4001A1121B8F6A443A643e40951'
const poolIds = [
  '0xeb0fd02fb8044d5514fb6e165ee134fd547eff0378bb33b76f4b81d8b03bd1ae',
  '0x5e62c38ad102f8605bc8a07b66024b61a308881a239248c1fb6fb781bb55de9c',
]
const source = (path) => ({ content: readFileSync(new URL('../' + path, import.meta.url), 'utf8') })
// Ganache supports Shanghai. The main build and on-chain preflight use Cancun.
const output = JSON.parse(
  solc.compile(
    JSON.stringify({
      language: 'Solidity',
      sources: {
        'contracts/Counterflow.sol': source('contracts/Counterflow.sol'),
        'tests/Mock.sol': source('tests/Mock.sol'),
      },
      settings: {
        optimizer: { enabled: true, runs: 200 },
        evmVersion: 'shanghai',
        outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
      },
    }),
  ),
)
assert.deepEqual(output.errors?.filter((e) => e.severity === 'error') ?? [], [])
const artifact = output.contracts['contracts/Counterflow.sol'].Counterflow
const factory = new ContractFactory(artifact.abi, '0x' + artifact.evm.bytecode.object)
const makeChain = (chainId) =>
  ganache.provider({
    chain: { chainId, hardfork: 'shanghai' },
    logging: { quiet: true },
    wallet: { deterministic: true },
  })
const chain = makeChain(5042)
const provider = new BrowserProvider(chain, undefined, { cacheTimeout: -1, pollingInterval: 25 })
const mine = async (tx) => (await tx).wait()
const expectError = (promise, name) =>
  assert.rejects(
    promise,
    (e) => e.data?.slice(0, 10) === factory.interface.getError(name).selector,
    'Expected ' + name,
  )
let router, trader, pool, tokens

before(async () => {
  const signer = await provider.getSigner()
  trader = await signer.getAddress()
  async function install(name, address) {
    const mock = output.contracts['tests/Mock.sol'][name]
    await chain.request({
      method: 'evm_setAccountCode',
      params: [address, '0x' + mock.evm.deployedBytecode.object],
    })
    return new Contract(address, mock.abi, signer)
  }
  pool = await install('MockManager', manager)
  tokens = [await install('MockToken', usdc), await install('MockToken', eurc)]
  for (const token of tokens) {
    await mine(token.mint(trader, 100_000_000n))
    await mine(token.mint(manager, 100_000_000n))
  }
  router = await factory.connect(signer).deploy()
  await router.waitForDeployment()
})

after(async () => {
  provider.destroy()
  await chain.disconnect()
})

test('deployment accepts Arc Testnet, binds test EURC and rejects the mainnet-only pool', async () => {
  const net = makeChain(5042002)
  const p = new BrowserProvider(net, undefined, { pollingInterval: 25 })
  try {
    const app = await factory.connect(await p.getSigner()).deploy()
    await app.waitForDeployment()
    assert.equal(await app.EURC(), '0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a')
    await expectError(app.swap.staticCall(true, 1, 1, 1, MaxUint256), 'InvalidPool')
  } finally {
    p.destroy()
    await net.disconnect()
  }
})

test('deployment rejects non-Arc chains', async () => {
  const other = makeChain(1)
  const wrong = new BrowserProvider(other)
  try {
    await expectError(wrong.call(await factory.getDeployTransaction()), 'WrongChain')
  } finally {
    wrong.destroy()
    await other.disconnect()
  }
})

test('both fixed pools settle in either direction with exact allowances and no router balance', async () => {
  const amount = 1_000_000n
  for (const index of [0, 1]) {
    for (const forward of [true, false]) {
      const [input, output] = forward ? tokens : [...tokens].reverse()
      const received = forward ? 900_000n : 1_100_000n
      const beforeIn = await input.balanceOf(trader)
      const beforeOut = await output.balanceOf(trader)
      await mine(input.approve(router.target, amount))
      const args = [forward, index, amount, received, MaxUint256]
      assert.equal(await router.swap.staticCall(...args), received)
      const receipt = await mine(router.swap(...args))
      const log = receipt.logs.find((l) => l.address === router.target)
      const event = router.interface.parseLog(log)
      assert.equal(event.name, 'Swapped')
      assert.deepEqual([...event.args], [trader, forward, BigInt(index), amount, received])
      assert.equal(await pool.pool(), poolIds[index])
      assert.equal(await input.balanceOf(trader), beforeIn - amount)
      assert.equal(await output.balanceOf(trader), beforeOut + received)
      assert.equal(await input.allowance(trader, router.target), 0n)
      assert.equal(await input.balanceOf(router.target), 0n)
      assert.equal(await output.balanceOf(router.target), 0n)
    }
  }
})

test('invalid parameters, stale deadline, slippage and missing allowance revert', async () => {
  const swap = (amount, minimum, index = 0, deadline = MaxUint256) =>
    router.swap.staticCall(true, index, amount, minimum, deadline)
  await expectError(swap(100, 1, 2), 'InvalidPool')
  await expectError(swap(0, 1), 'InvalidAmount')
  await expectError(swap(1n << 127n, 1), 'InvalidAmount')
  await expectError(swap(100, 0), 'InvalidAmount')
  await expectError(swap(100, 1, 0, 1), 'Expired')
  await expectError(swap(100, 91), 'InsufficientOutput')
  await expectError(swap(100, 90), 'SettlementFailed')
})

test('only one authenticated callback, full input and positive output are accepted', async () => {
  await expectError(router.unlockCallback.staticCall('0x'), 'InvalidCallback')
  const data = router.interface.encodeFunctionData('unlockCallback', ['0x'])
  await expectError(provider.call({ from: manager, to: router.target, data }), 'InvalidCallback')
  await mine(tokens[0].approve(router.target, 100))
  const errors = [
    'InvalidCallback',
    'InvalidCallback',
    'InvalidCallback',
    'SwapInProgress',
    'PartialFill',
    'SettlementFailed',
    'InsufficientOutput',
  ]
  for (const [i, error] of errors.entries()) {
    await mine(pool.setFault(i + 1))
    await expectError(router.swap.staticCall(true, 0, 100, 90, MaxUint256), error)
  }
  await mine(pool.setFault(0))
})

test('a failed settlement rolls back the payment and clears the callback lock', async () => {
  const [input, output] = tokens
  const args = [true, 0, 100, 90, MaxUint256]
  await mine(input.approve(router.target, 100))
  const balance = await input.balanceOf(trader)
  const other = await output.balanceOf(trader)
  await mine(pool.setFault(6)) // A transfer already happened when settle returns the wrong amount.
  await assert.rejects(
    mine(router.swap(...args, { gasLimit: 700_000n })),
    (err) => err.receipt?.status === 0,
  )
  assert.equal(await input.balanceOf(trader), balance)
  assert.equal(await output.balanceOf(trader), other)
  assert.equal(await input.allowance(trader, router.target), 100n)
  await mine(pool.setFault(0))
  await mine(router.swap(...args))
  assert.equal(await input.balanceOf(trader), balance - 100n)
  assert.equal(await output.balanceOf(trader), other + 90n)
})

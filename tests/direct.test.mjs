import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { BrowserProvider, Contract, ContractFactory } from 'ethers'
import ganache from 'ganache'
import solc from 'solc'
import build from '../generated/input.json' with { type: 'json' }
import { ARC, EURC, MANAGER, USDC, approveTx, swapTx } from '../src/protocol.ts'

// Keep the site's compiler settings except for Ganache's supported EVM version.
const compiled = JSON.parse(
  solc.compile(
    JSON.stringify({
      ...build,
      sources: {
        ...build.sources,
        'tests/Mock.sol': { content: readFileSync(new URL('./Mock.sol', import.meta.url), 'utf8') },
      },
      settings: { ...build.settings, evmVersion: 'shanghai' },
    }),
  ),
)
assert.deepEqual(compiled.errors?.filter((e) => e.severity === 'error') ?? [], [])
const chain = ganache.provider({
  chain: { chainId: ARC, hardfork: 'shanghai' },
  logging: { quiet: true },
  wallet: { deterministic: true },
})
const provider = new BrowserProvider(chain, undefined, { cacheTimeout: -1, pollingInterval: 25 })
const mine = async (tx) => (await tx).wait()
let router, tokens

before(async () => {
  const deployer = await provider.getSigner()
  async function install(name, address) {
    const mock = compiled.contracts['tests/Mock.sol'][name]
    await chain.request({
      method: 'evm_setAccountCode',
      params: [address, '0x' + mock.evm.deployedBytecode.object],
    })
    return new Contract(address, mock.abi, deployer)
  }
  await install('MockManager', MANAGER)
  tokens = { USDC: await install('MockToken', USDC), EURC: await install('MockToken', EURC) }
  for (const token of Object.values(tokens)) await mine(token.mint(MANAGER, 100_000_000n))
  const { abi, evm } = compiled.contracts['contracts/Counterflow.sol'].Counterflow
  router = await new ContractFactory(abi, evm.bytecode.object, deployer).deploy()
  await router.waitForDeployment()
})

after(async () => {
  provider.destroy()
  await chain.disconnect()
})

const cases = [
  { input: 'USDC', out: 900_000n },
  { input: 'EURC', out: 1_100_000n },
  { input: 'USDC', out: 900_001n, reverts: true }, // One unit above the mock's actual output.
]
for (const [index, { input, out, reverts }] of cases.entries()) {
  const outcome = reverts ? 'retains approval after a revert' : 'consumes approval'
  test(`direct ${input} swap from the client ${outcome}`, async () => {
    const signer = await provider.getSigner(index + 1)
    const account = await signer.getAddress()
    const sold = tokens[input]
    const bought = tokens[input === 'USDC' ? 'EURC' : 'USDC']
    const amount = 1_000_000n
    const contract = router.target
    const deadline = (await provider.getBlock('latest')).timestamp + 180
    const plan = {
      input,
      amount,
      out,
      minOut: out,
      pool: 0,
      deadline,
      contract,
      at: Date.now(),
      compared: 1,
    }
    await mine(sold.mint(account, amount))

    const approve = approveTx(plan, account)
    assert.equal(approve.from, account)
    const approval = await mine(signer.sendTransaction(approve))
    assert.equal(approval.to, sold.target)
    assert.equal(approval.from, account)
    assert.equal(await sold.allowance(account, contract), amount)
    assert.equal(await sold.balanceOf(account), amount)
    assert.equal(await bought.balanceOf(account), 0n)

    const swap = swapTx(plan, account)
    assert.equal(swap.from, account)
    assert.equal(swap.to, contract)
    if (reverts) {
      await assert.rejects(provider.call(swap), (err) =>
        err.data?.startsWith(router.interface.getError('InsufficientOutput').selector),
      )
      // Bypass estimation so a failed second transaction is actually mined.
      await assert.rejects(
        mine(signer.sendTransaction({ ...swap, gasLimit: 700_000n })),
        (err) => err.receipt?.status === 0 && err.receipt.blockNumber > approval.blockNumber,
      )
    } else {
      const receipt = await mine(signer.sendTransaction(swap))
      assert.equal(receipt.to, contract)
      assert.ok(receipt.blockNumber > approval.blockNumber)
    }
    assert.equal(await sold.allowance(account, contract), reverts ? amount : 0n)
    assert.equal(await sold.balanceOf(account), reverts ? amount : 0n)
    assert.equal(await bought.balanceOf(account), reverts ? 0n : out)
    assert.equal(await sold.balanceOf(contract), 0n)
    assert.equal(await bought.balanceOf(contract), 0n)
  })
}

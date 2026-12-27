import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { JsonRpcProvider, getAddress, getCreateAddress } from 'ethers'
import solc from 'solc'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    submit: { type: 'boolean' },
    status: { type: 'boolean' },
    sourcify: { type: 'boolean' },
    mainnet: { type: 'boolean' },
  },
})
const hash = positionals[0]?.toLowerCase()
const usageError =
  positionals.length !== 1 ||
  !/^0x[0-9a-f]{64}$/.test(hash) ||
  (values.submit && values.status) ||
  (values.sourcify && !values.submit && !values.status)

const network = values.mainnet ? 'Arc Mainnet' : 'Arc Testnet'
const explorer = values.mainnet ? 'https://explorer.arc.io' : 'https://explorer.testnet.arc.io'
const chain = values.mainnet ? 5042 : 5042002
const endpoint = values.mainnet ? 'https://rpc.mainnet.arc.io' : 'https://rpc.testnet.arc.io'
const compilerVersion = solc.version().split('.Emscripten')[0]
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const main = 'contracts/Counterflow.sol'
const inputPath = 'generated/input.json'
const input = !usageError && JSON.parse(read(inputPath))
const rpc = new JsonRpcProvider(endpoint, chain, {
  staticNetwork: true,
  batchMaxCount: 1,
})

// Recompile the same standard JSON we will submit. Never publish unrelated files.
async function inspect() {
  assert.deepEqual(
    input.sources,
    { [main]: { content: read(main).replace(/\r\n/g, '\n') } },
    'Rebuild with npm run contracts.',
  )
  assert.equal(Number(await rpc.send('eth_chainId', [])), chain, 'Wrong RPC chain')
  const [tx, receipt] = await Promise.all([rpc.getTransaction(hash), rpc.getTransactionReceipt(hash)])
  assert(tx && receipt, `Transaction not yet confirmed on ${network}. Retry with the same hash.`)
  assert(
    tx.hash === hash && receipt.hash === hash && tx.blockHash === receipt.blockHash,
    'Inconsistent receipt',
  )
  assert(
    tx.chainId === BigInt(chain) && !tx.to && tx.value === 0n,
    `Expected a zero-value ${network} deployment`,
  )
  assert(
    receipt.status === 1 && receipt.contractAddress && !receipt.to,
    'Contract creation did not succeed',
  )
  const owner = getAddress(tx.from)
  const address = getAddress(receipt.contractAddress)
  assert.equal(receipt.from, owner, 'Unexpected sender')
  assert.equal(address, getCreateAddress({ from: owner, nonce: tx.nonce }), 'Unexpected contract address')
  const { contracts } = JSON.parse(solc.compile(JSON.stringify(input)))
  const contract = contracts[main].Counterflow
  assert.equal(tx.data, '0x' + contract.evm.bytecode.object, 'Deployment bytecode differs.')
  assert.equal(
    await rpc.getCode(address),
    '0x' + contract.evm.deployedBytecode.object,
    'Runtime differs.',
  )
  console.log('Counterflow bytecode matches. Deployer', owner)
  return [{ address, name: 'Counterflow', path: main, args: '' }]
}

async function request(url, options = {}, allowed = []) {
  const res = await fetch(url, {
    ...options,
    headers: { 'User-Agent': 'Counterflow/0.1', ...options.headers },
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  })
  if (allowed.includes(res.status)) return null
  if (!res.ok) throw Error(`${new URL(url).hostname} returned HTTP ${res.status}`)
  return res.json()
}

// Blockscout's own gateway accepts an optional API key. Keep it off the Arc instance.
const key = process.env.BLOCKSCOUT_API_KEY
function blockscout(route, body, allowed) {
  const url = new URL(key ? 'https://api.blockscout.com/' + route : explorer + '/api' + route)
  if (key) url.searchParams.set('apikey', key)
  return request(url, body ? { method: 'POST', body } : {}, allowed)
}
function action(name, body) {
  return blockscout((key ? `v2/api?chain_id=${chain}&` : '?') + 'module=contract&action=' + name, body)
}
async function onExplorer({ address, name, path, args }) {
  async function confirmed() {
    const prefix = key ? chain + '/api' : ''
    const info = await blockscout(prefix + '/v2/smart-contracts/' + address, null, [404])
    return (
      info?.is_verified === true &&
      info.is_fully_verified === true &&
      info.name === name &&
      !info.is_changed_bytecode
    )
  }
  if (await confirmed()) return
  if (!values.submit) throw Error('Full verification not confirmed on Arc Explorer.')
  const body = new FormData()
  body.set('contractaddress', address)
  body.set('codeformat', 'solidity-standard-json-input')
  body.set('contractname', path + ':' + name)
  body.set('sourceCode', JSON.stringify(input))
  body.set('compilerversion', 'v' + compilerVersion)
  body.set('licenseType', '3')
  if (args) body.set('constructorArguments', args)
  const { status, result } = await action('verifysourcecode', body)
  if (status !== '1' || !/^[a-z0-9-]+$/i.test(result)) {
    if (await confirmed()) return
    throw Error('Blockscout did not accept the verification request. Check indexing and retry.')
  }
  for (let i = 0; i < 30; i++) {
    await sleep(2000)
    const progress = await action('checkverifystatus&guid=' + result)
    if (/pending/i.test(progress.result)) continue
    if (await confirmed()) return
    if (!/pass/i.test(progress.result)) throw Error('Blockscout could not verify the deployment.')
  }
  throw Error('Arc Explorer status is still unconfirmed. Retry --status.')
}

// Sourcify is independent of the verification badge on Arc Explorer.
async function onSourcify({ address, name, path }) {
  const api = 'https://sourcify.dev/server/v2/'
  const target = chain + '/' + address
  const exact = (c) =>
    c?.chainId === String(chain) &&
    getAddress(c.address) === address &&
    c.creationMatch === 'exact_match' &&
    c.runtimeMatch === 'exact_match'
  if (exact(await request(api + 'contract/' + target, {}, [404]))) return
  if (!values.submit) throw Error('No exact Sourcify match for creation and runtime.')
  const job = await request(
    api + 'verify/' + target,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stdJsonInput: input,
        compilerVersion,
        contractIdentifier: path + ':' + name,
        creationTransactionHash: hash,
      }),
    },
    [409],
  )
  if (!job) {
    if (exact(await request(api + 'contract/' + target))) return
    throw Error('An existing Sourcify record has no exact match for both bytecodes.')
  }
  assert(/^[a-f0-9-]{36}$/i.test(job.verificationId), 'Unexpected Sourcify job identifier')
  for (let i = 0; i < 30; i++) {
    await sleep(2000)
    const result = await request(api + 'verify/' + job.verificationId)
    if (!result.isJobCompleted) continue
    if (result.error || !exact(result.contract)) throw Error('Sourcify could not confirm an exact match.')
    return
  }
  throw Error('Sourcify job pending. Retry --status --sourcify.')
}

async function run() {
  const entries = await inspect()
  for (const entry of entries) console.log(entry.name, explorer + '/address/' + entry.address)
  if (values.submit || values.status) {
    for (const entry of entries) {
      try {
        if (values.sourcify) {
          await onSourcify(entry)
          console.log(
            'Sourcify exact match:',
            `https://sourcify.dev/server/v2/contract/${chain}/${entry.address}`,
          )
        } else {
          await onExplorer(entry)
          console.log(
            'Arc Explorer full match:',
            explorer + '/address/' + entry.address + '?tab=contract',
          )
        }
      } catch (error) {
        console.error(entry.address, error.message)
        process.exitCode = 1
        if (/HTTP (401|402|403|429)/.test(error.message)) break
      }
    }
    if (process.exitCode && !values.sourcify) {
      console.error('Manual verification with', inputPath, 'and solc', compilerVersion)
      for (const entry of entries)
        console.error(
          explorer + '/address/' + entry.address + '/contract-verification',
          entry.path + ':' + entry.name,
          entry.args || '(no arguments)',
        )
    }
  } else {
    console.log(
      'Local comparison only. Add --submit to publish source on Arc Explorer or --submit --sourcify for Sourcify.',
    )
  }
}

try {
  if (usageError) {
    console.error(
      'Usage: node scripts/verify.mjs <deployment-tx-hash> [--mainnet] [--status | --submit] [--sourcify]',
    )
    process.exitCode = 2
  } else {
    await run()
  }
} catch (error) {
  console.error(error.shortMessage || error.message)
  process.exitCode = 1
} finally {
  rpc.destroy()
}

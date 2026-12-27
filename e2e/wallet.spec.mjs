import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Interface, getAddress, getCreateAddress, toBeHex } from 'ethers'
const { abi, bytecode, runtime } = JSON.parse(readFileSync('generated/Counterflow.json', 'utf8'))
const published = JSON.parse(readFileSync('deployments/testnet.json', 'utf8'))
const live = JSON.parse(readFileSync('deployments/mainnet.json', 'utf8'))
const price = '0x5d21dba00'
const tip = '0x12a05f200'
const batch = new Interface(['function aggregate3((address,bool,bytes)[]) returns((bool,bytes)[])'])
const router = new Interface(abi)
const erc = new Interface([
  'function allowance(address owner,address spender) view returns(uint256)',
  'function approve(address spender,uint256 amount) returns(bool)',
  'event Approval(address indexed owner,address indexed spender,uint256 amount)',
  'event Transfer(address indexed from,address indexed to,uint256 amount)',
])
const multicall = '0x522fAf9A91c41c443c66765030741e4AaCe147D0'
const manager = '0x8366a39CC670B4001A1121B8F6A443A643e40951'
const usdc = '0x3600000000000000000000000000000000000000'
const testEurc = '0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a'
const liveEurc = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1'
const account = toBeHex(12345, 20)
const address = getCreateAddress({ from: account, nonce: 2 })
const deployHash = toBeHex(5151, 32),
  approvalHash = toBeHex(5656, 32),
  swapHash = toBeHex(6161, 32)
const testnetId = '0x4cef52'
const mainnetId = '0x13b2'
const btn = (page, name) => page.getByRole('button', { name, exact: true })
async function setup(page, { wrongApprovalAmount = false } = {}) {
  const sends = []
  const transactions = new Map()
  const allowances = new Map()
  const key = (chain, token, owner, spender) => [chain, token, owner, spender].join(':').toLowerCase()
  let hold = false,
    gasPrice = price,
    output = 900000n,
    balance = '0x8ac7230489e80000'
  await page.exposeFunction('mockSend', (tx) => {
    sends.push(tx)
    const hash = !tx.to
      ? deployHash
      : tx.data.startsWith(erc.getFunction('approve').selector)
        ? approvalHash
        : swapHash
    expect(tx.to).not.toBe(multicall)
    expect(transactions.has(hash)).toBe(false)
    transactions.set(hash, { tx, output })
    return hash
  })
  await page.addInitScript(
    ({ account }) => {
      let chain = '0x1'
      window.ethereum = {
        request: async ({ method, params }) => {
          if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account]
          if (method === 'eth_chainId') return chain
          if (method === 'wallet_switchEthereumChain') {
            chain = params[0].chainId
            return null
          }
          if (method === 'eth_sendTransaction') {
            if (window.decline) throw Object.assign(Error('User rejected'), { code: 4001 })
            return window.mockSend(params[0])
          }
          throw Error(method)
        },
      }
    },
    { account },
  )
  // Specific mocks below take priority. Never fall through to a public RPC.
  await page.route('https://**', (route) => route.abort())
  await page.route('**/api/market?*', (route) =>
    route.fulfill({
      json: {
        circle: { USDC: 1, EURC: 1.07, fetchedAt: Date.now() },
        access: 'key',
        omni: 1.07,
        checkedAt: Date.now(),
      },
    }),
  )
  await page.route('https://rpc.*.arc.io/**', (route) => {
    const mainnet = new URL(route.request().url()).hostname === 'rpc.mainnet.arc.io'
    const chainId = mainnet ? mainnetId : testnetId
    const eurc = mainnet ? liveEurc : testEurc
    const { method, params, id } = route.request().postDataJSON()
    const tx = params[0]
    let result
    if (method === 'eth_call') {
      if (!tx.to) result = runtime
      else if (getAddress(tx.to) === multicall) {
        const calls = batch.decodeFunctionData('aggregate3', tx.data)[0]
        if (calls[0][2].startsWith('0x70a08231'))
          result = batch.encodeFunctionResult('aggregate3', [
            [
              [true, toBeHex(20000000, 32)],
              [true, toBeHex(5000000, 32)],
            ],
          ])
        else
          result = batch.encodeFunctionResult('aggregate3', [
            calls.map(() => [true, toBeHex(output, 32) + toBeHex(50000, 32).slice(2)]),
          ])
      } else if ([usdc, eurc].includes(getAddress(tx.to))) {
        const call = erc.parseTransaction(tx)
        if (call.name === 'allowance') {
          const [owner, spender] = call.args
          result = toBeHex(allowances.get(key(chainId, tx.to, owner, spender)) ?? 0n, 32)
        } else if (call.name === 'approve') result = erc.encodeFunctionResult('approve', [true])
        else throw Error('Unexpected token call')
      } else {
        const [sell, , amount] = router.decodeFunctionData('swap', tx.data)
        const allowance = allowances.get(key(chainId, sell ? usdc : eurc, tx.from, tx.to))
        if (params[2]) {
          expect(getAddress(tx.to)).toBe(mainnet ? live.contract : published.contract)
          expect(params[2][sell ? usdc : eurc].stateDiff).toBeDefined()
        } else expect(allowance).toBe(amount)
        result = router.encodeFunctionResult('swap', [output])
      }
    } else if (method === 'eth_getCode')
      result = [address, mainnet ? live.contract : published.contract].some(
        (c) => c.toLowerCase() === tx.toLowerCase(),
      )
        ? runtime
        : '0x'
    else if (method === 'eth_chainId') result = chainId
    else if (method === 'eth_gasPrice') result = gasPrice
    else if (method === 'eth_maxPriorityFeePerGas') result = tip
    else if (method === 'eth_estimateGas') result = '0xc0000'
    else if (method === 'eth_getBalance') result = balance
    else if (method === 'eth_getTransactionByHash' || method === 'eth_getTransactionReceipt') {
      const record = transactions.get(tx)
      // The restore tests start from a previous deployment in an empty browser.
      const sent = record?.tx ?? (tx === deployHash && { chainId, from: account, data: bytecode })
      if (!sent || sent.chainId !== chainId || hold) result = null
      else {
        const base = { from: sent.from, blockHash: toBeHex(110, 32), to: sent.to ?? null }
        if (method === 'eth_getTransactionByHash') {
          result = { ...base, hash: tx, chainId, value: '0x0', nonce: '0x2', input: sent.data }
        } else {
          const logs = []
          if (tx === approvalHash) {
            const [spender, amount] = erc.decodeFunctionData('approve', sent.data)
            allowances.set(key(chainId, sent.to, sent.from, spender), amount)
            logs.push({
              address: sent.to,
              ...erc.encodeEventLog('Approval', [
                sent.from,
                spender,
                wrongApprovalAmount ? amount + 1n : amount,
              ]),
            })
          } else if (tx === swapHash) {
            const [sell, pool, amount] = router.decodeFunctionData('swap', sent.data)
            const input = sell ? usdc : eurc
            allowances.set(key(chainId, input, sent.from, sent.to), 0n)
            logs.push(
              {
                address: sent.to,
                ...router.encodeEventLog('Swapped', [sent.from, sell, pool, amount, record.output]),
              },
              { address: input, ...erc.encodeEventLog('Transfer', [sent.from, manager, amount]) },
              {
                address: sell ? eurc : usdc,
                ...erc.encodeEventLog('Transfer', [manager, sent.from, record.output]),
              },
            )
          }
          result = {
            ...base,
            transactionHash: tx,
            status: '0x1',
            blockNumber: '0x198',
            gasUsed: '0xc0000',
            effectiveGasPrice: price,
            contractAddress: tx === deployHash ? address : null,
            logs,
          }
        }
      }
    } else throw Error('Unexpected RPC method ' + method)
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { jsonrpc: '2.0', id, result },
    })
  })
  return {
    sends,
    pause: () => (hold = true),
    resume: () => (hold = false),
    setPrice: (p) => (gasPrice = p),
    setOutput: (n) => (output = n),
    setAllowance: (chain, token, spender, n) => allowances.set(key(chain, token, account, spender), n),
    setBalance: (b) => (balance = b),
  }
}
async function connect(page) {
  await btn(page, 'Connect wallet').click()
  await btn(page, 'Browser wallet').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
}
async function openReview(page, mock, trigger, action) {
  const before = mock.sends.length
  await trigger.click()
  const dialog = page.getByRole('dialog')
  const confirm = btn(dialog, action)
  await expect(confirm).toBeVisible()
  await expect(confirm).toBeEnabled()
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  expect(mock.sends).toHaveLength(before)
  return confirm
}
function checkSend(tx, chainId, to) {
  expect(tx).toMatchObject({
    from: account,
    chainId,
    to,
    value: '0x0',
    maxFeePerGas: price,
    maxPriorityFeePerGas: tip,
  })
  expect(tx.gasPrice).toBeUndefined()
  expect(tx.to).not.toBe(multicall)
}
async function approveToken(page, mock, chainId, spender, token = usdc, amount = 1000000n) {
  const before = mock.sends.length
  const dialog = page.getByRole('dialog')
  const approve = await openReview(
    page,
    mock,
    btn(page, 'Review approval'),
    token === usdc ? 'Approve USDC' : 'Approve EURC',
  )
  await approve.click()
  await expect(dialog.getByText('Approval confirmed', { exact: true })).toBeVisible()
  expect(mock.sends).toHaveLength(before + 1)
  const tx = mock.sends[before]
  checkSend(tx, chainId, token)
  expect(tx.data).toBe(erc.encodeFunctionData('approve', [spender, amount]))
  await expect(dialog.locator('a[href$="/tx/' + approvalHash + '"]')).toBeVisible()
}
async function confirmSwap(page, mock, trigger, chainId, contract, token = usdc, amount = 1000000n) {
  const before = mock.sends.length
  const dialog = page.getByRole('dialog')
  const confirm = await openReview(page, mock, trigger, 'Confirm swap')
  await confirm.click()
  await expect(dialog.getByText('Swap confirmed', { exact: true })).toBeVisible()
  await expect(dialog.locator('a[href$="/tx/' + swapHash + '"]')).toBeVisible()
  expect(mock.sends).toHaveLength(before + 1)
  const tx = mock.sends[before]
  checkSend(tx, chainId, contract)
  const [sell, pool, input, minOut] = router.decodeFunctionData('swap', tx.data)
  expect(sell).toBe(token === usdc)
  expect(pool).toBe(0n)
  expect(input).toBe(amount)
  return minOut
}
test('deployment is explicit, denial is recoverable, pending hash survives reload, swap receipt is checked', async ({
  page,
}) => {
  const mock = await setup(page)
  await page.goto('/?deploy=testnet&new=1')
  await connect(page)
  const deploy = await openReview(page, mock, btn(page, 'Review deployment'), 'Deploy on Arc Testnet')
  expect(mock.sends).toHaveLength(0)
  await page.evaluate(() => (window.decline = true))
  await deploy.click()
  await expect(page.getByRole('alert')).toContainText('cancelled')
  expect(mock.sends).toHaveLength(0)
  await page.evaluate(() => (window.decline = false))
  mock.pause()
  await deploy.click()
  await expect(page.getByText('Confirming on Arc…').first()).toBeVisible()
  expect(mock.sends).toHaveLength(1)
  expect(mock.sends[0]).toMatchObject({ from: account, value: '0x0', data: bytecode, chainId: testnetId })
  expect(mock.sends[0].to).toBeUndefined()
  expect(mock.sends[0]).toMatchObject({ maxFeePerGas: price, maxPriorityFeePerGas: tip })
  mock.resume()
  await page.reload()
  await expect(page.getByText('Contract deployed', { exact: true })).toBeVisible()
  expect(mock.sends).toHaveLength(1)
  await page.getByRole('dialog').getByText('Open swap').click()
  await connect(page)
  await approveToken(page, mock, testnetId, address)
  const review = btn(page.getByRole('dialog'), 'Review swap')
  expect(await confirmSwap(page, mock, review, testnetId, address)).toBe(897300n)
  expect(mock.sends).toHaveLength(3)
  await btn(page, 'Done').click()
  await btn(page, 'Activity').click()
  await expect(page.getByText(/1 USDC → 0.9 EURC/)).toBeVisible()
  await page.goto('/?deploy=mainnet')
  await expect(page.locator('a[href$="' + live.hash + '"]')).toBeVisible()
})
test('Mainnet creation is isolated from Testnet and resumes without another signature', async ({
  page,
}) => {
  const mock = await setup(page)
  await page.goto('/?deploy=testnet')
  await expect(page.getByText('Source verified')).toBeVisible()
  await page.goto('/?deploy=mainnet&new=1')
  await expect(page.getByText('ARC · 5042', { exact: true })).toBeVisible()
  await connect(page)
  const deploy = await openReview(page, mock, btn(page, 'Review deployment'), 'Deploy on Arc Mainnet')
  await expect(page.getByRole('dialog')).toContainText('0 USDC')
  expect(mock.sends).toHaveLength(0)
  mock.pause()
  await deploy.click()
  await expect(page.getByText('Confirming on Arc…').first()).toBeVisible()
  expect(mock.sends).toHaveLength(1)
  expect(mock.sends[0]).toMatchObject({
    from: account,
    value: '0x0',
    chainId: mainnetId,
    data: bytecode,
    maxFeePerGas: price,
    maxPriorityFeePerGas: tip,
  })
  expect(mock.sends[0].to).toBeUndefined()
  mock.resume()
  await page.reload()
  await expect(page.getByText('Contract deployed', { exact: true })).toBeVisible()
  const receipt = page.getByRole('dialog')
  await expect(receipt.locator('a[href="https://explorer.arc.io/tx/' + deployHash + '"]')).toBeVisible()
  await receipt.getByText('Open swap').click()
  await expect(page).toHaveURL(/\?network=mainnet$/)
  await page.goto('/?deploy=testnet')
  await expect(page.getByText('Source verified')).toBeVisible()
  await page.goto('/?deploy=mainnet')
  await expect(page.locator('a[href="https://explorer.arc.io/address/' + address + '"]')).toBeVisible()
  expect(mock.sends).toHaveLength(1)
})
for (const network of ['testnet', 'mainnet'])
  test('restoring deployment without a wallet on ' + network, async ({ page }) => {
    const mock = await setup(page)
    await page.goto('/?deploy=' + network + '&new=1')
    await btn(page, 'Restore with transaction hash').click()
    await page.getByPlaceholder('0x…').fill(deployHash)
    await btn(page, 'Check and restore').click()
    await expect(page.getByText('Contract deployed', { exact: true })).toBeVisible()
    expect(mock.sends).toHaveLength(0)
  })
test('Mainnet uses the verified deployment and the exact USDC input in a new browser', async ({
  page,
}) => {
  const mock = await setup(page)
  await page.goto('/?deploy=mainnet')
  await expect(page.getByText('Source verified')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Arc Explorer', exact: true })).toHaveAttribute(
    'href',
    'https://explorer.arc.io/address/' + live.contract + '?tab=contract',
  )
  await expect(page.getByRole('link', { name: 'Sourcify' })).toHaveAttribute(
    'href',
    'https://repo.sourcify.dev/5042/' + live.contract,
  )
  await page.getByText('Open swap').click()
  await connect(page)
  await approveToken(page, mock, mainnetId, live.contract)
  // A new quote must drive the minimum output after the approval is mined.
  mock.setOutput(910000n)
  const review = btn(page.getByRole('dialog'), 'Review swap')
  expect(await confirmSwap(page, mock, review, mainnetId, live.contract)).toBe(907270n)
  expect(mock.sends).toHaveLength(2)
})
for (const [network, chainId, contract, token] of [
  ['testnet', testnetId, published.contract, testEurc],
  ['mainnet', mainnetId, live.contract, liveEurc],
]) {
  test(network + ': approval is reused after declining the EURC swap and reloading', async ({ page }) => {
    const mock = await setup(page)
    await page.goto(network === 'mainnet' ? '/?network=mainnet' : '/')
    async function prepareEURC() {
      await btn(page, 'Reverse swap').click()
      await expect(btn(page, 'Pay token EURC')).toBeVisible()
      await page.locator('#pay').fill('1.234567')
      await connect(page)
    }
    await prepareEURC()
    await approveToken(page, mock, chainId, contract, token, 1234567n)
    const review = btn(page.getByRole('dialog'), 'Review swap')
    const confirm = await openReview(page, mock, review, 'Confirm swap')
    await page.evaluate(() => (window.decline = true))
    await confirm.click()
    await expect(page.getByRole('alert')).toContainText('cancelled')
    expect(mock.sends).toHaveLength(1)
    await page.reload()
    await prepareEURC()
    await confirmSwap(page, mock, btn(page, 'Review swap'), chainId, contract, token, 1234567n)
    expect(mock.sends).toHaveLength(2)
    await btn(page, 'Done').click()
    await expect(btn(page, 'Review approval')).toBeVisible()
  })
}
test('a mismatched Approval event cannot confirm the exact input or start a swap', async ({ page }) => {
  const mock = await setup(page, { wrongApprovalAmount: true })
  await page.goto('/')
  await connect(page)
  const approve = await openReview(page, mock, btn(page, 'Review approval'), 'Approve USDC')
  await approve.click()
  await expect(page.getByRole('alert')).toContainText(/approval.*amount/i)
  await expect(page.getByText('Approval confirmed', { exact: true })).not.toBeVisible()
  expect(mock.sends).toHaveLength(1)
  checkSend(mock.sends[0], testnetId, usdc)
})
test('a larger allowance requires replacement and a change during review blocks signing', async ({
  page,
}) => {
  const mock = await setup(page)
  mock.setAllowance(testnetId, usdc, published.contract, 1000001n)
  await page.goto('/')
  await connect(page)
  const approve = await openReview(page, mock, btn(page, 'Review approval'), 'Approve USDC')
  mock.setAllowance(testnetId, usdc, published.contract, 1000000n)
  await approve.click()
  await expect(page.getByRole('alert')).toContainText('Allowance changed')
  expect(mock.sends).toHaveLength(0)
})
test('approval checks fees and recovers its pending hash without signing twice', async ({ page }) => {
  const mock = await setup(page)
  await page.goto('/?network=mainnet')
  await connect(page)
  const approve = await openReview(page, mock, btn(page, 'Review approval'), 'Approve USDC')
  mock.setPrice('0x6fc23ac00')
  await approve.click()
  await expect(page.getByRole('alert')).toContainText('Network fees changed')
  expect(mock.sends).toHaveLength(0)
  mock.setPrice(price)
  mock.pause()
  await approve.click()
  await expect(page.getByText('Confirming on Arc…').first()).toBeVisible()
  expect(mock.sends).toHaveLength(1)
  checkSend(mock.sends[0], mainnetId, usdc)
  mock.resume()
  await page.reload()
  await expect(page.getByText('Approval confirmed', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog').locator('a[href$="/tx/' + approvalHash + '"]')).toBeVisible()
  expect(mock.sends).toHaveLength(1)
})
test('verified testnet router works without browser history and fee changes block signing', async ({
  page,
}) => {
  const mock = await setup(page)
  mock.setAllowance(testnetId, usdc, published.contract, 1000000n)
  await page.goto('/?deploy=testnet')
  await expect(page.getByText('Source verified')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sourcify' })).toHaveAttribute(
    'href',
    'https://repo.sourcify.dev/5042002/' + published.contract,
  )
  await expect(page.locator('a[href$="' + published.hash + '"]')).toBeVisible()
  await page.getByText('Open swap').click()
  await connect(page)
  const confirm = await openReview(page, mock, btn(page, 'Review swap'), 'Confirm swap')
  await expect(page.getByText('Requested fee cap')).toBeVisible()
  await expect(page.getByText('0.023592975 USDC')).toBeVisible()
  mock.setPrice('0x6fc23ac00')
  await confirm.click()
  await expect(page.getByRole('alert')).toContainText('Network fees changed')
  mock.setPrice(price)
  mock.setBalance('0xde0b6b3a7640000')
  await confirm.click()
  await expect(page.getByRole('alert')).toContainText('Keep enough USDC')
  expect(mock.sends).toHaveLength(0)
})
test('mobile simulation, settings and network toggle do not request signatures', async ({ page }) => {
  const mock = await setup(page)
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await btn(page, 'Simulate swap').click()
  await expect(page.getByText('Read-only simulation')).toBeVisible()
  await btn(page, 'Done').click()
  await btn(page, 'Reverse swap').click()
  await expect(btn(page, 'Pay token EURC')).toBeVisible()
  await btn(page, 'Swap settings').click()
  await btn(page, '0.5%').click()
  await btn(page, 'Done').click()
  await expect(page.getByText('0.5% slippage')).toBeVisible()
  expect(await page.locator('body').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy()
  await btn(page, 'Arc Testnet').click()
  await page.getByRole('link', { name: /Arc Mainnet/ }).click()
  await expect(btn(page, 'Arc Mainnet')).toBeVisible()
  expect(mock.sends).toHaveLength(0)
})
test('motion preferences persist, respect reduced motion and leave a small screen usable', async ({
  page,
}) => {
  const mock = await setup(page)
  await page.setViewportSize({ width: 320, height: 690 })
  await page.goto('/?network=mainnet')
  await btn(page, 'Pause scenery').click()
  await page.reload()
  await btn(page, 'Play scenery').click()
  await expect(btn(page, 'Pause scenery')).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.engraving canvas')).toBeHidden()
  await expect(btn(page, 'Pause scenery')).toHaveCount(0)
  await connect(page)
  await expect(btn(page, 'Review approval')).toBeEnabled()
  for (const width of [320, 360, 390, 800, 1024, 1440]) {
    await page.setViewportSize({ width, height: 760 })
    const sizes = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        topRow: Math.abs(box('.brand').top - box('.connect').top),
        navGap: box('.connect').left - box('nav').right,
      }
    })
    expect(sizes.overflow, 'width ' + width).toBeLessThanOrEqual(0)
    expect(sizes.topRow, 'header ' + width).toBeLessThan(14)
    if (width > 790) expect(sizes.navGap).toBeGreaterThan(0)
  }
  await page.goto('/?deploy=mainnet')
  await expect(page.getByRole('link', { name: 'Transactions', exact: true })).toHaveAttribute(
    'href',
    'https://explorer.arc.io/address/' + live.contract + '?tab=txs',
  )
  expect(mock.sends).toHaveLength(0)
})
test('theme and live quote comparison do not change the order or prompt a signature', async ({
  page,
}) => {
  const mock = await setup(page)
  await page.goto('/?network=mainnet')
  await btn(page, 'Switch to day').click()
  await page.reload()
  await expect(page.locator('.world')).toHaveAttribute('data-theme', 'day')
  await btn(page, 'Switch to night').click()
  await page.setViewportSize({ width: 320, height: 690 })
  await page.locator('#pay').fill('12.34')
  await expect(btn(page, 'Simulate swap')).toBeEnabled()
  await btn(page, 'Compare rates with Variational Omni').click()
  const modal = page.getByRole('dialog')
  await expect(btn(modal, 'Custom')).toHaveAttribute('aria-pressed', 'true')
  await expect(modal.locator('.pool-row')).toHaveCount(2)
  await expect(modal.locator('.rate-plot g')).toHaveCount(5)
  await btn(modal, '1,000').click()
  await expect(modal.locator('.trade-size')).toContainText('1000USDC')
  await expect(modal.locator('.rate-impact')).toContainText('99.90% less EURC per USDC')
  await btn(modal, 'Reverse comparison').click()
  await expect(modal.locator('.pool-row').first()).toContainText('0.9 USDC')
  await expect(modal.locator('.edge')).toContainText('same output')
  expect(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.locator('#pay')).toHaveValue('12.34')
  await expect(btn(page, 'Pay token USDC')).toBeVisible()
  expect(mock.sends).toHaveLength(0)
})
test('replay rejects invalid hashes or missing receipts and restores the swap URL', async ({ page }) => {
  const mock = await setup(page)
  await page.goto('/?network=mainnet&replay=bad')
  const modal = page.getByRole('dialog')
  await expect(modal.getByRole('alert')).toContainText('66-character')
  await btn(modal, 'Load example').click()
  await expect(modal.getByRole('alert')).toContainText('No confirmed receipt')
  await btn(modal, 'Check another swap').click()
  await modal.getByLabel('Counterflow transaction hash').fill('0x123')
  await btn(modal, 'Check transaction').click()
  await expect(modal.getByRole('alert')).toContainText('66-character')
  await expect(modal.getByText('Save receipt')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\?network=mainnet$/)
  expect(mock.sends).toHaveLength(0)
})

import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('read-only Mainnet walkthrough and receipt export', async ({ page }, testInfo) => {
  test.skip(process.env.CF_LIVE !== '1', 'Uses the public Arc RPC')
  test.setTimeout(80000)
  const capture = async (label) => {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1000)
    await page.screenshot({ path: testInfo.outputPath(label + '.png') })
  }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) {
      errors.push('Browser blocked a resource under the Content Security Policy')
    }
  })
  await page.goto('/?network=mainnet')
  await capture('home')
  await page.getByRole('button', { name: 'Replay a swap' }).click()
  await expect(page.getByText('Verified on Arc')).toBeVisible({ timeout: 18000 })
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText('0.934084')
  await expect(modal).toContainText('0.931282')
  await expect(modal).toContainText('0.00410925')
  await page.waitForTimeout(2200)
  await capture('replay')
  const [dl] = await Promise.all([page.waitForEvent('download'), modal.getByText('Save receipt').click()])
  const filename = testInfo.outputPath('receipt.png')
  await dl.saveAs(filename)
  const png = await readFile(filename)
  expect(png.toString('hex', 0, 8)).toBe('89504e470d0a1a0a')
  expect(png.readUInt32BE(16)).toBe(3200)
  expect(png.readUInt32BE(20)).toBe(1800)
  await page.setViewportSize({ width: 390, height: 844 })
  await capture('replay-mobile')
  await page.keyboard.press('Escape')
  await capture('home-mobile')
  await page.locator('.ticker').click()
  await expect(modal.locator('.pool-row')).toHaveCount(2, { timeout: 15000 })
  await capture('compare-mobile')
  await page.setViewportSize({ width: 1440, height: 900 })
  await modal.getByRole('button', { name: '100', exact: true }).click()
  await expect(modal.locator('.pool-row')).toHaveCount(2, { timeout: 15000 })
  await capture('compare')
  await page.keyboard.press('Escape')
  await capture('wide')
  await page.getByRole('button', { name: 'Switch to day' }).click()
  await capture('day')
  expect(errors).toEqual([])
})

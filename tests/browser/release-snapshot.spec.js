import { expect, test } from '@playwright/test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const axeScript = require.resolve('axe-core/axe.min.js')
const widths = [320, 375, 768, 1440, 1920]
const pages = [
  { name: 'status', origin: 'http://127.0.0.1:4375', path: '/status' },
  { name: 'evidence', origin: 'http://127.0.0.1:4374', path: '/evidence' },
]

test('status and evidence remain readable without a Gateway at the target viewport widths', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const route of pages) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${route.origin}${route.path}`, { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => document.fonts.ready)

      if (route.name === 'status') {
        await expect(page.getByRole('heading', { name: 'Restricted testnet candidate. BLOCKED.' })).toBeVisible()
        await expect(page.getByText('Not configured').first()).toBeVisible()
      } else {
        await expect(page.getByRole('heading', { name: 'Evidence center' })).toBeVisible()
        await expect(page.getByText('vams-testnet-2026-10-25-r1')).toBeVisible()
        await expect(page.locator('.evidence-gateway-state .status-badge')).toHaveText('Not configured')
        await page.locator('details').evaluateAll((details) => details.forEach((detail) => { detail.open = true }))
      }

      const geometry = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }))
      expect(geometry.scrollWidth, `${route.name} at ${width}px`).toBeLessThanOrEqual(geometry.clientWidth)

      if ([320, 1440].includes(width)) {
        await page.screenshot({
          path: testInfo.outputPath(`${route.name}-${width}.png`),
          animations: 'disabled',
        })
      }
    }
  }
})

test('status links to evidence disclosures and direct hash loads survive refresh and keyboard use', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('http://127.0.0.1:4375/status', { waitUntil: 'domcontentloaded' })
  await page.getByRole('link', { name: /Review finding dispositions/ }).click()
  await expect(page).toHaveURL(/\/evidence#finding-details$/)
  await expect(page.locator('#finding-details')).toHaveAttribute('open', '')

  await page.goto('http://127.0.0.1:4374/evidence#control-tracks', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#control-tracks')).toHaveAttribute('open', '')
  await page.reload({ waitUntil: 'domcontentloaded' })
  const disclosure = page.locator('#control-tracks')
  const summary = disclosure.locator('summary')
  await expect(disclosure).toHaveAttribute('open', '')
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(disclosure).not.toHaveAttribute('open', '')
  await page.keyboard.press('Space')
  await expect(disclosure).toHaveAttribute('open', '')
})

test('status and evidence have no serious axe violations at phone and desktop widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const route of pages) {
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${route.origin}${route.path}`, { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => document.fonts.ready)
      if (route.name === 'evidence') {
        await page.locator('details').evaluateAll((details) => details.forEach((detail) => { detail.open = true }))
      }
      await page.route('**/__axe__.js', (request) => request.fulfill({ path: axeScript, contentType: 'application/javascript' }))
      await page.addScriptTag({ url: `${route.origin}/__axe__.js` })
      const violations = await page.evaluate(async () => {
        const result = await window.axe.run(document, { resultTypes: ['violations'] })
        return result.violations
          .filter(({ impact }) => ['critical', 'serious'].includes(impact))
          .map(({ id, impact, nodes }) => ({ id, impact, count: nodes.length }))
      })
      expect(violations, `${route.name} at ${width}px`).toEqual([])
    }
  }
})

test('200% text enlargement and reduced motion preserve both reading surfaces', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const route of pages) {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto(`${route.origin}${route.path}`, { waitUntil: 'domcontentloaded' })
    if (route.name === 'evidence') {
      await page.locator('details').evaluateAll((details) => details.forEach((detail) => { detail.open = true }))
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    const geometry = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      transitionDuration: getComputedStyle(document.querySelector('.release-link, .evidence-disclosure summary')).transitionDuration,
    }))
    expect(geometry.scrollWidth, `${route.name} at 200% text`).toBeLessThanOrEqual(geometry.clientWidth)
    expect(Number.parseFloat(geometry.transitionDuration), `${route.name} reduced motion duration`).toBeLessThanOrEqual(0.00001)
  }
})

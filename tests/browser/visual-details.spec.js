import { expect, test } from '@playwright/test'

const routes = ['/', '/protocol', '/network', '/build', '/operate', '/research']
const widths = [320, 390, 768, 1440]

async function open(page, route, width) {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(route, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#main-content h1')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

test('labels on the light callout keep readable contrast', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const route of ['/build', '/operate']) {
    await open(page, route, 1440)
    const ratio = await page.locator('.topic-callout .eyebrow').evaluate((label) => {
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const paint = (...colors) => {
        for (const color of colors) {
          context.fillStyle = color
          context.fillRect(0, 0, 1, 1)
        }
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
      }
      const luminance = (rgb) => rgb
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
        .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0)
      const canvas = getComputedStyle(document.body).backgroundColor
      const panel = getComputedStyle(label.closest('.topic-callout')).backgroundColor
      const [light, dark] = [
        luminance(paint(canvas, panel)),
        luminance(paint(canvas, panel, getComputedStyle(label).color)),
      ].sort((a, b) => b - a)
      return (light + 0.05) / (dark + 0.05)
    })
    expect(ratio, route).toBeGreaterThanOrEqual(4.5)
  }
})

test('interactive controls fade on hover instead of snapping', async ({ page }) => {
  await open(page, '/', 1440)
  for (const selector of ['.hero .button', '.icon-button', '.journey-grid a', '.marketing-nav__links a']) {
    await expect(page.locator(selector).first(), selector).toHaveCSS('transition-duration', /^0\.18s/)
  }
})

test('wrapped headings, panel text, and page bands stay aligned', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const route of routes) {
    for (const width of widths) {
      await open(page, route, width)
      const faults = await page.evaluate(() => {
        const problems = []
        const textLeft = (element) => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
          let left = Infinity
          while (walker.nextNode()) {
            if (!walker.currentNode.textContent.trim()) continue
            const range = document.createRange()
            range.selectNodeContents(walker.currentNode)
            const bounds = range.getBoundingClientRect()
            if (bounds.width) left = Math.min(left, bounds.left)
          }
          return left
        }

        for (const line of document.querySelectorAll('.smoke-text__line')) {
          let previous = null
          let first = null
          for (const word of line.querySelectorAll('.smoke-text__word')) {
            const bounds = word.getBoundingClientRect()
            first ??= bounds
            if (previous && bounds.top > previous.top + 4 && Math.abs(bounds.left - first.left) > 1) {
              problems.push(`indented heading line: ${line.textContent}`)
            }
            previous = bounds
          }
        }

        const panels = [
          '.protocol-mechanics article', '.protocol-steps li', '.protocol-faq details',
          '.network-mechanics article', '.network-steps li', '.network-faq details',
          '.migration-path li', '.operator-requirements article', '.continuity-section',
          '.research-timeline > li', '.research-updates > li', '.research-card summary', '.research-gates > div',
        ]
        for (const panel of document.querySelectorAll(panels.join(','))) {
          const inset = textLeft(panel) - panel.getBoundingClientRect().left
          if (inset < 15) problems.push(`text on panel edge (${inset}px): ${panel.textContent.slice(0, 40)}`)
        }

        const header = document.querySelector('.research-hub > .page-header')
        const band = document.querySelector('.research-hub > .campaign-bridge')
        if (header && band) {
          const [a, b] = [header.getBoundingClientRect(), band.getBoundingClientRect()]
          if (Math.abs(a.left - b.left) > 1 || Math.abs(a.right - b.right) > 1) problems.push('research band ignores page margins')
        }

        for (const button of document.querySelectorAll('.topic-section-intro .button, .operator-requirements .button')) {
          const [a, b] = [button.getBoundingClientRect(), button.nextElementSibling.getBoundingClientRect()]
          if (b.left - a.right < 12 && b.top - a.bottom < 8) problems.push('button touches the next link')
        }

        if (document.documentElement.scrollWidth > document.documentElement.clientWidth) problems.push('horizontal overflow')
        return problems
      })
      expect(faults, `${route} at ${width}px`).toEqual([])
    }
  }
})

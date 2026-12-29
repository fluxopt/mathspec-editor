import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/host.html')
  await expect(page.locator('.cm-content')).toContainText('power from one bus')
})

test('the language adds no gutters of its own', async ({ page }) => {
  await expect(page.locator('.cm-foldGutter')).toHaveCount(1)
  await expect(page.locator('.cm-lineNumbers')).toHaveCount(1)
})

test('names have their dark colours under a dark theme, in a quoted expression too', async ({ page }) => {
  const quoted = page.locator('.cm-line', { hasText: 'where: "connection[role]' })
  await expect(quoted.getByText('connection', { exact: true })).toHaveCSS('color', 'rgb(17, 216, 206)')
  await expect(quoted.getByText('role', { exact: true })).toHaveCSS('color', 'rgb(180, 138, 242)')
})

test('keys and names complete in the completion the editor has', async ({ page }) => {
  await page.locator('.cm-content').press('Control+End')
  await page.keyboard.type('expressions:\n  total: { exp', { delay: 20 })
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('expression')
  await page.waitForTimeout(150)
  await page.keyboard.press('Enter')
  await page.keyboard.type('capa', { delay: 20 })
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('capacity')
})

test('a key in braces explains itself on hover', async ({ page }) => {
  await page.getByText('dtype', { exact: true }).first().hover()
  await expect(page.locator('.cm-schema-hover')).toContainText('one of int, str, datetime')
})

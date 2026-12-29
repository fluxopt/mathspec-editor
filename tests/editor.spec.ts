import { expect, type Page, test } from '@playwright/test'

const editor = (page: Page) => page.getByLabel('The model, in YAML')
/** The first *text* that the editor colours as *kind*. */
const word = (page: Page, kind: string, text: string) => page.locator(`.cm-content .cm-ms-${kind}`, { hasText: new RegExp(`^${text}$`) }).first()

/** Bring the expressions into view: the editor colours only the lines that show. */
const scroll = async (page: Page) => {
  await page.locator('.cm-scroller').hover()
  await page.mouse.wheel(0, 500)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(editor(page)).toContainText('power from one bus')
})

for (const { scheme, variable } of [
  { scheme: 'light', variable: 'rgb(189, 54, 5)' },
  { scheme: 'dark', variable: 'rgb(242, 148, 106)' },
] as const)
  test(`a variable has its colour in ${scheme} mode, the same in the legend`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await scroll(page)
    await expect(word(page, 'choice', 'flow')).toHaveCSS('color', variable)
    await expect(page.locator('.spec-legend .cm-ms-choice')).toHaveCSS('color', variable)
  })

test('typing offers a name, and taking it writes it', async ({ page }) => {
  await editor(page).press('Control+End')
  await page.keyboard.type('assumptions:\n  fine: capa', { delay: 20 })
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('capacity')
  await page.waitForTimeout(150)
  await page.keyboard.press('Enter')
  await expect(editor(page)).toContainText('fine: capacity')
})

test('a name explains itself on hover, inside braces too', async ({ page }) => {
  await scroll(page)
  await word(page, 'data', 'capacity').hover()
  await expect(page.locator('.cm-schema-hover')).toHaveText('capacity: parameter over unit — the most a unit can draw at its input')
})

test('a key explains itself on hover', async ({ page }) => {
  await editor(page).getByText('mappings', { exact: true }).first().hover()
  await expect(page.locator('.cm-schema-hover')).toContainText('Mappings')
})

test('a refusal is marked on the line it names until the text changes', async ({ page }) => {
  await page.getByLabel('Refusal').fill("Constraint 'balance': no such thing")
  await expect(page.locator('.cm-line', { has: page.locator('.cm-lintRange-error') })).toHaveText(/expression: supply \+/)
  await editor(page).press('Control+Home')
  await page.keyboard.type('# note\n')
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(0)
})

test('another file replaces the text and its names', async ({ page }) => {
  await page.getByLabel('Example').selectOption('piecewise.yaml')
  await expect(word(page, 'choice', 'dispatch')).toBeVisible()
  await expect(page.locator('.cm-ms-unknown').filter({ visible: true }).and(page.locator('.cm-content *'))).toHaveCount(0)
})

import { expect, test, type Page } from '@playwright/test'
import { DEFAULT_SETTINGS, ZGame } from '../../src/lib/zetamac'

const SYM: Record<string, string> = { '+': '+', '-': '–', '*': '×', '/': '÷' }

function solve(text: string): number {
  const [a, op, b] = text.trim().split(/\s+/)
  const x = Number(a)
  const y = Number(b)
  return op === '+' ? x + y : op === '–' ? x - y : op === '×' ? x * y : x / y
}

// Each Playwright test runs in a fresh browser context, so IndexedDB starts empty.
async function fresh(page: Page, path = '') {
  await page.goto(path)
}

test('full seeded 120 s Zetamac game with simulated input', async ({ page }) => {
  await page.clock.install()
  await fresh(page, '?seed=42#/zetamac/play')
  await page.getByTestId('z-start').click()
  const input = page.getByTestId('z-input')
  await expect(input).toBeFocused()

  // the seeded sequence matches the engine exactly
  const ref = new ZGame(42, DEFAULT_SETTINGS, 0)
  const solved = 40
  for (let i = 0; i < solved; i++) {
    const text = (await page.getByTestId('z-problem').textContent())!
    expect(text.replace(/\s+/g, ' ').trim()).toBe(`${ref.current.a} ${SYM[ref.current.op]} ${ref.current.b}`)
    const ans = String(solve(text))
    if (i % 10 === 3) {
      await input.pressSequentially('9') // a wrong keystroke unless the answer starts with 9
      await input.press('Backspace')
    }
    await input.pressSequentially(ans, { delay: 5 }) // advances without Enter
    ref.input(String(ref.current.answer), i)
    await expect(page.getByTestId('z-score')).toHaveText(String(i + 1))
    await page.clock.runFor(2000)
  }
  await page.clock.runFor(120000)
  await expect(page.getByTestId('z-done')).toBeVisible()
  await expect(page.getByTestId('z-done')).toContainText(String(solved))

  // the game auto-logged 2 minutes to mental math
  await page.goto('#/dashboard')
  await expect(page.getByTestId('zplan')).toBeVisible()
  await expect(page.getByTestId('tile-mental-math')).toContainText('2m')
})

test('one-tap tile logs the usual amount, with undo', async ({ page }) => {
  await fresh(page, '#/dashboard')
  const left = page.getByTestId('left-today')
  await expect(left).toHaveText('6h 15m') // 0.25+2+1.25+1.75+1 (Java is 0 before Jan 5)
  await page.getByRole('button', { name: 'Log 1h to LeetCode' }).click()
  await expect(left).toHaveText('5h 15m')
  await expect(page.getByTestId('tile-leetcode')).toContainText('1h')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(left).toHaveText('6h 15m')
})

test('quick-log sheet: pick track and amount without typing', async ({ page, isMobile }) => {
  await fresh(page, '#/dashboard')
  const left = page.getByTestId('left-today')
  if (isMobile) await page.getByTestId('quicklog-bar').click()
  else await page.keyboard.press('l')
  const dialog = page.getByRole('dialog', { name: 'Quick log' })
  await dialog.getByRole('button', { name: 'LeetCode' }).click()
  await dialog.getByRole('button', { name: '1.5h' }).click()
  await dialog.getByRole('button', { name: 'Plus 15 minutes' }).click()
  await expect(dialog.getByTestId('ql-amount')).toHaveText('1h45')
  await dialog.getByRole('button', { name: 'Log 1h45' }).click()
  await expect(dialog).toBeHidden()
  await expect(left).toHaveText('4h 30m')
  await expect(page.getByRole('status')).toContainText('Logged 1h45 to LeetCode')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(left).toHaveText('6h 15m')
  // the sheet remembers the amount as the tile's new one-tap default
  await expect(page.getByRole('button', { name: 'Log 1h45 to LeetCode' })).toBeVisible()
})

test('dashboard updates after logs and one-tap outreach', async ({ page }) => {
  await fresh(page, '#/dashboard')
  await page.keyboard.press('l')
  const dialog = page.getByRole('dialog', { name: 'Quick log' })
  await dialog.getByRole('button', { name: 'Outreach' }).click()
  await dialog.getByRole('button', { name: '1h', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add a note' }).click()
  await dialog.getByLabel('Note').fill('three founder emails')
  await expect(page.getByTestId('left-today')).toHaveText('6h 15m')
  await dialog.getByRole('button', { name: 'Log 1h' }).click()
  await expect(page.getByTestId('left-today')).toHaveText('5h 15m')
  await page.goto('#/tracks/outreach')
  await page.getByTestId('outreach-add').click()
  await page.getByLabel('Company').fill('Acme')
  await page.getByTestId('outreach-add').click()
  await page.goto('#/dashboard')
  await expect(page.getByTestId('units-outreach')).toContainText('2/50')
})

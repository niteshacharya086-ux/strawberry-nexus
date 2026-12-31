import { test, expect } from '@playwright/test'

test('Pages subpath loads WASM, preserves hash routes and reloads offline', async ({ page, context }) => {
  const wasm: string[] = []
  const errors: string[] = []
  page.on('response', response => {
    if (response.url().includes('.wasm') && response.ok()) wasm.push(response.url())
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Guild command center' })).toBeVisible()
  expect(wasm.some(url => url.includes('/strawberry-nexus/assets/'))).toBe(true)
  await expect(page.getByText('Ready for offline use')).toBeVisible()
  await page.getByRole('link', { name: 'File Manager' }).click()
  await expect(page.getByRole('heading', { name: 'File Manager' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'File Manager' })).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'File Manager' })).toBeVisible()
  expect(errors).toEqual([])
})

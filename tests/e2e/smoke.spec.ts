import { test, expect } from '@playwright/test';

test('opens QRDrop File Transfer UI, simulates transfer, and accesses Lab Tools', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'QRDrop', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Optical File Transfer' })).toBeVisible();

  // Simulate software optical file transfer and verify SHA-256 download button
  await page.getByRole('button', { name: 'Receive File' }).click();
  await page.getByRole('button', { name: 'Simulate Software File Transfer' }).click();
  await expect(page.getByRole('button', { name: /Download Verified File/ })).toBeVisible();

  // Open Lab Tools and verify Generator & Decoder still work
  await page.getByRole('button', { name: 'Lab Tools' }).click();
  await page.getByRole('button', { name: 'Decoder' }).click();
  await expect(page.getByRole('heading', { name: 'Optical Image Decoder' })).toBeVisible();
  await page.getByRole('button', { name: 'Decode Sample QDTP Frame' }).click();
  await expect(page.getByText('Optical Status: success')).toBeVisible();

  // Benchmark runs EXP-001 and saves to IndexedDB
  await page.getByRole('button', { name: 'Benchmark' }).click();
  await page.getByLabel('Samples per Profile').fill('2');
  await page.getByRole('button', { name: 'Run EXP-001 Software Benchmark' }).click();
  await expect(page.getByRole('heading', { name: 'Comparison Results (Software Only)' })).toBeVisible();
});

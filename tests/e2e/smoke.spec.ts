import { test, expect } from '@playwright/test';

test('opens QD-Vision Lab shell and runs QR Native generator and decoder', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'QD-Vision Lab', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Optical Profiles' })).toBeVisible();

  // Generator renders a QR Native symbol
  await page.getByRole('button', { name: 'Generator' }).click();
  await expect(page.getByRole('heading', { name: 'Optical Symbol Generator' })).toBeVisible();
  await expect(page.getByText('QR Version:')).toBeVisible();

  // Decoder decodes both QR Native and QD-Vision Mono sample frames in-browser
  await page.getByRole('button', { name: 'Decoder' }).click();
  await expect(page.getByRole('heading', { name: 'Optical Image Decoder' })).toBeVisible();
  await page.getByRole('button', { name: 'Decode Sample QDTP Frame' }).click();
  await expect(page.getByText('Optical Status: success')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Parsed QDTP Frame' })).toBeVisible();

  await page.getByLabel('Optical Profile').selectOption('qdv-mono');
  await page.getByRole('button', { name: 'Decode Sample QDTP Frame' }).click();
  await expect(page.getByText('Optical Status: success')).toBeVisible();

  await page.getByLabel('Optical Profile').selectOption('qdv-color4');
  await page.getByRole('button', { name: 'Decode Sample QDTP Frame' }).click();
  await expect(page.getByText('Optical Status: success')).toBeVisible();

  // Calibration lab renders confusion matrix
  await page.getByRole('button', { name: 'Calibration' }).click();
  await expect(page.getByRole('heading', { name: 'Color4 Calibration & Classifier Lab' })).toBeVisible();
  await expect(page.getByText('Accuracy (Classified):')).toBeVisible();

  // Benchmark runs EXP-001 and saves to IndexedDB
  await page.getByRole('button', { name: 'Benchmark' }).click();
  await expect(page.getByRole('heading', { name: 'Research Benchmark Workbench (EXP-001)' })).toBeVisible();
  await page.getByLabel('Samples per Profile').fill('2');
  await page.getByRole('button', { name: 'Run EXP-001 Software Benchmark' }).click();
  await expect(page.getByRole('heading', { name: 'Comparison Results (Software Only)' })).toBeVisible();

  // Experiments lists saved runs
  await page.getByRole('button', { name: 'Experiments' }).click();
  await expect(page.getByRole('heading', { name: 'Recorded Experiment Runs' })).toBeVisible();
  await expect(page.getByText('Saved Runs (3)')).toBeVisible();

  // File Transfer simulates full software optical transfer with SHA-256 verification
  await page.getByRole('button', { name: 'File Transfer' }).click();
  await expect(page.getByRole('heading', { name: 'QDTP Optical File Transfer' })).toBeVisible();
  await page.getByRole('button', { name: 'Receive File' }).click();
  await page.getByRole('button', { name: 'Simulate Software File Transfer' }).click();
  await expect(page.getByRole('button', { name: /Download Verified File/ })).toBeVisible();

  // Camera Lab shows explicit start/stop controls
  await page.getByRole('button', { name: 'Camera Lab' }).click();
  await expect(page.getByRole('button', { name: 'Start Camera' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeDisabled();
});

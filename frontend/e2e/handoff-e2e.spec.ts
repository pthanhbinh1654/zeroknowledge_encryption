import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

test.describe('Zero-Knowledge Secure Handoff Real Browser E2E Flows', () => {
  test('Flow 1: Portable .locked.html Vault -> Double-click via file:// Offline -> Wrong/Right Password Decrypt', async ({
    page,
    context,
  }, testInfo) => {
    const originalContent =
      'Confidential Contract 2026 — Xin chào Việt Nam 🔐 Offline Forever!';
    const srcPath = testInfo.outputPath('secret-contract.txt');
    await fs.writeFile(srcPath, originalContent, 'utf8');

    await page.goto('/offline');
    await page.getByTestId('offline-file-input').setInputFiles(srcPath);
    await page.getByTestId('offline-password-input').fill('Offline-Vault-Pass!2026');
    await page.getByTestId('offline-note-input').fill('Q4 Signed Contract — open offline');
    await page.getByTestId('build-offline-html-btn').click();

    await expect(page.getByTestId('offline-html-result')).toContainText(
      'secret-contract.txt.locked.html'
    );

    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('download-offline-html-btn').click();
    const dl = await dlPromise;
    const lockedHtmlPath = testInfo.outputPath(dl.suggestedFilename());
    await dl.saveAs(lockedHtmlPath);

    // Open the standalone .locked.html directly via file:// with ZERO server involvement!
    const offlinePage = await context.newPage();
    await offlinePage.goto(pathToFileURL(lockedHtmlPath).href);

    await expect(offlinePage.locator('body')).toContainText('secret-contract.txt');
    await expect(offlinePage.locator('body')).toContainText('Q4 Signed Contract — open offline');

    // Wrong password must fail cleanly
    await offlinePage.locator('#pw').fill('Wrong-Password-123');
    await offlinePage.locator('#btn').click();
    await expect(offlinePage.locator('#status')).toContainText('Wrong password');

    // Right password unlocks & reveals Download button (NO surprise auto-download!)
    await offlinePage.locator('#pw').fill('Offline-Vault-Pass!2026');
    await offlinePage.locator('#btn').click();
    await expect(offlinePage.locator('#status')).toContainText('Unlocked & verified');
    await expect(offlinePage.locator('#dl-btn')).toBeVisible();

    const recoverDlPromise = offlinePage.waitForEvent('download');
    await offlinePage.locator('#dl-btn').click();
    const recoverDl = await recoverDlPromise;
    const recoveredPath = testInfo.outputPath(
      `recovered-${path.basename(recoverDl.suggestedFilename())}`
    );
    await recoverDl.saveAs(recoveredPath);

    expect(await fs.readFile(recoveredPath, 'utf8')).toBe(originalContent);
    await offlinePage.close();
  });

  test('Flow 2: One-Time Self-Destructing Secret Link (/s/:id#<key>) with PIN & ML-DSA-65 Seal', async ({
    page,
  }) => {
    const secretEnv = 'DATABASE_URL=postgres://zk:super_secret_2026@db/prod\nAPI_KEY=sk_live_987654';

    await page.goto('/');
    await page.getByTestId('send-tab-text').click();
    await page.getByTestId('drop-text-title').fill('.env.production');
    await page.getByTestId('drop-text-input').fill(secretEnv);
    await page.getByTestId('drop-pin-input').fill('994411');
    await page.getByTestId('create-drop-btn').click();

    await expect(page.getByTestId('created-drop-card')).toBeVisible();
    const shareUrl = await page.getByTestId('created-drop-url').inputValue();
    expect(shareUrl).toContain('/s/');
    expect(shareUrl).toContain('#');

    // Open secret link as recipient
    await page.goto(shareUrl);
    await expect(page.getByTestId('open-drop-pin-input')).toBeVisible();
    await page.getByTestId('open-drop-pin-input').fill('994411');
    await page.getByTestId('claim-drop-btn').click();

    await expect(page.getByTestId('drop-unlocked-card')).toContainText(
      'Verified & Tamper-Seal Authentic'
    );
    await expect(page.getByTestId('drop-unlocked-card')).toContainText('self-destructed');
    await expect(page.getByTestId('revealed-secret-text')).toHaveText(secretEnv);

    // Reloading the link must confirm it burned (410 Gone)
    await page.reload();
    await expect(page.getByTestId('drop-burned-card')).toContainText('Secret No Longer Available');
  });

  test('Flow 3: Post-Quantum ML-KEM-1024 Request Dropzone (/r/:id) -> External Client Upload -> Owner Decrypt', async ({
    page,
    browser,
  }, testInfo) => {
    const clientPayload = 'Passport / ID Scan confidential payload from Alice (2026-Q4) 🔒';
    const clientFilePath = testInfo.outputPath('alice-id-scan.txt');
    await fs.writeFile(clientFilePath, clientPayload, 'utf8');

    // Step 1: Owner creates a Post-Quantum receive link on /request
    await page.goto('/request');
    await page.getByTestId('request-title-input').fill('Onboarding ID & Signed Contract');
    await page.getByTestId('create-request-btn').click();

    await expect(page.getByTestId('active-dropzone-card')).toContainText('ML-KEM-1024');
    const receiveUrl = await page.getByTestId('request-share-url').inputValue();
    expect(receiveUrl).toContain('/r/');

    // Step 2: External client opens /r/:id in a completely separate incognito browser context
    const clientContext = await browser.newContext();
    const clientPage = await clientContext.newPage();
    await clientPage.goto(receiveUrl);
    await expect(clientPage.locator('h1')).toContainText('Onboarding ID & Signed Contract');

    await clientPage.getByTestId('dropzone-file-input').setInputFiles(clientFilePath);
    await clientPage.getByTestId('dropzone-note-input').fill('From Alice');
    await clientPage.getByTestId('dropzone-submit-btn').click();
    await expect(clientPage.getByTestId('submit-success-card')).toContainText(
      'File Encrypted & Delivered Safely'
    );
    await clientContext.close();

    // Step 3: Owner refreshes inbox and decrypts locally with their ML-KEM-1024 private key
    await page.getByTestId('refresh-inbox-btn').click();
    const inbox = page.getByTestId('inbox-list');
    await expect(inbox).toContainText('alice-id-scan.txt');
    await expect(inbox).toContainText('From Alice');

    // Decrypt first (NO auto-download), then explicitly click Download button
    await inbox.locator('[data-testid^="decrypt-sub-"]').first().click();
    const downloadSubBtn = inbox.locator('[data-testid^="download-sub-"]').first();
    await expect(downloadSubBtn).toBeVisible();
    const dlPromise = page.waitForEvent('download');
    await downloadSubBtn.click();
    const dl = await dlPromise;
    const savedPath = testInfo.outputPath(`owner-decrypted-${dl.suggestedFilename()}`);
    await dl.saveAs(savedPath);

    expect(await fs.readFile(savedPath, 'utf8')).toBe(clientPayload);
  });
});

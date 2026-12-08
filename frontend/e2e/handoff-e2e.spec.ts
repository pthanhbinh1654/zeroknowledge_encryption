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

  test('Flow 4: Sent-drop session history, multi-file dropzone, Vietnamese .locked.html & key-file import', async ({
    page,
    browser,
  }, testInfo) => {
    // 1) Sent Drop session history survives reload & tracks live status + top copy button on /s/:id
    await page.goto('/');
    await page.getByTestId('send-tab-text').click();
    await page.getByTestId('drop-text-title').fill('session-history.env');
    await page.getByTestId('drop-text-input').fill('TOP_SECRET_LINE=12345\n'.repeat(20));
    await page.getByTestId('create-drop-btn').click();

    const shareUrl = await page.getByTestId('created-drop-url').inputValue();
    await expect(page.getByTestId('sent-drops-history')).toContainText('session-history.env');

    // Reload page -> history MUST persist in sessionStorage with live active status
    await page.reload();
    await expect(page.getByTestId('sent-drops-history')).toContainText('session-history.env');
    await expect(page.getByTestId('sent-drops-history')).toContainText(/1\/1 left|Còn 1\/1 lượt/i);

    // Open in fresh context -> Copy button must appear ABOVE revealed text
    const recvCtx = await browser.newContext();
    const recvPage = await recvCtx.newPage();
    await recvPage.goto(shareUrl);
    await recvPage.getByTestId('claim-drop-btn').click();
    await expect(recvPage.getByTestId('drop-unlocked-card')).toBeVisible();
    const copyBox = await recvPage.getByTestId('copy-drop-text-btn').boundingBox();
    const preBox = await recvPage.getByTestId('revealed-secret-text').boundingBox();
    expect(copyBox && preBox && copyBox.y < preBox.y).toBeTruthy();
    await recvCtx.close();

    // Refresh status on sender page -> must show Opened / Burned
    await page.getByTestId('refresh-drop-history-btn').click();
    await expect(page.getByTestId('sent-drops-history')).toContainText(/Opened \/ Burned|Đã mở hết/i);

    // 2) Multi-file Dropzone submit (2 files in one submission)
    const fileA = testInfo.outputPath('multi-a.txt');
    const fileB = testInfo.outputPath('multi-b.txt');
    await fs.writeFile(fileA, 'Multi payload A', 'utf8');
    await fs.writeFile(fileB, 'Multi payload B', 'utf8');

    await page.goto('/request');
    await page.getByTestId('request-title-input').fill('Multi-File Batch Dropzone');
    await page.getByTestId('create-request-btn').click();
    const dzUrl = await page.getByTestId('request-share-url').inputValue();

    const multiCtx = await browser.newContext();
    const multiPage = await multiCtx.newPage();
    await multiPage.goto(dzUrl);
    await multiPage.getByTestId('dropzone-file-input').setInputFiles([fileA, fileB]);
    await expect(multiPage.getByTestId('dropzone-selected-files')).toContainText('multi-a.txt');
    await expect(multiPage.getByTestId('dropzone-selected-files')).toContainText('multi-b.txt');
    await multiPage.getByTestId('dropzone-submit-btn').click();
    await expect(multiPage.getByTestId('submit-success-card')).toContainText(/2 Files|2 tệp/i);
    await multiCtx.close();

    // 3) Vietnamese .locked.html when UI is switched to VI + offline EN/VI toggle
    await page.goto('/offline');
    await page.getByRole('button', { name: /Toggle language/i }).click();
    await expect(page.locator('h1')).toContainText('Tệp Offline');
    await page.getByTestId('offline-file-input').setInputFiles(fileA);
    await page.getByTestId('offline-password-input').fill('MatKhauVi!2026');
    await page.getByTestId('build-offline-html-btn').click();
    const viDlPromise = page.waitForEvent('download');
    await page.getByTestId('download-offline-html-btn').click();
    const viDl = await viDlPromise;
    const viHtmlPath = testInfo.outputPath(viDl.suggestedFilename());
    await viDl.saveAs(viHtmlPath);

    const viCtx = await browser.newContext({ offline: true });
    const viPage = await viCtx.newPage();
    await viPage.goto(pathToFileURL(viHtmlPath).href);
    await expect(viPage.locator('#badge-el')).toContainText('Tệp Tự Giải Mã Ngoại Tuyến');
    await expect(viPage.locator('#btn')).toContainText('Mở khóa tệp');
    await viPage.locator('#lang-btn').click();
    await expect(viPage.locator('#badge-el')).toContainText('Offline Self-Decrypting Vault');
    await viCtx.close();

    // 4) Key-file import on /decrypt (Hybrid ML-KEM-1024)
    await page.goto('/encrypt');
    await page.getByTestId('encrypt-file-input').setInputFiles(fileA);
    await page.getByTestId('mode-hybrid').click();
    await page.getByTestId('generate-kem-btn').click();
    const privKeyB64 = await page.getByTestId('ephemeral-kem-privkey-box').locator('textarea').inputValue();
    await page.getByTestId('encrypt-submit-btn').click();
    await expect(page.getByTestId('encrypt-result-card')).toBeVisible();
    // Guest user must see Sign-in-to-Vault link (never silently hidden)
    await expect(page.getByTestId('login-to-save-vault-link')).toBeVisible();

    const encDlPromise = page.waitForEvent('download');
    await page.getByTestId('download-zkenc-btn').click();
    const encDl = await encDlPromise;
    const encPath = testInfo.outputPath(encDl.suggestedFilename());
    await encDl.saveAs(encPath);

    const keyFilePath = testInfo.outputPath('mlkem-private.key');
    await fs.writeFile(keyFilePath, privKeyB64, 'utf8');

    await page.goto('/decrypt');
    await page.getByTestId('decrypt-file-input').setInputFiles(encPath);
    await expect(page.getByTestId('import-privkey-btn')).toBeVisible();
    await page.getByTestId('decrypt-privkey-file-input').setInputFiles(keyFilePath);
    await expect(page.getByTestId('decrypt-privkey-input')).toHaveValue(privKeyB64);
    await page.getByTestId('decrypt-submit-btn').click();
    await expect(page.getByTestId('decrypt-result-card')).toBeVisible();
  });
});

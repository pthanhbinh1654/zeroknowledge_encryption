import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

test.describe('Full-App Bug-Hunt E2E Suite (Crypto Lab, Handoff Edge Cases, Auth, Vault, Settings)', () => {
  test('Audit 1: Crypto Lab — Camellia-CTR-HMAC + Scrypt, X25519 + Ed25519, Multi-file ZIP, Corrupt File, Detached Dilithium5 Sign/Verify', async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1A. Camellia-CTR-HMAC + Scrypt round-trip via /lab tabs
    const camelliaText = 'Camellia-CTR-HMAC + Scrypt payload — Kiểm thử toàn bộ thuật toán!';
    const camelliaFile = testInfo.outputPath('camellia-test.txt');
    await fs.writeFile(camelliaFile, camelliaText, 'utf8');

    await page.goto('/lab');
    // Verify generated password is immediately visible (type="text") + copyable (BUG-005)
    await page.getByTestId('generate-password-btn').click();
    await expect(page.getByTestId('encrypt-password-input')).toHaveAttribute('type', 'text');
    await expect(page.getByTestId('copy-encrypt-password-btn')).toBeVisible();

    // Verify Hybrid Kyber1024 keygen immediately reveals Private Key + Save box before encrypting (BUG-004)
    await page.getByTestId('mode-hybrid').click();
    await page.getByTestId('generate-kem-btn').click();
    await expect(page.getByTestId('ephemeral-kem-privkey-box')).toBeVisible();
    await page.getByTestId('mode-password').click();

    await page.getByTestId('encrypt-file-input').setInputFiles(camelliaFile);
    await page.getByTestId('cipher-select').selectOption('Camellia-CTR-HMAC');
    await page.getByTestId('kdf-select').selectOption('Scrypt');
    await page.getByTestId('encrypt-password-input').fill('Camellia-Pass!2026');
    await page.getByTestId('encrypt-submit-btn').click();

    await expect(page.getByTestId('encrypt-result-card')).toContainText('Camellia-CTR-HMAC');
    const dl1Promise = page.waitForEvent('download');
    await page.getByTestId('download-zkenc-btn').click();
    const dl1 = await dl1Promise;
    const camelliaZkenc = testInfo.outputPath(dl1.suggestedFilename());
    await dl1.saveAs(camelliaZkenc);

    // Switch to Decrypt & Inspect inside /lab
    await page.getByRole('button', { name: /Decrypt & Inspect/i }).click();
    await page.getByTestId('decrypt-file-input').setInputFiles(camelliaZkenc);
    await expect(page.getByTestId('decrypt-inspector-card')).toContainText('Camellia-CTR-HMAC');

    // Wrong password should show clean human-readable inline alert without blank toast (BUG-006)
    await page.getByTestId('decrypt-password-input').fill('WrongPass!');
    await page.getByTestId('decrypt-submit-btn').click();
    await expect(page.getByTestId('decrypt-error-alert')).toContainText(/Wrong password|Sai mật khẩu/i);
    await expect(page.getByTestId('decrypt-result-card')).toHaveCount(0);

    // Right password succeeds
    await page.getByTestId('decrypt-password-input').fill('Camellia-Pass!2026');
    await page.getByTestId('decrypt-submit-btn').click();
    await expect(page.getByTestId('decrypt-result-card')).toContainText('Integrity & Authenticity Verified');

    const dec1Promise = page.waitForEvent('download');
    await page.getByTestId('download-decrypted-btn').click();
    const dec1 = await dec1Promise;
    const dec1Path = testInfo.outputPath(`dec-${path.basename(dec1.suggestedFilename())}`);
    await dec1.saveAs(dec1Path);
    expect(await fs.readFile(dec1Path, 'utf8')).toBe(camelliaText);

    // 1B. Corrupt file dropped into Decrypt & Inspect -> inspect-error shown cleanly
    const corruptFile = testInfo.outputPath('not-encrypted.txt');
    await fs.writeFile(corruptFile, 'plain garbage not zkenc', 'utf8');
    await page.getByTestId('decrypt-file-input').setInputFiles(corruptFile);
    await expect(page.getByTestId('inspect-error')).toBeVisible();

    // 1C. Multi-file ZIP encrypt -> decrypt -> verify extracted archive entries
    const fA = testInfo.outputPath('alpha.txt');
    const fB = testInfo.outputPath('beta.txt');
    await fs.writeFile(fA, 'Alpha content', 'utf8');
    await fs.writeFile(fB, 'Beta content', 'utf8');

    await page.getByRole('button', { name: /Encrypt \(\.zkenc v1\)/i }).click();
    await page.getByTestId('encrypt-file-input').setInputFiles([fA, fB]);
    await page.getByTestId('kdf-select').selectOption('PBKDF2');
    await page.getByTestId('encrypt-password-input').fill('MultiFile-Pass!2026');
    await page.getByTestId('encrypt-submit-btn').click();
    await expect(page.getByTestId('encrypt-result-card')).toBeVisible();

    const dlMultiPromise = page.waitForEvent('download');
    await page.getByTestId('download-zkenc-btn').click();
    const dlMulti = await dlMultiPromise;
    const multiZkenc = testInfo.outputPath(dlMulti.suggestedFilename());
    await dlMulti.saveAs(multiZkenc);

    await page.getByRole('button', { name: /Decrypt & Inspect/i }).click();
    await page.getByTestId('decrypt-file-input').setInputFiles(multiZkenc);
    await page.getByTestId('decrypt-password-input').fill('MultiFile-Pass!2026');
    await page.getByTestId('decrypt-submit-btn').click();
    await expect(page.getByTestId('decrypt-result-card')).toContainText('Extracted Archive Contents (2)');
    await expect(page.getByTestId('decrypt-result-card')).toContainText('alpha.txt');
    await expect(page.getByTestId('decrypt-result-card')).toContainText('beta.txt');

    // 1D. Detached ML-DSA-87 (Dilithium5) Sign & Verify + quick signing keygen button (BUG-007)
    await page.getByRole('button', { name: /Keys, Sign & PQC Benchmark/i }).click();
    await page.getByTestId('quick-sign-keygen-btn').click();
    await page.getByTestId('keygen-algo-select').selectOption('Dilithium5');
    await page.getByTestId('keygen-btn').click();
    await expect(page.getByTestId('keygen-result')).toContainText('2592 B');

    await page.getByTestId('sign-file-input').setInputFiles(fA);
    await page.getByRole('button', { name: /^Sign File$/i }).click();
    await page.getByRole('button', { name: /^Verify Signature$/i }).click();
    await expect(page.locator('body')).toContainText('Detached signature verified successfully.');

    // Tampered file must fail verification
    await page.getByTestId('sign-file-input').setInputFiles(fB);
    await page.getByRole('button', { name: /^Verify Signature$/i }).click();
    await expect(page.locator('body')).toContainText('Signature verification failed!');

    expect(pageErrors).toEqual([]);
  });

  test('Audit 2: Send Secret Edge Cases (Wrong PIN retry on 1-time drop, Missing #key, Multi-download File) & Multi-file Offline .locked.html', async ({
    page,
    context,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 2A. 1-time PIN drop: entering WRONG PIN first must NOT permanently lock out retrying RIGHT PIN in the same page!
    await page.goto('/');
    await page.getByTestId('send-tab-text').click();
    await page.getByTestId('drop-text-title').fill('pin-retry-test.env');
    await page.getByTestId('drop-text-input').fill('SECRET_TOKEN=retry_ok_2026');
    await page.getByTestId('drop-pin-input').fill('778899');
    await page.getByTestId('create-drop-btn').click();
    await expect(page.getByTestId('created-drop-card')).toBeVisible();
    const shareUrl = await page.getByTestId('created-drop-url').inputValue();

    // Open WITHOUT #key fragment first -> verify warning & disabled unlock button
    const urlWithoutHash = shareUrl.split('#')[0];
    await page.goto(urlWithoutHash);
    await expect(page.locator('body')).toContainText('Missing decryption key after "#"');
    await expect(page.getByTestId('claim-drop-btn')).toBeDisabled();

    // Open WITH #key fragment -> enter WRONG PIN first, then retry RIGHT PIN!
    await page.goto(shareUrl);
    await page.getByTestId('open-drop-pin-input').fill('000000');
    await page.getByTestId('claim-drop-btn').click();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('drop-unlocked-card')).toHaveCount(0);

    // Retry with RIGHT PIN in the same session -> MUST succeed!
    await page.getByTestId('open-drop-pin-input').fill('778899');
    await page.getByTestId('claim-drop-btn').click();
    await expect(page.getByTestId('revealed-secret-text')).toHaveText('SECRET_TOKEN=retry_ok_2026');

    // 2B-0. Selecting an oversized (>100 MB) file on /offline must be rejected IMMEDIATELY on selection + flip EN/VI!
    const oversizedPath = testInfo.outputPath('oversized-110mb.bin');
    const fh = await fs.open(oversizedPath, 'w');
    await fh.truncate(110 * 1024 * 1024);
    await fh.close();

    await page.goto('/offline');
    await page.getByTestId('offline-file-input').setInputFiles(oversizedPath);
    await expect(page.locator('body')).not.toContainText('oversized-110mb.bin');
    await expect(page.getByTestId('build-offline-html-btn')).toBeDisabled();
    await expect(page.locator('body')).toContainText(/File is too large \(110\.0 MB\)|Tệp quá lớn \(110\.0 MB\)/i);
    await page.getByTestId('lang-toggle').click();
    await expect(page.locator('body')).toContainText(/Tệp quá lớn \(110\.0 MB\)|File is too large \(110\.0 MB\)/i);
    await page.getByTestId('lang-toggle').click();

    // 2B. Multi-file Offline .locked.html -> auto-zips into .zip and decrypts via file://
    const offA = testInfo.outputPath('doc1.txt');
    const offB = testInfo.outputPath('doc2.txt');
    await fs.writeFile(offA, 'Offline doc 1', 'utf8');
    await fs.writeFile(offB, 'Offline doc 2', 'utf8');

    await page.getByTestId('offline-file-input').setInputFiles([offA, offB]);
    await page.getByTestId('offline-password-input').fill('ZipVault!2026');
    await page.getByTestId('build-offline-html-btn').click();
    await expect(page.getByTestId('offline-html-result')).toContainText('.zip.locked.html');

    const dlOffPromise = page.waitForEvent('download');
    await page.getByTestId('download-offline-html-btn').click();
    const dlOff = await dlOffPromise;
    const lockedPath = testInfo.outputPath(dlOff.suggestedFilename());
    await dlOff.saveAs(lockedPath);

    const offlinePage = await context.newPage();
    await offlinePage.goto(pathToFileURL(lockedPath).href);
    await offlinePage.locator('#pw').fill('ZipVault!2026');
    await offlinePage.locator('#btn').click();
    await expect(offlinePage.locator('#dl-btn')).toBeVisible();
    const recoverZipPromise = offlinePage.waitForEvent('download');
    await offlinePage.locator('#dl-btn').click();
    const recoverZip = await recoverZipPromise;
    const zipPath = testInfo.outputPath(`rec-${recoverZip.suggestedFilename()}`);
    await recoverZip.saveAs(zipPath);
    const zipBytes = await fs.readFile(zipPath);
    // Standard ZIP magic header: PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    await offlinePage.close();

    expect(pageErrors).toEqual([]);
  });

  test('Audit 3: Full Auth -> Email OTP -> Dashboard -> Vault Upload/Decrypt/Rename/Download/Delete -> Profile -> Settings (Profile, 2FA, Password, Notifications)', async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    const server500s: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) {
        server500s.push(`${res.status()} ${res.url()}`);
      }
    });

    const uniqueSuffix = Date.now().toString().slice(-6);
    const email = `audit_${uniqueSuffix}@example.com`;
    const username = `audituser_${uniqueSuffix}`;
    const initialPass = 'AuditStrong!2026';
    const updatedPass = 'AuditNewPass!2027';

    // 3A. Register (no hCaptcha error!) -> Verify Email using dev OTP -> Lands on /dashboard (authenticated!)
    await page.goto('/register');
    await expect(page.locator('body')).not.toContainText('Missing siteKey');
    await page.locator('#username').fill(username);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(initialPass);
    await page.locator('#confirmPassword').fill(initialPass);
    await page.getByRole('button', { name: 'Đăng ký' }).click();

    await expect(page).toHaveURL(/\/verify-email/);
    await page.getByRole('button', { name: 'Điền nhanh' }).click();
    await page.getByRole('button', { name: /Xác thực/i }).click();

    // Must arrive on /dashboard and stay authenticated (NOT bounced to /login!)
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    await expect(page.getByTestId('mode-badge')).toContainText('Vault:');

    // Dashboard System Health must show non-empty status values (not undefined/blank)
    await expect(page.locator('body')).toContainText(/System Health|Tình trạng hệ thống/i);
    const healthSection = page.locator('h3', { hasText: /System Health|Tình trạng hệ thống/i }).locator('..');
    await expect(healthSection).not.toContainText('undefined');
    const healthBadges = healthSection.locator('span.rounded-full');
    await expect(healthBadges).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const txt = (await healthBadges.nth(i).textContent())?.trim() || '';
      expect(txt.length).toBeGreaterThan(0);
    }

    // 3B. Upload BOTH a Password file AND a Post-Quantum Hybrid (ML-KEM-1024) file to Self-Hosted Vault!
    const vaultPayload = `Vault round-trip payload ${uniqueSuffix} — Tiếng Việt 🔐`;
    const vaultSrcFile = testInfo.outputPath(`vault-doc-${uniqueSuffix}.txt`);
    await fs.writeFile(vaultSrcFile, vaultPayload, 'utf8');

    const hybridPayload = `Hybrid ML-KEM-1024 Vault payload ${uniqueSuffix} 🔑`;
    const hybridSrcFile = testInfo.outputPath(`hybrid-doc-${uniqueSuffix}.txt`);
    await fs.writeFile(hybridSrcFile, hybridPayload, 'utf8');

    await page.goto('/lab');
    // Hybrid ML-KEM-1024 -> Save to Vault (regression test for BUG-001/002!)
    await page.getByTestId('encrypt-file-input').setInputFiles(hybridSrcFile);
    await page.getByTestId('mode-hybrid').click();
    await page.getByTestId('generate-kem-btn').click();
    await page.getByTestId('encrypt-submit-btn').click();
    await expect(page.getByTestId('encrypt-result-card')).toBeVisible();
    const hybridPrivKey = await page.getByTestId('generated-kem-privkey-text').inputValue();
    await page.getByRole('button', { name: /Save Encrypted Copy to Self-Hosted Vault/i }).click();
    await expect(page.locator('body')).toContainText(/Saved encrypted ciphertext|Đã lưu bản mã/i);

    // Password file -> Save to Vault
    await page.getByTestId('mode-password').click();
    await page.getByTestId('encrypt-file-input').setInputFiles(vaultSrcFile);
    await page.getByTestId('kdf-select').selectOption('PBKDF2');
    await page.getByTestId('encrypt-password-input').fill('VaultFilePass!2026');
    await page.getByTestId('encrypt-submit-btn').click();
    await expect(page.getByTestId('encrypt-result-card')).toBeVisible();
    await page.getByRole('button', { name: /Save Encrypted Copy to Self-Hosted Vault/i }).click();
    await expect(page.locator('body')).toContainText(/Saved encrypted ciphertext|Đã lưu bản mã/i);

    // 3C. Manage files in Vault (/vault): decrypt Hybrid file with Private Key AND Password file with password!
    await page.goto('/vault');
    await expect(page.locator('table')).toContainText(`hybrid-doc-${uniqueSuffix}.txt`);
    await expect(page.locator('table')).toContainText(`vault-doc-${uniqueSuffix}.txt`);

    // Decrypt Hybrid ML-KEM-1024 file via auto-detected Private Key textarea (decrypt -> explicit download!)
    const hybridRow = page.locator('table tbody tr', { hasText: `hybrid-doc-${uniqueSuffix}.txt` });
    await hybridRow.locator('button[title="Giải mã và tải xuống"]').click();
    await expect(page.getByTestId('vault-decrypt-privkey-input')).toBeVisible();
    await page.getByTestId('vault-decrypt-privkey-input').fill(hybridPrivKey);
    await page.getByTestId('vault-decrypt-submit-btn').click();
    await expect(page.getByTestId('vault-download-decrypted-btn')).toBeVisible();
    const hybridDecPromise = page.waitForEvent('download');
    await page.getByTestId('vault-download-decrypted-btn').click();
    const hybridDec = await hybridDecPromise;
    const hybridDecPath = testInfo.outputPath(`vault-hybrid-dec-${hybridDec.suggestedFilename()}`);
    await hybridDec.saveAs(hybridDecPath);
    expect(await fs.readFile(hybridDecPath, 'utf8')).toBe(hybridPayload);
    await page.getByRole('button', { name: 'Đóng', exact: true }).click();

    // Decrypt Password file from Vault modal (decrypt -> explicit download!)
    const pwRow = page.locator('table tbody tr', { hasText: `vault-doc-${uniqueSuffix}.txt` });
    await pwRow.locator('button[title="Giải mã và tải xuống"]').click();
    await page.getByPlaceholder('Nhập mật khẩu mã hóa file').fill('VaultFilePass!2026');
    await page.getByTestId('vault-decrypt-submit-btn').click();
    await expect(page.getByTestId('vault-download-decrypted-btn')).toBeVisible();
    const vaultDecPromise = page.waitForEvent('download');
    await page.getByTestId('vault-download-decrypted-btn').click();
    const vaultDec = await vaultDecPromise;
    const vaultDecPath = testInfo.outputPath(`vault-dec-${vaultDec.suggestedFilename()}`);
    await vaultDec.saveAs(vaultDecPath);
    expect(await fs.readFile(vaultDecPath, 'utf8')).toBe(vaultPayload);
    await page.getByRole('button', { name: 'Đóng', exact: true }).click();

    // Download encrypted copy from Vault -> must be canonical .zkenc with ZKENC\x01 magic header! (BUG-010)
    const vaultEncDlPromise = page.waitForEvent('download');
    await pwRow.locator('button[title="Tải xuống file đã mã hóa"]').click();
    const vaultEncDl = await vaultEncDlPromise;
    expect(vaultEncDl.suggestedFilename()).toMatch(/\.zkenc$/);
    const vaultEncPath = testInfo.outputPath(`vault-enc-${vaultEncDl.suggestedFilename()}`);
    await vaultEncDl.saveAs(vaultEncPath);
    const encBytes = await fs.readFile(vaultEncPath);
    expect(encBytes.length).toBeGreaterThan(20);
    expect(encBytes.subarray(0, 5).toString('ascii')).toBe('ZKENC');
    expect(encBytes[5]).toBe(0x01);

    // Rename file in Vault
    await pwRow.locator('button[title="Đổi tên file"]').click();
    const renameInput = page.locator('table input[type="text"]').first();
    await renameInput.fill(`renamed-doc-${uniqueSuffix}.txt`);
    await renameInput.press('Enter');
    await expect(page.locator('table')).toContainText(`renamed-doc-${uniqueSuffix}.txt`);

    // Delete file in Vault -> confirm in accessible modal & persist deleted after page reload!
    await page
      .locator('table tbody tr', { hasText: `renamed-doc-${uniqueSuffix}.txt` })
      .locator('button[title="Xóa file"]')
      .click();
    await page.getByTestId('confirm-delete-btn').click();
    await expect(page.locator('body')).not.toContainText(`renamed-doc-${uniqueSuffix}.txt`);
    await page.reload();
    await expect(page.locator('body')).not.toContainText(`renamed-doc-${uniqueSuffix}.txt`);

    // 3C-2. Dashboard MUST reflect real Vault count (1 file, 1 cipher) & recent file (regression for BUG-016!)
    await page.goto('/dashboard');
    await expect(page.locator('body')).toContainText(`hybrid-doc-${uniqueSuffix}.txt`);
    await expect(page.getByTestId('dashboard-kpi-files')).toHaveText('1');
    await expect(page.getByTestId('dashboard-kpi-algos')).toHaveText('1');

    // 3D. Profile page renders cleanly AND clicking 2FA link deep-links directly into Settings -> Security tab (BUG-017!)
    await page.goto('/profile');
    await expect(page.locator('body')).toContainText(email);
    await expect(page.locator('body')).toContainText(/Verified|Đã xác thực/i);
    await page.getByTestId('profile-enable-2fa-link').click();
    await expect(page).toHaveURL(/\/settings\?tab=security/);
    await expect(page.getByTestId('toggle-2fa-btn')).toBeVisible();

    // 3E. Settings page: Update Profile, Toggle 2FA, Change Password, Toggle Notifications (+ honest SMTP notice)
    await page.getByTestId('settings-tab-profile').click();
    await expect(page.locator('h1')).toContainText(/Profile Settings|Cài đặt Hồ sơ/i);

    // Update username
    const updatedUsername = `${username}_v2`;
    const usernameInput = page.locator('form input[type="text"]').first();
    await usernameInput.fill(updatedUsername);
    await page.getByRole('button', { name: /Save Profile|Cập nhật thông tin/i }).click();
    await expect(page.locator('body')).toContainText(/Profile updated successfully|Cập nhật thông tin thành công/i);

    // Security tab: Enable 2FA ON, Change Password -> Logout -> Verify REAL 2FA Login OTP Flow!
    await page.getByTestId('settings-tab-security').click();
    const twoFaToggle = page.getByTestId('toggle-2fa-btn');
    await twoFaToggle.click();
    await expect(page.locator('body')).toContainText(/Two-factor authentication enabled|Đã bật xác thực 2 yếu tố/i);

    // Change Password
    const pwInputs = page.locator('form input[type="password"]');
    await pwInputs.nth(0).fill(initialPass);
    await pwInputs.nth(1).fill(updatedPass);
    await pwInputs.nth(2).fill(updatedPass);
    await page.getByRole('button', { name: /Update Password|Đổi mật khẩu/i }).click();
    await expect(page.locator('body')).toContainText(/Password changed successfully|Đổi mật khẩu thành công/i);

    // Notifications tab: Toggle first switch and verify honest SMTP notice is visible (BUG-018/019)
    await page.getByTestId('settings-tab-notifications').click();
    await expect(page.locator('body')).toContainText(/SMTP_SERVER/i);
    const firstNotifToggle = page.getByTestId('notif-toggle-email_enabled');
    const classBefore = (await firstNotifToggle.getAttribute('class')) || '';
    await firstNotifToggle.click();
    await expect(firstNotifToggle).not.toHaveAttribute('class', classBefore);

    // Logout -> Login WITH 2FA ENABLED -> MUST show TwoFactorStep (NOT bounce back to blank /login!)
    await page.getByTitle(/Sign out|Đăng xuất/i).click();
    await expect(page.getByTitle(/Sign out|Đăng xuất/i)).toBeHidden({ timeout: 10_000 });
    await page.goto('/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(updatedPass);
    await page.getByRole('button', { name: /Sign In|Đăng nhập/i }).click();
    await expect(page.getByTestId('twofa-step-card')).toBeVisible();
    await page.getByTestId('twofa-quick-fill-btn').click();
    await page.getByTestId('twofa-verify-btn').click();
    await expect(page).toHaveURL(/\/(dashboard|settings)/, { timeout: 15_000 });

    // Disable 2FA so Forgot/Reset Password flow can test password-only login next
    await page.goto('/settings?tab=security');
    await page.getByTestId('toggle-2fa-btn').click();
    await expect(page.locator('body')).toContainText(/Two-factor authentication disabled|Đã tắt xác thực 2 yếu tố/i);

    // Logout and test Forgot Password -> Dev OTP -> Reset Password -> Login with reset password!
    await page.getByTitle(/Sign out|Đăng xuất/i).click();
    await expect(page.getByTitle(/Sign out|Đăng xuất/i)).toBeHidden({ timeout: 10_000 });
    await page.goto('/forgot-password');
    await page.locator('#email').fill(email);
    await page.getByRole('button', { name: 'Gửi mã OTP' }).click();
    await page.getByRole('button', { name: 'Tiếp tục đặt lại mật khẩu' }).click();
    await expect(page).toHaveURL(/\/reset-password/);
    await page.getByRole('button', { name: 'Điền nhanh' }).click();
    await page.getByRole('button', { name: /Xác thực OTP/i }).click();

    const finalPass = 'AuditResetFinal!2028';
    const resetPwInputs = page.locator('form input[type="password"]');
    await resetPwInputs.nth(0).fill(finalPass);
    await resetPwInputs.nth(1).fill(finalPass);
    await page.getByRole('button', { name: /Đặt lại mật khẩu/i }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });

    // Login back with the RESET password
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(finalPass);
    await page.getByRole('button', { name: /Sign In|Đăng nhập/i }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });

    expect(server500s).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

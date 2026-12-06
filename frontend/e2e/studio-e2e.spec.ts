import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test.describe('ZK-PQC Studio Real Browser E2E Flows', () => {
  test('Scenario 1: Zero-login Password Encrypt -> Download .zkenc -> Auto-Inspect & Decrypt Round-Trip', async ({
    page,
  }, testInfo) => {
    const originalText = 'Zero-Knowledge E2E Unicode payload: Xin chào 🔐 日本語 2026!';
    const srcFilePath = testInfo.outputPath('sample-unicode.txt');
    await fs.writeFile(srcFilePath, originalText, 'utf8');

    await page.goto('/encrypt');
    await expect(page.getByTestId('mode-badge')).toContainText('Local-Only Mode');

    // Verify EN <-> VI language toggle works cleanly
    await page.getByTestId('lang-toggle').click();
    await expect(page.getByTestId('mode-badge')).toContainText('Chế độ Cục bộ');
    await page.getByTestId('lang-toggle').click();
    await expect(page.getByTestId('mode-badge')).toContainText('Local-Only Mode');

    // Upload file, select PBKDF2 for fast deterministic E2E, enter password, encrypt
    await page.getByTestId('encrypt-file-input').setInputFiles(srcFilePath);
    await page.getByTestId('kdf-select').selectOption('PBKDF2');
    await page.getByTestId('encrypt-password-input').fill('E2E-Strong-Password!2026');
    await page.getByTestId('encrypt-submit-btn').click();

    await expect(page.getByTestId('encrypt-result-card')).toContainText('sample-unicode.txt.zkenc');

    // Download actual .zkenc binary container from browser
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-zkenc-btn').click();
    const download = await downloadPromise;
    const zkencPath = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(zkencPath);

    // Confirm magic header "ZKENC\x01" on downloaded file
    const savedBytes = await fs.readFile(zkencPath);
    expect(savedBytes.subarray(0, 5).toString('ascii')).toBe('ZKENC');
    expect(savedBytes[5]).toBe(1);

    // Navigate to Decrypt & Inspect without login
    await page.goto('/decrypt');
    await page.getByTestId('decrypt-file-input').setInputFiles(zkencPath);

    const inspector = page.getByTestId('decrypt-inspector-card');
    await expect(inspector).toContainText('zkenc-v1');
    await expect(inspector).toContainText('sample-unicode.txt');
    await expect(inspector).toContainText('AES-256-GCM');

    // Decrypt with correct password and verify recovered bytes match byte-for-byte
    await page.getByTestId('decrypt-password-input').fill('E2E-Strong-Password!2026');
    await page.getByTestId('decrypt-submit-btn').click();

    await expect(page.getByTestId('decrypt-result-card')).toContainText(
      'Integrity & Authenticity Verified'
    );

    const decDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-decrypted-btn').click();
    const decDownload = await decDownloadPromise;
    const recoveredPath = testInfo.outputPath(path.basename(decDownload.suggestedFilename()));
    await decDownload.saveAs(recoveredPath);

    const recoveredText = await fs.readFile(recoveredPath, 'utf8');
    expect(recoveredText).toBe(originalText);
  });

  test('Scenario 2: Post-Quantum ML-KEM-1024 Hybrid + ML-DSA-65 Detached Signature E2E Round-Trip', async ({
    page,
  }, testInfo) => {
    const payload = 'Quantum-Resistant NIST FIPS 203 + FIPS 204 Document Content';
    const srcPath = testInfo.outputPath('pqc-contract.txt');
    await fs.writeFile(srcPath, payload, 'utf8');

    await page.goto('/encrypt');
    await page.getByTestId('encrypt-file-input').setInputFiles(srcPath);
    await page.getByTestId('mode-hybrid').click();
    await page.getByTestId('cipher-select').selectOption('XChaCha20-Poly1305');
    await page.getByTestId('generate-kem-btn').click();

    await expect(page.getByTestId('recipient-pubkey-input')).not.toHaveValue('');
    await page.getByTestId('enable-signing-checkbox').check();
    await page.getByTestId('encrypt-submit-btn').click();

    await expect(page.getByTestId('encrypt-result-card')).toContainText('KEM: Kyber1024');
    await expect(page.getByTestId('encrypt-result-card')).toContainText('Dilithium3');

    const privateKeyBase64 = await page
      .getByTestId('generated-kem-privkey-text')
      .inputValue();
    expect(privateKeyBase64.length).toBeGreaterThan(200);

    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('download-zkenc-btn').click();
    const dl = await dlPromise;
    const zkencPath = testInfo.outputPath(dl.suggestedFilename());
    await dl.saveAs(zkencPath);

    // Decrypt in /decrypt using ML-KEM-1024 private key and verify Dilithium3 signature
    await page.goto('/decrypt');
    await page.getByTestId('decrypt-file-input').setInputFiles(zkencPath);

    const inspector = page.getByTestId('decrypt-inspector-card');
    await expect(inspector).toContainText('Hybrid (Kyber1024)');
    await expect(inspector).toContainText('Dilithium3');

    await page.getByTestId('decrypt-privkey-input').fill(privateKeyBase64);
    await page.getByTestId('decrypt-submit-btn').click();

    await expect(page.getByTestId('decrypt-result-card')).toContainText(
      'Integrity & Authenticity Verified'
    );

    const decDlPromise = page.waitForEvent('download');
    await page.getByTestId('download-decrypted-btn').click();
    const decDl = await decDlPromise;
    const outPath = testInfo.outputPath('recovered-pqc.txt');
    await decDl.saveAs(outPath);

    expect(await fs.readFile(outPath, 'utf8')).toBe(payload);
  });

  test('Scenario 3: Key Generator & Live In-Browser PQC Benchmark render real measurements', async ({
    page,
  }) => {
    await page.goto('/keys');

    await page.getByTestId('keygen-algo-select').selectOption('Kyber1024');
    await page.getByTestId('keygen-btn').click();
    await expect(page.getByTestId('keygen-result')).toContainText('1568 B');

    await page.getByTestId('run-benchmark-btn').click();
    const results = page.getByTestId('benchmark-results');
    await expect(results).toContainText('Kyber1024');
    await expect(results).toContainText('Dilithium3');
    await expect(results).toContainText('Dilithium5');
    await expect(results).toContainText('AES-256-GCM');
    await expect(results).toContainText('XChaCha20-Poly1305');
  });
});

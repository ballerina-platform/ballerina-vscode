{
  // With alpha_service running, Try It on beta_service: Try It starts
  // beta_service and must wait for beta_service's own run.
  await ensureWorkbench();
  const clickToastButton = async (name, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    const btn = window.locator('.notifications-toasts').getByRole('button', { name, exact: true }).first();
    while (Date.now() < deadline) {
      if (await btn.isVisible().catch(() => false)) {
        if (await btn.click({ timeout: 4000 }).then(() => true, () => false)) return;
      }
      await window.waitForTimeout(400);
    }
    throw new Error(`Notification action "${name}" not found within ${timeoutMs}ms`);
  };

  await openIntegrationOverview('beta_service');
  const frame = await getBIWebview();
  const serviceNode = frame.getByText('http:Service', { exact: false }).first();
  await serviceNode.waitFor({ timeout: 60000 });
  await serviceNode.click({ force: true });
  await waitForText('Try It', 30000);
  await frame.getByRole('button', { name: /Try It/ }).first().click({ force: true });
  await window.waitForTimeout(1500);
  const hurlOption = window.getByRole('option', { name: /Try It.*Hurl Client/ }).first();
  if (await hurlOption.isVisible().catch(() => false)) {
    await hurlOption.click({ force: true });
  }

  await clickToastButton('Run Integration', 30000);
  const started = Date.now();
  console.log('clicked Run Integration for beta_service');

  // waitForEndpoint retries every second; a rejection must not escape, or it
  // crashes the daemon.
  let betaListeningAfter = null;
  const probe = waitForEndpoint('http://localhost:9096/beta/ping', 180000)
    .then(() => { betaListeningAfter = (Date.now() - started) / 1000; }, () => {});

  const hurlPath = path.join(workspacePath, 'beta_service', 'target', 'TryIt.hurl');
  const deadline = Date.now() + 180000;
  let openedCenterAt = 0;
  while (Date.now() < deadline && !fs.existsSync(hurlPath)) {
    for (const container of ['.notifications-toasts', '.notifications-center']) {
      const testBtn = window.locator(container).getByRole('button', { name: 'Test', exact: true }).first();
      if (await testBtn.isVisible().catch(() => false)) {
        await testBtn.click({ timeout: 3000 }).catch(() => {});
        break;
      }
    }
    if (await hurlOption.isVisible().catch(() => false)) {
      await hurlOption.click({ force: true }).catch(() => {});
    }
    if (Date.now() - openedCenterAt > 8000) {
      await extendedPage.executePaletteCommand('Notifications: Show Notifications').catch(() => {});
      openedCenterAt = Date.now();
    }
    await window.waitForTimeout(500);
  }
  const notebookAfter = (Date.now() - started) / 1000;
  await probe;
  await window.screenshot({ path: path.join(sessionDir, 'after-beta-try-it.png') });
  const alphaHurl = path.join(workspacePath, 'alpha_service', 'target', 'TryIt.hurl');
  if (!fs.existsSync(hurlPath)) {
    throw new Error(`beta_service/target/TryIt.hurl was not generated (alpha TryIt.hurl exists: ${fs.existsSync(alphaHurl)}; beta listening after ${betaListeningAfter}s)`);
  }
  const lines = fs.readFileSync(hurlPath, 'utf8').split('\n').map((l) => l.trim());
  const requests = lines.filter((l) => /^(GET|POST|PUT|DELETE|PATCH) /.test(l));
  const alpha = await waitForEndpoint('http://localhost:9094/alpha/ping', 10000).then((r) => r.status, () => 'down');
  console.log(`RESULT betaListeningAfter=${betaListeningAfter}s notebookAfter=${notebookAfter}s alphaStatus=${alpha} alphaHurlExists=${fs.existsSync(alphaHurl)}`);
  console.log('request lines: ' + JSON.stringify(requests));
  if (!requests.includes('GET http://localhost:9096/beta/ping')) throw new Error('notebook is not for beta_service');
  if (betaListeningAfter === null || notebookAfter < betaListeningAfter - 1) {
    throw new Error(`notebook opened before beta_service was listening (${notebookAfter}s vs ${betaListeningAfter}s)`);
  }
  if (fs.existsSync(alphaHurl)) throw new Error('a notebook was generated for alpha_service');
  if (alpha !== 200) throw new Error(`alpha_service stopped answering (status: ${alpha})`);
}

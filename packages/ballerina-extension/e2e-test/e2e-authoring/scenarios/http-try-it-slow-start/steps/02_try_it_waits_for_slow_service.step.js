{
  // Try It on a service that is not running: Try It offers "Run Integration",
  // starts the run, waits for the service, then asks "Test with Try It?".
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

  const frame = await getBIWebview();
  // Attached, not visible: a narrow webview hides the button's "Try It" label and shows only
  // its icon. A DOM click on the label still reaches the button.
  const tryItLabel = frame.getByText('Try It', { exact: true }).first();
  await tryItLabel.waitFor({ state: 'attached', timeout: 30000 });
  await tryItLabel.evaluate((el) => el.click());
  await window.waitForTimeout(1500);

  const hurlOption = window.getByRole('option', { name: /Try It.*Hurl Client/ }).first();
  if (await hurlOption.isVisible().catch(() => false)) {
    await hurlOption.click({ force: true });
  }

  await clickToastButton('Run Integration', 30000);
  const started = Date.now();
  console.log('clicked Run Integration');

  // Records when the service starts listening, alongside the notebook wait.
  // waitForEndpoint retries every second; a rejection must not escape, or it
  // crashes the daemon.
  let listeningAfter = null;
  const probe = waitForEndpoint('http://localhost:9093/order/items', 180000)
    .then(() => { listeningAfter = (Date.now() - started) / 1000; }, () => {});

  const hurlPath = path.join(workspacePath, 'target', 'TryIt.hurl');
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
    await window.waitForTimeout(1000);
  }
  const notebookAfter = (Date.now() - started) / 1000;
  await probe;
  await window.screenshot({ path: path.join(sessionDir, 'after-try-it.png') });
  if (!fs.existsSync(hurlPath)) {
    throw new Error(`target/TryIt.hurl was not generated (service listening after ${listeningAfter}s)`);
  }

  const hurl = fs.readFileSync(hurlPath, 'utf8');
  const lines = hurl.split('\n').map((l) => l.trim());
  console.log(`RESULT listeningAfter=${listeningAfter}s notebookAfter=${notebookAfter}s`);
  console.log('request lines: ' + JSON.stringify(lines.filter((l) => /^(GET|POST|PUT|DELETE|PATCH) /.test(l))));
  if (!lines.includes('GET http://localhost:9093/order/items')) {
    throw new Error('TryIt.hurl has no "GET http://localhost:9093/order/items" line:\n' + hurl);
  }
  // Only request lines are checked: the markdown heading wraps the service name in its
  // own quotes ("Try Service: 'order'").
  if (lines.some((l) => /^(GET|POST|PUT|DELETE|PATCH) /.test(l) && l.includes("'"))) {
    throw new Error('a TryIt.hurl request line still contains the quoted segment:\n' + hurl);
  }
}

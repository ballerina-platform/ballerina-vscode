{
  // Runs the notebook's request cell against the running service.
  await ensureWorkbench();
  const requestCell = window.locator('.cell.code .monaco-editor').first();
  await requestCell.waitFor({ state: 'visible', timeout: 15000 });
  await requestCell.click({ force: true });
  await window.waitForTimeout(500);
  await extendedPage.executePaletteCommand('Notebook: Run All').catch(() => {});
  const ok = await window.locator('.codicon-notebook-state-success').first()
    .waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false);
  const res = await waitForEndpoint('http://localhost:9093/order/items', 10000);
  console.log(`RESULT cellSucceeded=${ok} directStatus=${res.status} body=${res.body.slice(0, 100)}`);
  await window.screenshot({ path: path.join(sessionDir, 'after-send.png') });
}

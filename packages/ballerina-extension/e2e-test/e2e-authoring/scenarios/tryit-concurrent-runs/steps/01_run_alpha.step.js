{
  // Opens alpha_service's own overview (Run targets the focused integration)
  // and runs it.
  await ensureWorkbench();
  globalThis.openIntegrationOverview = async (name) => {
    const item = window.locator(`div[role="treeitem"][aria-label="${name}"], div[role="treeitem"][aria-label^="${name}, "]`).first();
    await item.waitFor({ timeout: 90000 });
    for (let attempt = 0; attempt < 3; attempt++) {
      await item.hover();
      // Each package row has its own "Show Visualizer" action, which opens that
      // package's overview. ("Open Overview" is the view's title action.)
      const openOverview = item.getByRole('button', { name: 'Show Visualizer' }).first();
      if (await openOverview.waitFor({ timeout: 7000 }).then(() => true, () => false)) {
        await openOverview.click();
        await window.waitForTimeout(2500);
        return;
      }
    }
    throw new Error(`'Show Visualizer' did not appear for ${name}`);
  };

  await openIntegrationOverview('alpha_service');
  const runButton = window.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]').first();
  await runButton.waitFor({ timeout: 10000 });
  const started = Date.now();
  await runButton.click();
  const picker = window.locator('.quick-input-widget').first();
  if (await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
    await window.keyboard.type('alpha_service');
    await window.waitForTimeout(500);
    await window.keyboard.press('Enter');
  }
  const res = await waitForEndpoint('http://localhost:9094/alpha/ping', 120000);
  console.log(`RESULT alphaListeningAfter=${(Date.now() - started) / 1000}s status=${res.status} body=${res.body}`);

  // A run started from Run Integration offers "Test with Try It Client?" once its service is up.
  // Cancel alpha_service's prompt so it does not cover the toasts step 02 clicks.
  const alphaPrompt = window.locator('.notification-toast', { hasText: 'Test with Try It Client?' }).first();
  await alphaPrompt.waitFor({ timeout: 30000 });
  await alphaPrompt.getByRole('button', { name: 'Cancel', exact: true }).click();
  await alphaPrompt.waitFor({ state: 'hidden', timeout: 10000 });
}

{
  // Opens users_service's overview and runs it, then reads a file through a
  // path relative to the integration's root.
  await ensureWorkbench();
  globalThis.openIntegrationOverview = async (name) => {
    const item = window.locator(`div[role="treeitem"][aria-label="${name}"], div[role="treeitem"][aria-label^="${name}, "]`).first();
    await item.waitFor({ timeout: 90000 });
    for (let attempt = 0; attempt < 3; attempt++) {
      await item.hover();
      const openOverview = item.getByRole('button', { name: 'Show Visualizer' }).first();
      if (await openOverview.waitFor({ timeout: 7000 }).then(() => true, () => false)) {
        await openOverview.click();
        await window.waitForTimeout(2500);
        return;
      }
    }
    throw new Error(`'Show Visualizer' did not appear for ${name}`);
  };

  await openIntegrationOverview('users_service');
  const runButton = window.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]').first();
  await runButton.waitFor({ timeout: 10000 });
  await runButton.click();
  const picker = window.locator('.quick-input-widget').first();
  if (await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
    console.log('RESULT picker shown');
    await window.keyboard.type('users_service');
    await window.waitForTimeout(500);
    await window.keyboard.press('Enter');
  }
  const res = await waitForEndpoint('http://localhost:9097/users', 120000);
  console.log(`RESULT status=${res.status} body=${String(res.body).slice(0, 300)}`);
}

{
  // Leave the page and reopen it, so the box remounts with only what the language server returns.
  const state = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await navigateToIntegrationOverview(state.integrationName);
  await waitForText('Add Artifact', 30000);
  const row = window.getByRole('treeitem', { name: /^Configurations/ }).first();
  await row.waitFor({ state: 'visible', timeout: 15000 });
  await row.hover();
  const action = row.locator('a.action-label[aria-label^="View Configuration"]').first();
  await action.waitFor({ state: 'visible', timeout: 10000 });
  await action.click();

  const frame = await getBIWebview(60000);
  const box = frame.getByTestId('config-value-greeting').locator('textarea');
  await box.waitFor({ state: 'visible', timeout: 60000 });
  const value = await box.inputValue();
  console.log(JSON.stringify({ value }));
  if (value !== 'first line\nsecond line\nthird line') throw new Error(`value after reopening: ${JSON.stringify(value)}`);
}

{
  // Stops the run, then starts users_service with Debug Integration from its
  // own overview.
  await window.locator('.debug-toolbar a[aria-label^="Stop"], .debug-toolbar a[aria-label^="Disconnect"]').first().click({ timeout: 3000 }).catch(() => {});
  await palette('Terminal: Kill All Terminals');
  console.log(`RESULT stopped=${await waitForDown('http://localhost:9097/users')}`);

  await openIntegrationOverview('users_service');
  const debugButton = window.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Debug Integration"]').first();
  await debugButton.waitFor({ timeout: 10000 });
  await debugButton.click();
  const picker = window.locator('.quick-input-widget').first();
  if (await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
    console.log('RESULT picker shown');
    await window.keyboard.type('users_service');
    await window.waitForTimeout(500);
    await window.keyboard.press('Enter');
  }
  const res = await waitForEndpoint('http://localhost:9097/users', 180000);
  console.log(`RESULT status=${res.status} body=${String(res.body).slice(0, 300)}`);
}

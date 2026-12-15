{
  // Stops the run, then starts users_service from the workspace overview,
  // where Run asks which integration to start.
  globalThis.palette = async (cmd) => {
    await window.keyboard.press('F1');
    const input = window.locator('.quick-input-widget input').first();
    await input.waitFor({ timeout: 10000 });
    await input.fill(`>${cmd}`);
    await window.waitForTimeout(800);
    await window.keyboard.press('Enter');
    await window.waitForTimeout(1500);
  };
  globalThis.waitForDown = async (url) => {
    for (let i = 0; i < 40; i++) {
      const r = await waitForEndpoint(url, 1500).then(x => x, () => null);
      if (!r || !r.status) return true;
      await window.waitForTimeout(500);
    }
    return false;
  };
  await palette('Terminal: Kill All Terminals');
  console.log(`RESULT stopped=${await waitForDown('http://127.0.0.1:9097/users')}`);

  // The view's title action opens the workspace overview. Integration rows have their own
  // "Open Overview" inline action, present in the DOM even when hidden, so skip tree rows.
  await window.locator('xpath=//a[contains(@class, "action-label") and @aria-label="Open Overview"'
    + ' and not(ancestor::*[contains(@class, "monaco-list-row")])]').first().click({ force: true });
  await window.waitForTimeout(3000);

  const runButton = window.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]').first();
  await runButton.waitFor({ timeout: 10000 });
  await runButton.click();
  const picker = window.locator('.quick-input-widget').first();
  if (await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
    const rows = await window.locator('.quick-input-list .monaco-list-row').allInnerTexts();
    console.log(`RESULT picker rows=${JSON.stringify(rows)}`);
    await window.keyboard.type('users_service');
    await window.waitForTimeout(500);
    await window.keyboard.press('Enter');
  } else {
    console.log('RESULT no picker');
  }
  const res = await waitForEndpoint('http://127.0.0.1:9097/users', 120000);
  console.log(`RESULT status=${res.status} body=${String(res.body).slice(0, 300)}`);
}

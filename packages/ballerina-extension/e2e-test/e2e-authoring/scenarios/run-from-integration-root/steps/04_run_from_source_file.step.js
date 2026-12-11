{
  // Stops the debug session, opens users_service/service.bal as text and runs
  // with VS Code's Run Without Debugging, which uses the workspace launch.json.
  await window.locator('.debug-toolbar a[aria-label^="Stop"], .debug-toolbar a[aria-label^="Disconnect"]').first().click({ timeout: 3000 }).catch(() => {});
  await palette('Terminal: Kill All Terminals');
  console.log(`RESULT stopped=${await waitForDown('http://localhost:9097/users')}`);

  await window.keyboard.press('Meta+P');
  const input = window.locator('.quick-input-widget input').first();
  await input.waitFor({ timeout: 10000 });
  await input.fill('users_service/service.bal');
  await window.waitForTimeout(1500);
  await window.keyboard.press('Enter');
  await window.waitForTimeout(3000);
  await palette('Debug: Run Without Debugging');
  const picker = window.locator('.quick-input-widget').first();
  if (await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
    const rows = await window.locator('.quick-input-list .monaco-list-row').allInnerTexts();
    console.log(`RESULT picker rows=${JSON.stringify(rows)}`);
    await window.keyboard.press('Enter');
  }
  const res = await waitForEndpoint('http://localhost:9097/users', 180000);
  console.log(`RESULT status=${res.status} body=${String(res.body).slice(0, 300)}`);
  const term = await window.locator('.terminal-wrapper .xterm-rows').last().innerText().catch(() => '');
  console.log(`RESULT terminal=${term.replace(/\s+/g, ' ').slice(0, 400)}`);
}

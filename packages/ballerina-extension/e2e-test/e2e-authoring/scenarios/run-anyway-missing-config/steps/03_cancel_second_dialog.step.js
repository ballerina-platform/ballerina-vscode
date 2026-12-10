{
  // Run Anyway on the first dialog, Cancel on the second: does anything run or explain why not?
  await extendedPage.executePaletteCommand('Terminal: Kill All Terminals').catch(() => {});
  await openProjectFileInEditor('automation.bal');
  await extendedPage.executePaletteCommand('BI.project.run');

  const dialog = window.locator('.monaco-dialog-box').filter({ hasText: 'Missing Config.toml file' }).first();
  await dialog.waitFor({ timeout: 60000 });
  await dialog.getByRole('button', { name: 'Run Anyway', exact: true }).click();
  console.log('dialog #1: Run Anyway');

  let second = false;
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) { second = true; break; }
  }
  if (second) {
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    console.log('dialog #2: Cancel');
  }

  await window.waitForTimeout(15000);
  const running = await window.locator('.xterm-screen', { hasText: 'Running executable' }).first().isVisible().catch(() => false);
  const toasts = (await window.locator('.notifications-toasts').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  await window.screenshot({ path: path.join(sessionDir, 'after-cancel.png') });
  console.log(`RESULT secondDialog=${second} runStarted=${running} notifications="${toasts.slice(0, 200)}"`);
}

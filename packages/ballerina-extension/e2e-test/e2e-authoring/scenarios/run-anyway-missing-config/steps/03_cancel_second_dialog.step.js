{
  // Run Anyway on the first dialog, Cancel on the second: does anything run or explain why not?
  await extendedPage.executePaletteCommand('Terminal: Kill All Terminals').catch(() => {});
  await openProjectFileInEditor('automation.bal');
  await extendedPage.executePaletteCommand('BI.project.run');

  const dialog = window.locator('.monaco-dialog-box').filter({ hasText: 'Missing Config.toml file' }).first();
  await dialog.waitFor({ timeout: 60000 });
  await dialog.getByRole('button', { name: 'Run Anyway', exact: true }).click();
  console.log('dialog #1: Run Anyway');

  // isVisible() does not wait, so waitFor is what holds here for up to 30 s.
  const second = await dialog.waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false);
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

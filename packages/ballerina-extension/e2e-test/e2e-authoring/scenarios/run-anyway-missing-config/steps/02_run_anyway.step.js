{
  // Count every "Missing Config.toml file" dialog the Run command shows, answering each with Run Anyway.
  await openProjectFileInEditor('automation.bal');
  await extendedPage.executePaletteCommand('BI.project.run');

  const dialog = window.locator('.monaco-dialog-box').filter({ hasText: 'Missing Config.toml file' }).first();
  const running = window.locator('.xterm-screen', { hasText: 'Running executable' }).first();
  let dialogs = 0;
  let started = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      dialogs++;
      console.log(`dialog #${dialogs}: ${(await dialog.innerText()).replace(/\s+/g, ' ').slice(0, 200)}`);
      await window.screenshot({ path: path.join(sessionDir, `dialog-${dialogs}.png`) });
      await dialog.getByRole('button', { name: 'Run Anyway', exact: true }).click();
      await window.waitForTimeout(1000);
      if (dialogs >= 5) { console.log('stopping after 5 dialogs (loop)'); break; }
      continue;
    }
    if (await running.isVisible({ timeout: 500 }).catch(() => false)) { started = true; break; }
  }
  await window.screenshot({ path: path.join(sessionDir, 'after-run.png') });
  console.log(`RESULT dialogs=${dialogs} runStarted=${started}`);
}

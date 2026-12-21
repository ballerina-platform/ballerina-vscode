{
  await ensureWorkbench();
  await openIntegratorActivity();
  const sideBar = window.locator('#workbench\\.parts\\.sidebar');
  await sideBar.getByRole('button', { name: 'Get Started' }).first().click({ timeout: 120000 });

  let frame = await waitForGuest('Welcome', 60000).catch(() => waitForGuest(BI_INTEGRATOR_LABEL, 60000));
  const projectName = frame.getByRole('textbox', { name: /^Project name/ });
  if (!await projectName.isVisible({ timeout: 5000 }).catch(() => false)) {
    await frame.getByRole('heading', { name: 'Create a Project' }).first().waitFor({ timeout: 60000 });
    await frame.getByRole('button', { name: 'Create', exact: true }).first().click();
    frame = await waitForGuest('Welcome', 30000).catch(() => waitForGuest(BI_INTEGRATOR_LABEL, 30000));
  }

  // The form probes the extension over the bridge for up to 5 s before it shows the fields or
  // "Update required" (6.0.2).
  const settled = frame.getByRole('textbox', { name: /^Project name/ }).or(frame.getByText('Update required'));
  await settled.first().waitFor({ timeout: 30000 });
  const snap = await snapshot();
  fs.writeFileSync(path.join(sessionDir, 'create-screen.txt'), snap);
  console.log(snap);
  if (snap.includes('Update required')) throw new Error('Create screen shows "Update required": the extension did not answer the capability probe');
}

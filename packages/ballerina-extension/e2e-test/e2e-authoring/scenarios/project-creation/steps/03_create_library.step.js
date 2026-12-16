{
  // Runs after step 02, in the window it left on the Shop project. That window restores the
  // earlier Welcome tab without its content, so close it and open a live one.
  await extendedPage.executePaletteCommand('View: Close All Editors');
  await window.waitForTimeout(1000);
  await extendedPage.executePaletteCommand('WSO2 Integrator: Open Welcome Page');
  const welcomeTab = window.locator('.tabs-container .tab', { hasText: 'Welcome' }).last();
  await welcomeTab.waitFor({ state: 'visible', timeout: 30000 });
  await window.waitForTimeout(3000); // the project's overview can open after it and take the front
  await welcomeTab.click();

  let frame = await waitForGuest('Welcome', 60000);
  if (!await frame.getByRole('textbox', { name: /^Project name/ }).isVisible({ timeout: 5000 }).catch(() => false)) {
    await frame.getByRole('heading', { name: 'Create a Project' }).first().waitFor({ timeout: 60000 });
    await frame.getByRole('button', { name: 'Create', exact: true }).first().click();
    frame = await waitForGuest('Welcome', 30000);
  }
  await frame.getByRole('textbox', { name: /^Project name/ }).waitFor({ timeout: 30000 });
  const projectDir = path.join(dataFolder, 'toolkit');
  await frame.getByRole('textbox', { name: /^Project name/ }).fill('Toolkit');
  await frame.getByRole('textbox', { name: 'Location', exact: true }).fill(projectDir);
  await domClick(frame.getByRole('radio', { name: /Library/ }));
  await frame.getByRole('textbox', { name: /^Library Name/ }).fill('Strings');
  // As the spec's enabledCreateButton: validation holds Create as the fields change, and until it
  // reaches the typed location the form can still target the open project.
  await frame.getByText('You are creating a new project').waitFor({ timeout: 30000 });
  const create = frame.getByRole('button', { name: 'Create', exact: true });
  const enabledBy = Date.now() + 30000;
  while (Date.now() < enabledBy && !await create.isEnabled()) await window.waitForTimeout(250);
  if (!await create.isEnabled()) throw new Error('Create stayed disabled after 30 s');
  await domClick(create);

  const workspaceTomlPath = path.join(projectDir, 'Ballerina.toml');
  const libraryDir = path.join(projectDir, 'strings');
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline && !fs.existsSync(path.join(libraryDir, 'lib.bal'))) await window.waitForTimeout(1000);
  if (!fs.existsSync(path.join(libraryDir, 'lib.bal'))) throw new Error('lib.bal did not appear within 180 s');
  // The workspace Ballerina.toml is written first and lists the library a moment later.
  const listedBy = Date.now() + 30000;
  while (Date.now() < listedBy && !/packages = \["strings"\]/.test(fs.readFileSync(workspaceTomlPath, 'utf8'))) await window.waitForTimeout(500);
  const workspaceToml = fs.readFileSync(workspaceTomlPath, 'utf8');
  const packageToml = fs.readFileSync(path.join(libraryDir, 'Ballerina.toml'), 'utf8');
  console.log(workspaceToml, packageToml, fs.readdirSync(libraryDir));
  if (!/packages = \["strings"\]/.test(workspaceToml)) throw new Error('workspace toml does not list strings');
  if (!/title = "Strings"/.test(packageToml)) throw new Error('library toml title is not Strings');
  if (fs.existsSync(path.join(libraryDir, 'main.bal'))) throw new Error('a library got main.bal');
}

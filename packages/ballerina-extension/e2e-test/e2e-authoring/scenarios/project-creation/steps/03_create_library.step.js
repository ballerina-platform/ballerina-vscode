{
  // Runs on a fresh window at the Create screen (step 01), not after step 02.
  const frame = await waitForGuest('Welcome', 30000).catch(() => waitForGuest(BI_INTEGRATOR_LABEL, 30000));
  const projectDir = path.join(dataFolder, 'toolkit');
  await frame.getByRole('textbox', { name: /^Project name/ }).fill('Toolkit');
  await frame.getByRole('textbox', { name: 'Location', exact: true }).fill(projectDir);
  await domClick(frame.getByRole('radio', { name: /Library/ }));
  await frame.getByRole('textbox', { name: /^Library Name/ }).fill('Strings');
  await window.waitForTimeout(1500);
  await domClick(frame.getByRole('button', { name: 'Create', exact: true }));

  const workspaceTomlPath = path.join(projectDir, 'Ballerina.toml');
  const libraryDir = path.join(projectDir, 'strings');
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline && !fs.existsSync(path.join(libraryDir, 'lib.bal'))) await window.waitForTimeout(1000);
  const workspaceToml = fs.readFileSync(workspaceTomlPath, 'utf8');
  const packageToml = fs.readFileSync(path.join(libraryDir, 'Ballerina.toml'), 'utf8');
  console.log(workspaceToml, packageToml, fs.readdirSync(libraryDir));
  if (!/packages = \["strings"\]/.test(workspaceToml)) throw new Error('workspace toml does not list strings');
  if (!/title = "Strings"/.test(packageToml)) throw new Error('library toml title is not Strings');
  if (fs.existsSync(path.join(libraryDir, 'main.bal'))) throw new Error('a library got main.bal');
}

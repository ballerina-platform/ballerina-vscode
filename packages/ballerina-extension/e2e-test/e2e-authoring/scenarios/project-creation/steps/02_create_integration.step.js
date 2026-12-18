{
  const frame = await waitForGuest('Welcome', 30000).catch(() => waitForGuest(BI_INTEGRATOR_LABEL, 30000));
  const projectDir = path.join(dataFolder, 'shop');
  await frame.getByRole('textbox', { name: /^Project name/ }).fill('Shop');
  await frame.getByRole('textbox', { name: 'Location', exact: true }).fill(projectDir);
  await domClick(frame.getByRole('radio', { name: /Integration/ }));
  await frame.getByRole('textbox', { name: /^Integration name/ }).fill('Orders');
  // As the spec's enabledCreateButton: validation holds Create as the fields change, and until it
  // reaches the typed location the form can still target the open project.
  await frame.getByText('You are creating a new project').waitFor({ timeout: 30000 });
  const create = frame.getByRole('button', { name: 'Create', exact: true });
  const enabledBy = Date.now() + 30000;
  while (Date.now() < enabledBy && !await create.isEnabled()) await window.waitForTimeout(250);
  if (!await create.isEnabled()) throw new Error('Create stayed disabled after 30 s');
  console.log(await snapshot());
  await domClick(create);

  // Lands on the new integration's overview after the window reloads into the project.
  await waitForText('Add Integration', 180000).catch(async () => waitForText('Add Artifact', 30000));

  const read = (p) => fs.readFileSync(p, 'utf8');
  // The workspace Ballerina.toml is written first and lists the integration a moment later.
  const listedBy = Date.now() + 30000;
  while (Date.now() < listedBy && !/packages = \["orders"\]/.test(read(path.join(projectDir, 'Ballerina.toml')))) await window.waitForTimeout(500);
  const workspaceToml = read(path.join(projectDir, 'Ballerina.toml'));
  const packageToml = read(path.join(projectDir, 'orders', 'Ballerina.toml'));
  console.log(workspaceToml, packageToml, fs.readdirSync(path.join(projectDir, 'orders')));
  if (!/\[workspace\]/.test(workspaceToml) || !/packages = \["orders"\]/.test(workspaceToml)) throw new Error('workspace toml does not list orders');
  if (!/title = "Orders"/.test(packageToml)) throw new Error('package toml title is not Orders');
  if (!fs.existsSync(path.join(projectDir, 'orders', 'main.bal'))) throw new Error('main.bal missing');
}

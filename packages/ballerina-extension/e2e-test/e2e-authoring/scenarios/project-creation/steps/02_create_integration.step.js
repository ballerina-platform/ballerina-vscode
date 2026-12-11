{
  const frame = await waitForGuest('Welcome', 30000).catch(() => waitForGuest(BI_INTEGRATOR_LABEL, 30000));
  const projectDir = path.join(dataFolder, 'shop');
  await frame.getByRole('textbox', { name: /^Project name/ }).fill('Shop');
  await frame.getByRole('textbox', { name: 'Location', exact: true }).fill(projectDir);
  await domClick(frame.getByRole('radio', { name: /Integration/ }));
  await frame.getByRole('textbox', { name: /^Integration name/ }).fill('Orders');
  await window.waitForTimeout(1500); // path validation runs as the fields change
  console.log(await snapshot());
  await domClick(frame.getByRole('button', { name: 'Create', exact: true }));

  // Lands on the new integration's overview after the window reloads into the project.
  await waitForText('Add Integration', 180000).catch(async () => waitForText('Add Artifact', 30000));

  const read = (p) => fs.readFileSync(p, 'utf8');
  const workspaceToml = read(path.join(projectDir, 'Ballerina.toml'));
  const packageToml = read(path.join(projectDir, 'orders', 'Ballerina.toml'));
  console.log(workspaceToml, packageToml, fs.readdirSync(path.join(projectDir, 'orders')));
  if (!/\[workspace\]/.test(workspaceToml) || !/packages = \["orders"\]/.test(workspaceToml)) throw new Error('workspace toml does not list orders');
  if (!/title = "Orders"/.test(packageToml)) throw new Error('package toml title is not Orders');
  if (!fs.existsSync(path.join(projectDir, 'orders', 'main.bal'))) throw new Error('main.bal missing');
}

{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  const frame = await getBIWebview();
  await frame.locator('[data-testid="agent-add-skill"]').first().click({ force: true });
  await frame.locator('[data-testid="add-skill-create"]').click({ timeout: 60000 });
  await frame.getByRole('textbox', { name: /^Name/ }).fill('greeting');
  await frame.getByRole('textbox', { name: /^Description/ }).fill('Greets the customer by name.');
  await frame.locator('[data-testid="create-skill"]').click();
  // Create opens the new SKILL.md for editing; the designer stays in its own tab.
  await window.getByRole('tab', { name: /SKILL\.md/ }).first().waitFor({ timeout: 60000 });
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  await (await getBIWebview()).locator('[data-testid="agent-skill-greeting"]').waitFor({ timeout: 120000 });

  const skillMd = path.join(project, 'resources/skills_e2e/supportAgent/skills/greeting/SKILL.md');
  const md = fs.readFileSync(skillMd, 'utf8');
  // The frontmatter values may be quoted, as YAML allows.
  if (!/^---\nname: "?greeting"?\ndescription: "?Greets the customer by name\."?\n---/.test(md)) {
    throw new Error(`Unexpected SKILL.md:\n${md}`);
  }
  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (!agents.includes('{resourcePath: "skills_e2e/supportAgent/skills/greeting"}')) {
    throw new Error(`No greeting entry in agents.bal:\n${agents}`);
  }
  console.log('created greeting: SKILL.md written and the entry added');
}

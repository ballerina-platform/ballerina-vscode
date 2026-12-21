{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  // + Skill opens the Import Skills panel; the folder dialog opens only on Browse. Typing the path runs the same
  // folder check as picking it in the dialog.
  await frame.locator('[data-testid="agent-add-skill"]').first().click({ force: true });
  await frame.getByRole('textbox', { name: /^Folder/ }).fill(path.join(project, 'inbox', 'tone'));
  await frame.locator('[data-testid="skill-folder-tone"]').waitFor({ timeout: 60000 });
  await frame.locator('[data-testid="import-skill"]').click();
  await (await getBIWebview()).locator('[data-testid="agent-skill-tone"]').waitFor({ timeout: 120000 });

  const copied = path.join(project, 'resources/skills_e2e/supportAgent/skills/tone');
  for (const file of ['SKILL.md', 'references/style.md']) {
    if (!fs.existsSync(path.join(copied, file))) {
      throw new Error(`Import did not copy ${file}`);
    }
  }
  if (!fs.existsSync(path.join(project, 'inbox/tone/SKILL.md'))) {
    throw new Error('Import removed the source folder');
  }
  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (!agents.includes('{resourcePath: "skills_e2e/supportAgent/skills/tone"}')) {
    throw new Error(`No tone entry in agents.bal:\n${agents}`);
  }
  console.log('imported tone: copied with its references, source kept, entry added');
}

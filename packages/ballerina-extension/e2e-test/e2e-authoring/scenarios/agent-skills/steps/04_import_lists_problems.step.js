{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  await frame.locator('[data-testid="agent-add-skill"]').first().click({ force: true });
  await frame.getByRole('textbox', { name: /^Folder/ }).fill(path.join(project, 'inbox'));
  await frame.locator('[data-testid="skill-folder-checklist"]').waitFor({ timeout: 60000 });
  // Each skill the agent can't load, or Import can't copy, is shown with why and can't be ticked.
  const refused = {
    broken: "The skill has no 'description'",
    tone: 'A skill folder named tone already exists for this agent',
    Bad_Name: "Neither the skill's name 'Bad_Name' nor its folder name can be used",
  };
  for (const [name, reason] of Object.entries(refused)) {
    const row = frame.locator(`[data-testid="skill-folder-${name}"]`);
    if (!(await row.textContent())?.includes(reason) || !(await row.getByRole('checkbox').isDisabled())) {
      throw new Error(`${name} is not refused with "${reason}"`);
    }
  }
  if (await frame.locator('[data-testid="skill-folder-notes"]').count() > 0) {
    throw new Error('notes, a folder without a SKILL.md, is listed');
  }
  await frame.locator('[data-testid="import-skill"]').click();
  await (await getBIWebview()).locator('[data-testid="agent-skill-checklist"]').waitFor({ timeout: 120000 });

  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (!agents.includes('{resourcePath: "skills_e2e/supportAgent/skills/checklist"}') || agents.includes('inbox/')) {
    throw new Error(`Expected only checklist imported:\n${agents}`);
  }
  console.log('listed broken, tone and Bad_Name as refused; imported checklist');
}

{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  await frame.locator('[data-testid="agent-add-skill"]').first().click({ force: true });
  await frame.getByRole('textbox', { name: /^Folder/ }).fill(path.join(project, 'resources', 'skills_e2e', 'shared'));
  await frame.locator('[data-testid="skill-folder-faq"]').waitFor({ timeout: 60000 });
  const escalation = frame.locator('[data-testid="skill-folder-escalation"]');
  await escalation.waitFor({ timeout: 60000 });
  // Every skill that can be imported starts ticked: untick escalation to import faq only.
  await escalation.getByRole('checkbox').click();
  await frame.locator('[data-testid="import-skill"]').click();
  await (await getBIWebview()).locator('[data-testid="agent-skill-faq"]').waitFor({ timeout: 120000 });

  const skills = path.join(project, 'resources/skills_e2e/supportAgent/skills');
  if (!fs.existsSync(path.join(skills, 'faq/SKILL.md')) || fs.existsSync(path.join(skills, 'escalation'))) {
    throw new Error('Expected faq, and only faq, copied to the agent\'s skills folder');
  }
  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (!agents.includes('{resourcePath: "skills_e2e/supportAgent/skills/faq"}') || agents.includes('escalation')) {
    throw new Error(`Expected a faq entry and no escalation entry:\n${agents}`);
  }
  console.log('imported faq from a folder of skills; escalation left out');
}

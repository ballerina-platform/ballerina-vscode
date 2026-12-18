{
  // The template already has supportAgent behind an AI Agent Service: open its view from the overview.
  const frame = await getBIWebview(90000);
  await frame.getByText('AI Agent Service', { exact: false }).first().click({ force: true, timeout: 120000 });
  const resource = frame.locator('[data-testid="service-agent-view-resource"]').first();
  await resource.waitFor({ state: 'visible', timeout: 240000 });
  await resource.click({ force: true });
  await frame.locator('[data-testid="open-agent-button"]').first().click({ force: true, timeout: 240000 });
  await frame.locator('[data-testid="agent-node"]').first().waitFor({ timeout: 120000 });
  // Add Skill shows only for ai 1.19.0 or later: the template takes it from the local repository.
  await frame.locator('[data-testid="agent-add-skill"]').first().waitFor({ timeout: 120000 });
  fs.writeFileSync(path.join(sessionDir, 'state.json'), JSON.stringify({ project: process.argv[3] || newProjectPath }, null, 2));
  console.log('opened supportAgent; Add Skill is offered');
}

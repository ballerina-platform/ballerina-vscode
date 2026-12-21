{
  // /policy calls policyAgent, an instance of the project's own PolicyAgent class.
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  await frame.locator('[data-testid="home-button"]').click();
  await waitForText('Add Artifact', 60000);
  await frame.getByText('/policy', { exact: false }).first().click({ force: true });
  await frame.locator('[data-testid="service-agent-view-resource"]').filter({ hasText: 'ask' }).first()
    .click({ force: true, timeout: 60000 });
  await frame.locator('[data-testid="agent-call-node"]').first().waitFor({ timeout: 120000 });
  await frame.locator('[data-testid="open-agent-button"]').first().click({ force: true });
  await frame.locator('[data-testid="typed-agent-node"]').waitFor({ timeout: 120000 });

  // The class's skills show, read-only: packaged with the class and edited in its code.
  const refunds = frame.locator('[data-testid="agent-skill-refunds"]');
  await refunds.waitFor({ timeout: 120000 });
  const title = await refunds.locator('title').textContent();
  if (!title?.includes('packaged with the agent and cannot be edited')) {
    throw new Error(`refunds is not shown read-only: ${title}`);
  }
  if (await frame.getByRole('button', { name: /Actions for skill/ }).count() > 0) {
    throw new Error('A skill of the class instance has an actions menu');
  }
  if (await frame.locator('[data-testid="agent-add-skill"]').count() > 0) {
    throw new Error('The class instance offers Add Skill');
  }
  console.log('PolicyAgent instance shows refunds read-only, with no menu and no Add Skill');
}

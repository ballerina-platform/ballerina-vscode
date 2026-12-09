{
  const state = await createProjectAndIntegration('ConfigMultiline');
  fs.writeFileSync(path.join(sessionDir, 'state.json'), JSON.stringify(state, null, 2));

  await navigateToIntegrationOverview(state.integrationName);
  await addArtifact('Configuration', 'configurable');
  await waitForText('Configurable Variables', 30000);
  console.log(`project ready: ${state.integrationDir} — Configurable Variables open`);
}

{
  await openIntegratorActivity();
  await getBIWebview(120000);
  await waitForText('Add Artifact', 120000).catch(() => {});
  console.log('integrator view open');
}

{
  // The Overview's architecture diagram shows the fixture's service as an
  // "http:Service" node; clicking it opens the Service Designer with Try It.
  await ensureWorkbench();
  const frame = await getBIWebview();
  const serviceNode = frame.getByText('http:Service', { exact: false }).first();
  await serviceNode.waitFor({ timeout: 60000 });
  await serviceNode.click({ force: true });
  await window.waitForTimeout(2000);
  await waitForText('Try It', 30000);
  console.log('opened Service Designer for the /\'order service');
}

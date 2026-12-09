{
  const frame = await getBIWebview();
  await window.waitForTimeout(3000);
  const box = frame.getByTestId('config-value-greeting').locator('textarea');
  const value = await box.inputValue();
  console.log(JSON.stringify({ value }));
  if (value !== 'first line\nsecond line\nthird line') throw new Error(`value changed after refetch: ${JSON.stringify(value)}`);
}

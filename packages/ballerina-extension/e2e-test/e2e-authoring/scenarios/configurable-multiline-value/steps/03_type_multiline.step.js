{
  const frame = await getBIWebview();
  const box = frame.getByTestId('config-value-greeting').locator('textarea');
  await box.waitFor({ state: 'visible', timeout: 30000 });
  const startHeight = (await box.boundingBox()).height;

  await box.click();
  await box.pressSequentially('first line', { delay: 30 });
  await box.press('Enter');
  await box.pressSequentially('second line', { delay: 30 });
  await box.press('Enter');
  await box.pressSequentially('third line', { delay: 30 });

  const value = await box.inputValue();
  const grownHeight = (await box.boundingBox()).height;
  console.log(JSON.stringify({ value, startHeight, grownHeight }));
  if (value !== 'first line\nsecond line\nthird line') throw new Error(`unexpected value ${JSON.stringify(value)}`);
  if (!(grownHeight > startHeight)) throw new Error(`box did not grow: ${startHeight} -> ${grownHeight}`);
  await box.press('Tab');
}

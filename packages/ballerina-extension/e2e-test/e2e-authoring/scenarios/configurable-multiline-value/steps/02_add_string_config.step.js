{
  const frame = await getBIWebview();
  const form = new Form(window, BI_INTEGRATOR_LABEL, frame);
  await form.switchToFormView(false, frame);
  await form.fill({
    values: {
      'Variable Name*Name of the variable': { type: 'input', value: 'greeting' },
      'Variable Type': { type: 'textarea', value: 'string', additionalProps: { clickLabel: true } },
    },
  });
  const save = frame.getByRole('button', { name: 'Save' });
  await save.waitFor({ state: 'visible', timeout: 10000 });
  await domClick(save);
  await frame.getByTestId('config-value-greeting').waitFor({ state: 'visible', timeout: 30000 });
  console.log('greeting configurable created');
}

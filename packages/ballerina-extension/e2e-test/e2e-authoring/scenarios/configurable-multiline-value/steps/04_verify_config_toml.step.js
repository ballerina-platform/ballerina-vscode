{
  const state = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  const tomlPath = path.join(state.integrationDir, 'Config.toml');
  const expected = 'greeting = """first line\nsecond line\nthird line"""';
  const deadline = Date.now() + 30000;
  let content = '';
  while (Date.now() < deadline) {
    content = fs.existsSync(tomlPath) ? fs.readFileSync(tomlPath, 'utf8') : '';
    if (content.includes(expected)) break;
    await window.waitForTimeout(500);
  }
  console.log(content);
  if (!content.includes(expected)) throw new Error('multiline value not written to Config.toml');
}

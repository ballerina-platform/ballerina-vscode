# Run Anyway with a missing Config.toml (product-integrator#399)

Reproduction of wso2/product-integrator#399. The integration has a required configurable
(`configurable string url = ?;`) and no `Config.toml`. Running it from the BI Run command
(`BI.project.run`, the editor-toolbar "Run Integration" button) shows the "Missing Config.toml
file" dialog. The step clicks **Run Anyway** and records whether the same dialog appears a
second time and whether the run starts ("Running executable" in the terminal).

Fixture: a copy of `e2e-playwright-tests/data/automation_project` with the configurable
added to `config.bal` before launch. The daemon is started with that copy as its workspace:

```bash
BI_E2E_VSCODE_VERSION=1.125.1 node e2e-test/e2e-authoring/scripts/daemon.mjs run-anyway <copy-of-fixture-dir>
```

The daemon defaults to the latest VS Code; on macOS, 1.150.0 no longer ships
`Contents/MacOS/Electron`, which the tester runs. The Playwright suite pins 1.125.1 (`setup.ts`).

| Step | Action | Records |
|------|--------|---------|
| 01 | Open the WSO2 Integrator view and wait for the overview | – |
| 02 | Run, click Run Anyway on each "Missing Config.toml file" dialog | Dialog count, whether the run starts |
| 03 | Run, Run Anyway on the first dialog, Cancel on the second | Whether anything runs or explains why not |

On the 6.0.1 VSIX, step 02 shows the dialog twice and starts the run after the second Run Anyway;
step 03 runs nothing and shows no message. The second dialog comes from `resolveDebugConfiguration`
checking the configurables again after `BI.project.run` already did.

## Promoted

`rundebug/run/automation-run.spec.ts` ("Run with missing config") now clicks Run Anyway and fails
if the dialog appears again within 10 seconds.

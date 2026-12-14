# Try It while another integration is running

Opens the two-package workspace `e2e-playwright-tests/data/tryit_concurrent_workspace`:

- `alpha_service`: `/alpha` on port 9094.
- `beta_service`: `/beta` on port 9096. Its module `init()` sleeps 12 seconds,
  so it starts listening about 12 seconds after its run starts.

Runs alpha_service, then uses Try It on beta_service while alpha_service is
running. Try It starts beta_service itself ("Run Integration").

What it checks (product-integrator#1519):

- The notebook opens only after beta_service is listening. Try It used to wait
  on whichever debug session had focus, which with alpha_service running could
  be alpha_service's.
- The notebook is for beta_service (`/beta` on 9096), not alpha_service.
- alpha_service keeps running.

Run with a copy of the fixture, so `target/` is not written into the repo. The
daemon stays in the foreground, so start it in one terminal, from
`packages/ballerina-extension`:

```bash
rm -rf /tmp/tryit-concurrent
cp -R e2e-test/e2e-playwright-tests/data/tryit_concurrent_workspace /tmp/tryit-concurrent
BI_E2E_VSCODE_VERSION=1.125.1 node e2e-test/e2e-authoring/scripts/daemon.mjs tryit-concurrent /tmp/tryit-concurrent
```

When its log (`/tmp/ballerina-e2e-tryit-concurrent/daemon.log`) shows `ready on`, run the
steps from a second terminal, also from `packages/ballerina-extension`:

```bash
bash e2e-test/e2e-authoring/scripts/run-steps.sh tryit-concurrent e2e-test/e2e-authoring/scenarios/tryit-concurrent-runs/steps
```

| Step | Does | Records |
|---|---|---|
| 01 | Opens alpha_service's overview, clicks Run Integration, waits for `/alpha/ping` | Seconds until alpha_service listens |
| 02 | Opens beta_service's Service Designer, Try It → Run Integration → notebook | Seconds from Run Integration to beta_service listening and to the notebook; the request lines; whether alpha_service still answers |

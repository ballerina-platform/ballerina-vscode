# HTTP Try It — slow-starting service with a quoted base path

Opens the fixture project `e2e-playwright-tests/data/http_try_it_slow_start_project`
and runs Try It from the Service Designer. Try It starts the integration itself
("Run Integration") and then has to wait for the service.

The fixture's service is written `service /'order` (`order` is a keyword) and
its module `init()` sleeps 15 seconds. Listeners start only after module
initialization, so the service accepts connections after about 15 seconds plus
compile time on any machine.

What it checks:

- Try It still offers the notebook after the run takes longer than 10 seconds
  to start. Try It used to give up after 10 seconds (product-integrator#1519).
- The notebook targets `/order`, not `/'order`, and the request succeeds. Try
  It used to not find a service whose base path has a quoted segment
  (product-integrator#2485).

Run with a copy of the fixture, so `target/` is not written into the repo. The
daemon stays in the foreground, so start it in one terminal, from
`packages/ballerina-extension`:

```bash
rm -rf /tmp/tryit-slow
cp -R e2e-test/e2e-playwright-tests/data/http_try_it_slow_start_project /tmp/tryit-slow
BI_E2E_VSCODE_VERSION=1.125.1 node e2e-test/e2e-authoring/scripts/daemon.mjs tryit-slow /tmp/tryit-slow
```

When its log (`/tmp/ballerina-e2e-tryit-slow/daemon.log`) shows `ready on`, run the
steps from a second terminal, also from `packages/ballerina-extension`:

```bash
bash e2e-test/e2e-authoring/scripts/run-steps.sh tryit-slow e2e-test/e2e-authoring/scenarios/http-try-it-slow-start/steps
```

| Step | Does | Records |
|---|---|---|
| 01 | Opens the Service Designer for the `/'order` service | – |
| 02 | Try It → Run Integration → notebook | Seconds from Run Integration to the service listening and to the notebook opening; the generated request line |
| 03 | Runs the request cell | Response status |

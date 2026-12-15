# Test Implementation Guide

How to run, write, and add tests for the Ballerina VSCode extension — one section per scope level (plus the orthogonal perf/QA suite), each with **what it is · how to run · how to add · example files**.

> **North star:** prefer **suite-level invariant tests that catch a whole _class_ of bug** over one targeted test per issue. A good test specifies *correct behaviour over a corpus*, so it also catches the next, not-yet-reported instance.

---

## Prerequisites (one-time)

Rush monorepo; Node **≥20 <23** (the shared machine defaults to old Node — use nvm).

```bash
nvm use 22.21.1
node common/scripts/install-run-rush.js update    # install/refresh all deps
```

- **L1–L2** (the fast PR suite) need nothing extra.
- **L3 (integration)** and the **perf suite** run the **LS jar built from this repo** (`./gradlew build pack -x test` in `packages/ballerina-language-server`) and additionally need a **Ballerina distribution** (`~/.ballerina/ballerina-home/bin/bal`) whose bundled JDK is **Java 25** or later. They do not run the distribution's own LS. These tests **fail** when the jar, distribution or JDK is missing, or when the jar in `packages/ballerina-language-server/build` is older than the LS sources (`src/main`), so a run never passes without testing this checkout's LS. Set `BAL_LS_JAR` to run a specific jar without the age check. They never run in the fast suite: their config files are not named `jest.config.js`.
- **L4 (E2E)** needs the built `.vsix` + a downloaded VSCode (via `extest`).

**The rule that keeps the PR suite fast:** the fast CI job auto-discovers a package's tests **only if its config file is named exactly `jest.config.js`**. LS/perf/E2E use other config names (`jest.integration.config.js`, `jest.perf.config.js`, `jest.reliability.config.js`, `jest.realdata.config.js`, `jest.headless-view.config.js`) so they never run on every PR. The bundle smoke test (`jest.bundle.config.js`) is the exception: it keeps its own config so auto-discovery skips it, and the fast-tests job runs it as an explicit step after the built bundle is restored.

---

## The levels

Four **scope levels**, ordered by how much of the system each test actually runs, plus one **orthogonal** suite (perf/QA) that cuts across all of them.

| Level | Tests | Runtime | Env | PR-gated | Location |
|---|---|---|---|---|---|
| **L1** Unit / contract | pure logic + shared-type (enum) invariants | ms | node/jsdom | ✅ | `<pkg>/src/test/**` |
| **L2** Component (render) | React components from data | 10–100 ms | jsdom | ✅ | `<pkg>/src/test/**` |
| **L3** Integration | real headless LS over stdio | seconds | node/jsdom | ❌ nightly, release, PR label | `ballerina-extension/src/test/integration` + `*.capture.test.ts` |
| **L4** E2E smoke | full VSCode via Playwright | minutes | vscode | matrix | `ballerina-extension/e2e-test` |
| _orthogonal_ · **Perf / QA** | latency baselines, visual/a11y | seconds | node | ❌ manual | `ballerina-extension/src/test/perf` |

> The Java language server in `packages/ballerina-language-server` has its own Gradle/TestNG suite, outside these levels: see [Language server tests (Java)](#language-server-tests-java).

Push tests **down** the pyramid: anything provable at a lower scope level never gets written higher. **Perf/QA is not a scope tier** — performance is a non-functional dimension that cuts across L1–L4 — so it's tracked as its own suite rather than a numbered level. The host↔LS/webview **rpc contract** likewise isn't its own tier — the request/response ride on captured fixtures (consumed at L2) and are re-checked by the L3 drift-check; see [L2 → captured data](#choice-2--the-data-source-by-intent).

---

## L1 — Unit / contract (pure logic + shared-type invariants)

**What.** In-process tests with no I/O, in two flavours:
- **Unit (pure logic):** transforms, codegen, search/matching, diagnostic filtering, range math, validation. No DOM. Fast and precise. Where the target lives in a heavy module (e.g. `bi.tsx`), **extract it into a narrow-import sibling module and re-export** so it's testable without dragging UI deps — e.g. `utils/diagnostics.ts`, `utils/range.ts`.
- **Contract (shared-type invariants):** `@wso2/ballerina-core` is ~95% compile-time-only types (erased at runtime, guarded by the TS build). The runtime-testable surface is the **enums** — the discriminants both the host and webviews branch on and that cross the LS/RPC wire as JSON. The contract suite auto-discovers every exported enum and asserts rules over all of them: unique/non-empty values, valid keys, no barrel name-collision, and **wire-safety** (string-valued unless an audited numeric exception). These assert over an enum *table* rather than a function, but they still execute code in-process — so they're unit-level contract tests, not a separate static tier (`tsc`/lint are the actual static checks).

**How to run.**
```bash
pnpm --filter @wso2/ballerina-core test        # contract invariants
pnpm --filter @wso2/ballerina-side-panel test
pnpm --filter @wso2/ballerina-visualizer test
```

**How to add.** For pure logic, write a table-driven suite that asserts a *rule* over inputs, not one case:
```ts
import { filterTypeBrowserItems } from "./utils";
it.each([["case", input, expected], ...])("%s", (_n, input, expected) =>
    expect(fn(input)).toEqual(expected));
```
If the function is trapped in a heavy file, extract it first (move + re-export; verify importers still resolve + `tsc --noEmit`). For a contract invariant, add the enum-bearing module to the `MODULES` map in the suite (discovery covers its enums automatically); for a *new* invariant, add an assertion inside the `describe.each` over `ENUMS`.

**Example files.**
- [`enums.contract.test.ts`](../packages/ballerina-core/src/test/enums.contract.test.ts) — the auto-discovering enum contract-invariant suite.
- [`editorUtils.test.ts`](../packages/ballerina-side-panel/src/test/editorUtils.test.ts) · [`typeCompletionUtils.test.ts`](../packages/ballerina-side-panel/src/test/typeCompletionUtils.test.ts) · [`formValidationUtils.test.ts`](../packages/ballerina-side-panel/src/test/formValidationUtils.test.ts) — side-panel value/validation utils.
- [`diagnostics.test.ts`](../packages/ballerina-visualizer/src/test/utils/diagnostics.test.ts) · [`range.test.ts`](../packages/ballerina-visualizer/src/test/utils/range.test.ts) · [`convertConfig.test.ts`](../packages/ballerina-visualizer/src/test/utils/convertConfig.test.ts) — visualizer diagnostic filtering / range math / form assembly (extracted from `bi.tsx`).
- [`TypeBrowser/utils.test.ts`](../packages/ballerina-visualizer/src/test/views/BI/ServiceDesigner/components/TypeBrowser/utils.test.ts) — type-search matching invariants (#602/#619).

---

## L2 — Component (render semantics) — the workhorse

Render a real component and assert *meaning* (which editor is picked, a node/link is present, a value registers), not pixels. There's **one rule**, with two independent choices:

> **Render the component with the context it needs; feed it synthetic data for invariants & edge cases, or a captured fixture for fidelity & drift.**

### Choice 1 — the context (dictated by what the component reads)

| The component reads… | Render it with | Harness |
|---|---|---|
| props only | `render(<Comp {...data} />)` | — |
| `useFormContext` (editors) | `renderWithForm(<Editor field={…} />, { defaultValues })` | [`formHarness.tsx`](../packages/ballerina-side-panel/src/test/formHarness.tsx) |
| `useRpcContext` (views) | `renderWithRpc(<Comp … />, fakeClient)` | [`rpcHarness.tsx`](../packages/ballerina-side-panel/src/test/rpcHarness.tsx) |

This isn't a style choice — you provide exactly the context the component consumes. (rpc components import `useRpcContext` from the barrel; mock it to delegate to the harness so component and Provider share one context — see the snippet under *How to add*.)

### Choice 2 — the data source (by intent)

| | **Synthetic** (hand-authored) | **Captured** (real LS) |
|---|---|---|
| Purpose | invariants & **edge cases** (empty array, array-of-enum, malformed diagnostic, flag-gated node) | **fidelity & drift** — renders the LS's *actual* output shape |
| Tier | fast, PR-gated, no distro | nightly (needs a Ballerina distro) |
| You can craft any case? | yes | no — only shapes the LS emits |

Both feed any context above. They're complementary: synthetic proves the rules and the shapes the LS won't hand you; captured proves you still render today's real output. **Captured** uses a capture→file→render split so the PR stays fast:

```
[nightly, real LS]  *.capture.test.ts  → fetch live → write fixture.json / drift-check live == committed
[fast PR, no LS]    *.render.test.tsx  → load fixture.json → render component → snapshot + semantic assert
```

The committed fixture is the **real rpc data in a file**; the fast test renders + snapshots it; the drift assertion (which also covers the host↔LS **contract** — the fixture carries `{request, response}`) runs nightly.

### How to run
```bash
pnpm --filter @wso2/ballerina-side-panel test
pnpm --filter @wso2/bi-diagram test
# focus: npx jest DropdownEditor   |   npx jest -t "REPEATABLE_LIST"
# captured (nightly, needs distro): npx jest --config jest.realdata.config.js   (regen: BAL_UPDATE_FIXTURES=1)
```

### How to add
- **Editor** (form context, synthetic): `renderWithForm(<SomeEditor field={…} />, { defaultValues })` → assert label / options / `getForm().getValues(key)`.
- **Editor selection**: drop a `FormField` fixture in `fixtures/fields/` — the `EditorFactory` invariant runs it automatically.
- **rpc component** (rpc context, synthetic): mock the barrel to delegate to the harness, then `renderWithRpc(<Comp … />, fakeClient)`:
  ```ts
  jest.mock("@wso2/ballerina-rpc-client", () => {
      const h = require("./rpcHarness");
      return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
  });
  ```
- **Captured**: add a `*.capture.test.ts` that writes/drift-checks `fixture.json` from the live LS, and a fast `*.render.test.tsx` that loads it and snapshots the render.
  - **Lock the fixture project's dependencies.** Commit a `Dependencies.toml` and set `sticky = true` under `[build-options]` in its `Ballerina.toml`. Without them, each machine resolves package versions from its own cache, so the drift check fails on any machine whose cache differs from the one that captured the fixture. Generate the lock against the distribution's bundled packages only: `BALLERINA_HOME_DIR=$(mktemp -d) bal build --offline` in a copy of the fixture project.
  - **Capture and check as CI does.** CI starts with an empty Ballerina user home. Run the capture test the same way, with `BALLERINA_HOME_DIR=$(mktemp -d)` (and `BAL_UPDATE_FIXTURES=1` to regenerate). With a populated home, a locked version missing from the local cache can make the LS spend minutes trying to fetch it.

> jsdom limits (document, don't fight): **CodeMirror** editors (expression/chip) don't instantiate in jsdom, and **interaction** that advances `requestAnimationFrame` (array add/remove, save-button enable) trips a jsdom `IndexSizeError`. Push those to **L4 (E2E)**.

### Example files
- **props + synthetic:** [`WarningPopup.test.tsx`](../packages/ballerina-side-panel/src/test/WarningPopup.test.tsx), [`CardList.test.tsx`](../packages/ballerina-side-panel/src/test/CardList.test.tsx), [`GroupList.test.tsx`](../packages/ballerina-side-panel/src/test/GroupList.test.tsx); diagram semantics [`bi-diagram Diagram.semantic.test.tsx`](../packages/bi-diagram/src/test/Diagram.semantic.test.tsx), [`sequence-diagram Diagram.semantic.test.tsx`](../packages/sequence-diagram/src/test/Diagram.semantic.test.tsx); DOM snapshot [`Diagram.test.tsx`](../packages/bi-diagram/src/test/Diagram.test.tsx).
- **form context + synthetic:** [`DropdownEditor.test.tsx`](../packages/ballerina-side-panel/src/test/DropdownEditor.test.tsx), [`CheckBoxEditor.test.tsx`](../packages/ballerina-side-panel/src/test/CheckBoxEditor.test.tsx), [`FormMapEditor.test.tsx`](../packages/ballerina-side-panel/src/test/FormMapEditor.test.tsx), [`SliderEditor.test.tsx`](../packages/ballerina-side-panel/src/test/SliderEditor.test.tsx) (…and more); selection invariant [`EditorFactory.test.tsx`](../packages/ballerina-side-panel/src/test/EditorFactory.test.tsx) (+ [`helpers.tsx`](../packages/ballerina-side-panel/src/test/helpers.tsx)).
- **rpc context + synthetic:** [`NodeList.test.tsx`](../packages/ballerina-side-panel/src/test/NodeList.test.tsx).
- **captured (capture → render pairs):** [`jsonToRecord.capture.test.ts`](../packages/record-creator/src/test/jsonToRecord.capture.test.ts) → [`jsonToRecord.render.test.tsx`](../packages/record-creator/src/test/jsonToRecord.render.test.tsx); [`Diagram.flowModel.capture.test.ts`](../packages/bi-diagram/src/test/Diagram.flowModel.capture.test.ts) → [`Diagram.flowModel.render.test.tsx`](../packages/bi-diagram/src/test/Diagram.flowModel.render.test.tsx).

---

## L3 — Integration (headless, no VSCode)

**What.** Drive the **real** language server over stdio (JSON-RPC) against small `.bal` fixture projects and assert model correctness — flow models, node templates, completions — plus the **capture/drift** tests above. No VSCode. Seconds to start the LS, then ms/request. Fails without the built LS jar or a distribution.

**Where it runs.** The `Integration tests` job in `reusable-build.yml` runs this suite and the two capture drift checks against the LS jar the build packed. The nightly build runs it, and a failure stops the `nightly` tag; the release build runs it, and a failure blocks the release; a PR runs it with the `Checks/Run Integration Tests` label. Tests start the LS through `resolveIntegrationLaunch()` from `@wso2/test-config/ls-harness`: the jar built from this repository (`$BAL_LS_JAR`, or `packages/ballerina-language-server/build` after `./gradlew build pack -x test`). There is no fallback to the distribution's LS: it lags this repository, so a test against it cannot catch a change here.

**How to run.**
```bash
cd packages/ballerina-extension && pnpm run test:integration
# capture/drift tests (per package):
cd packages/bi-diagram      && npx jest --config jest.realdata.config.js
cd packages/record-creator  && npx jest --config jest.headless-view.config.js
# regenerate a fixture from the live LS:
BAL_UPDATE_FIXTURES=1 npx jest --config jest.realdata.config.js
```

**How to add.** Use the harness: `resolveIntegrationLaunch()` (throws if the jar, distribution or JDK is missing, or the jar is older than the LS sources) → `new LsHarness(launch)` → `start()` → `initialize(projectRoot)` → `didOpen(file)` → `request(method, params)`. It runs the LS jar built from this repo (`$BAL_LS_JAR`, else `packages/ballerina-language-server/build/ballerina-language-server-<version>.jar` with the version from `packages/ballerina-extension/package.json`; it throws if `$BAL_LS_JAR` is set but missing). Do not start the LS with `resolveBalCommand()`: running the distribution's LS in tests is deprecated. Prefer **invariants over a corpus** (e.g. "array-typed param ⇒ REPEATABLE_LIST" across sampled connector actions) over one-off assertions. A **headless-host** variant runs a real *thin* rpc-manager by mocking `StateMachine.langClient()` to route to the harness (god-managers can't be imported — cover them via capture instead).

**Example files.**
- [`ls-harness.js`](../packages/test-config/ls-harness.js) — the shared spawn/initialize/request harness, published from `@wso2/test-config` and imported as `@wso2/test-config/ls-harness`.
- [`ls.test.ts`](../packages/ballerina-extension/src/test/integration/ls.test.ts) — baseline LS requests.
- [`nodeTemplateInvariants.test.ts`](../packages/ballerina-extension/src/test/integration/nodeTemplateInvariants.test.ts) — connector node-template type invariants (the #1491 class of bug).
- [`headlessHost.test.ts`](../packages/ballerina-extension/src/test/integration/headlessHost.test.ts) — real rpc-manager handler against the real LS.
- [`stringSplitter.test.ts`](../packages/ballerina-extension/src/test/integration/stringSplitter.test.ts) — an editor feature against the real LS: `vscode` is mocked in the test file, and the test applies the edits the feature makes.

---

## L4 — E2E smoke (Playwright + real VSCode)

**What.** ~12 cross-boundary journeys that only a real VSCode instance can prove: activation, webview loads & wires up, create → run → deploy. Slow (minutes) — keep it to smoke, not edge cases (those belong at L1/L2).

**How to run.**
```bash
cd packages/ballerina-extension
pnpm run e2e-test-setup     # downloads VSCode, installs the vsix and Playwright's ffmpeg (once)
pnpm run e2e-test           # runs the Playwright specs
```

The suite records a video of every run, and Playwright records it with its own `ffmpeg`. Without it, the VS Code window stays blank and every test fails at `waitForEvent('domcontentloaded')` after 30 s, with no error about `ffmpeg`. If you skipped `e2e-test-setup`, run `pnpm exec playwright install ffmpeg` once.

**How to add.** Add a Playwright spec under `e2e-test/e2e-playwright-tests/` driving the extension host. Also: an E2E run with `BAL_RECORD_FIXTURES=1` (or the [`capture-fixtures`](../packages/ballerina-extension/scripts/capture-fixtures.js) script) seeds L2 capture fixtures for free.

**Example files.**
- `packages/ballerina-extension/e2e-test/` (Playwright suite).

---

## Perf / QA (orthogonal — not a scope level)

**What.** Latency baselines and trend records (LS request latency, search, form-open), plus human-owned visual/UX/a11y review. **Not a level in the scope pyramid** — performance is a non-functional dimension that cuts across L1–L4 — so it's an orthogonal suite. Reported as trends, not merge gates.

**How to run.**
```bash
cd packages/ballerina-extension && pnpm run test:perf
```
The LS benchmark runs the LS jar built from this repo through `resolveIntegrationLaunch()`, like the integration suite, so pack the LS before a run and rebuild it for each revision you compare.

**How to add.** Name the file `*.perf.ts` under `src/test/perf`; measure and **log** timings, assert only loose ceilings.

**Example files.**
- [`lsLatency.perf.ts`](../packages/ballerina-extension/src/test/perf/lsLatency.perf.ts) — LS request-latency baseline.

---

## Reliability (orthogonal — not a scope level)

**What.** Checks that processes and resources stay bounded, such as no language server JVM remaining after its client goes away. Runs the LS jar built from this repo against a Ballerina distribution. Not a PR gate: the nightly build (`schedule.yml`, job `ls-ubuntu-reliability`) runs it against the jar it built for each branch, and a failure stops the `nightly` tag from moving. The suite fails when the jar, distribution or JDK is missing, or when the jar in `packages/ballerina-language-server/build` is older than the LS sources, like the integration suite.

**How to run.**
```bash
rush build --to ballerina-language-server     # the suite runs the jar this builds
cd packages/ballerina-extension && pnpm run test:reliability
```

**How to add.** Name the file `*.reliability.ts` under `src/test/reliability`, start the LS with `new LsHarness(resolveIntegrationLaunch())`, which throws when the jar, distribution or JDK is missing or the jar is stale. Kill any process the test started in `afterEach`, so a failing test does not leave one behind.

**Example files.**
- [`lsProcessExit.reliability.ts`](../packages/ballerina-extension/src/test/reliability/lsProcessExit.reliability.ts) — the LS JVM exits after `shutdown`/`exit` and after the client closes stdin without `exit` (wso2/product-integrator#2854).

---

## Extension bundle smoke

**What.** Loads the built `dist/extension.js` instead of TypeScript source and checks what only the bundle can get wrong. The first suite starts the websocket bridge the WSO2 Integrator project form uses and sends it the form's capability probe and a large frame. It fails on the 6.0.2 bundle, whose bridge crashed on the first frame because two bundled copies of `ws` shared webpack's cache entry for `bufferutil` (wso2/product-integrator#3135). Runs in the PR fast-tests job after the jest suites, on the build that job restores.

**How to run.**
```bash
cd packages/ballerina-extension
pnpm run compile && pnpm run test:bundle
EXTENSION_BUNDLE=/path/to/extension/dist/extension.js pnpm run test:bundle   # another build, e.g. an unpacked VSIX
```

**How to add.** Put the test under `src/test/bundle`. Load the bundle in a child process, as `bundleHost.js` does, so Jest's module registry and ts-jest stay out of it, and kill that process in `afterAll`. The suite skips when the bundle is missing, except in CI, where `REQUIRE_EXTENSION_BUNDLE` turns that into a failure.

**Example files.**
- [`bridgeBundle.test.ts`](../packages/ballerina-extension/src/test/bundle/bridgeBundle.test.ts) with [`bundleHost.js`](../packages/ballerina-extension/src/test/bundle/bundleHost.js).

---

## Language server tests (Java)

**What.** TestNG tests for the Java language server in `packages/ballerina-language-server`, about 430 test classes. Most start a language server in-process, call one LS API against a `.bal` source, and compare the JSON response with an expected response stored in a config file. They run on a PR when language server files change (or with the `Checks/Run LS Tests` label), on Linux and Windows, and report coverage to Codecov (see `.github/workflows/README.md`). Paths below are relative to `packages/ballerina-language-server`.

**How to run.** From `packages/ballerina-language-server` (there is no `gradlew` at the repository root):
```bash
./gradlew test -PskipCoverage                                          # all modules
./gradlew :flow-model-generator:flow-model-generator-ls-extension:test \
    --tests '*GetNodeTemplateTest' -PskipCoverage                       # one class
```
Needs Java 25 (the build compiles with `--release 25`) and a Ballerina installation with `bal` on `PATH`: `resolveBallerinaDependencies`, which every test task depends on, runs `bal build`. Gradle unpacks the test distribution and provisions the fixture packages itself. Do not run two Gradle builds of this project at once: they write to the same test distributions and `build/ballerina_dependencies`.

**How a test is shaped.** There are two base classes:

| Base class | Used by | Provides |
|---|---|---|
| `io.ballerina.modelgenerator.commons.AbstractLSTest` | the model generators (flow, service, architecture, sequence, …), most tests | LS lifecycle, config discovery, `getResponse`, `updateConfig`, `compareJsonElements` |
| `org.ballerinalang.langserver.AbstractLSTest` | `langserver-core` | LS lifecycle and package mocking only. Extend the feature's abstract test instead (`CompletionTest` uses `getTestResourceDir()`, `AbstractCodeActionTest` uses `getResourceDir()`). |

With the model-generator base, a case is a file, not a method. The data provider reads every `*.json` under `src/test/resources/<getResourceDir()>/config/` (or the resource directory itself when it has no `config/`), including subdirectories, except names starting with `.` and names in `skipList()`. Sources resolve from `.../source/`. Requests go to `<getServiceName()>/<getApiName()>`; `getServiceName()` defaults to `flowDesignService`.

**How to add.**
- **A case for an existing API:** add a JSON config (and a `.bal` source if none fits) to the resource directory of the test class whose `getApiName()` matches the API. If that class overrides `getConfigsList()` (for example `GetNodeTemplateTest`), add the new file to the list it returns, or the case never runs; otherwise there is nothing to register.
- **A new API:** copy the closest existing test class that extends `AbstractLSTest` and implement `getResourceDir()`, `clazz()`, `getApiName()`, and `getServiceName()` if the API is not on `flowDesignService`. The config is a nested `record TestConfig(...)` whose components are the JSON keys. Include a `description` and fill it in on every config: the failure message prints it. Read the config with try-with-resources; many existing tests leave the reader open.
- **A plain TestNG test:** when one request per config cannot show the defect (state carried between requests, concurrency, a utility class with no LS API), write a regular TestNG class in the module that owns the code.
- **Register the class if the suite needs it.** Each module's `build.gradle` runs the suite in `src/test/resources/testng.xml`. Some suites list each class (`<class name="…"/>`), some include whole packages (`<package name="…"/>`), some do both: `langserver-core` is almost all packages, and `flow-model-generator-ls-extension` mixes both. Read the module's `testng.xml` first. A class missing from a class-listing suite never runs; a class listed again inside an included package runs twice.

**Regenerating expected output.** Never write an expected response by hand. New configs start with an empty expected value, for example `"output": {}`.
1. Uncomment the `updateConfig(configJsonPath, …)` call in the test's mismatch branch.
2. Run the class. This run still fails, because the comparison happens before the write. The next run uses the new value.
3. Read the JSON diff and check that the server's response is correct. It records current behaviour, which is not always the intended behaviour.
4. Run again to confirm it passes, then comment the call out before committing.

A test committed with the call active rewrites its expected output on every failure, so it fails once and passes from then on. Some existing tests have it active; do not copy them.

**Skipping a case.** Return the config file name from `skipList()`, with a javadoc paragraph per entry that gives the reason and a tracking link (see `GetServiceInitModelTest`).

**Debugging a failure.**
- `compareJsonElements` prints every difference to stderr as `Value mismatch at '<path>'`, `Key '<path>' is missing in the expected/actual JSON`, or `Extra element in actual JSON at '<path>[i]'`. The path (for example `recordConfig.fields[0].typeName`) points at the field. If the console does not show it, read `build/test-results/test/TEST-*<Class>.xml` in the module.
- `filePath` values (`\` to `/`) and the version suffix of `icon` URLs are normalised before comparison, so a version change shows up as a `version` or `packageInfo` mismatch.
- A version string in the diff means a fixture dependency moved; see below.
- `Failed to initialize the compiler plugin in package: … "ctxData" is null` is a known intermittent failure that moves between tests. Re-run the class alone before investigating.
- `failed to connect to the docker API at unix:///var/run/docker.sock` also prints on passing runs; ignore it.
- A test that passes locally but fails on CI often ran against a stale test distribution: `copyStdlibs` copies into it without deleting old versions. List the extracted distributions with `find . -type d \( -name 'extracted-distribution*' -o -name 'jballerina-tools-*' \) -prune -not -path '*/node_modules/*'`, check the list, then delete them and `build/ballerina_dependencies` (append `-exec rm -rf {} +` to the same `find`, and `rm -rf build/ballerina_dependencies`), and re-run.

**Fixture dependency versions.** The Ballerina packages that test fixtures compile against come from two places:

| | `build-config/ballerina_dependencies/` | `stdlib*Version` in `gradle.properties` |
|---|---|---|
| What it does | `resolveBallerinaDependencies` provisions these packages into the build-owned Ballerina home (`build/ballerina_dependencies/home`) | `ballerinaStdLibs` injects these packages into each module's test distribution, for packages in the full distribution but not in `jballerina-tools` |
| Change it to move a fixture version? | Yes, start here | Only when the package is injected and its fixtures record the injected version |

Do not change a `stdlib*Version` pin to make a test pass; this has caused a regression that took several commits to undo. A package in both places resolves from the test distribution first, so its fixtures can record the injected version while the lock names another. Check with `grep -n 'ballerinaStdLibs .*<package>-ballerina' build.gradle`; a match means both versions may appear in fixtures.

To move a version in `build-config/ballerina_dependencies/`:
1. Edit the `[[dependency]]` version in `Ballerina.toml`. A new package also needs `import <org>/<pkg> as _;` in `main.bal`.
2. Run `rm -rf build/ballerina_dependencies && ./gradlew resolveBallerinaDependencies`. The task skips when the committed `Dependencies.toml` is unchanged, which is why the directory is deleted first. Do not run `bal build` in `build-config/`: it resolves against `~/.ballerina`.
3. Copy `build/ballerina_dependencies/Dependencies.toml` back to `build-config/ballerina_dependencies/` and commit it with `Ballerina.toml`.
4. Read the `Dependencies.toml` diff. Packages you did not name may also move. Search the configs for each old version (`"version": "<v>"`, `"packageInfo": "<org>:<pkg>:<v>"`, icon URLs) and regenerate the tests that refer to it.

**Tests must not reach Ballerina Central.** Every test task sets `-Dls.test.offline=true` and points `BALLERINA_HOME_DIR` at the build-owned home. `CommonUtil.TEST_OFFLINE` (`langserver-core`), `PackageUtil.isOffline()` (`model-generator-commons`), and `RemoteCentral` (which returns an `OfflineCentral`) read it. New package resolution goes through `PackageUtil`; do not read the property directly or construct a `CentralAPIClient`. After a run, a package with more than one version under `build/ballerina_dependencies/home/repositories/central.ballerina.io/bala/<org>/<pkg>/` was downloaded.

**Example files.**
- [`GetNodeTemplateTest.java`](../packages/ballerina-language-server/flow-model-generator/modules/flow-model-generator-ls-extension/src/test/java/io/ballerina/flowmodelgenerator/extension/knowledgebasemanager/GetNodeTemplateTest.java) — one API, one config record, `updateConfig` commented out.
- [`AbstractLSTest.java`](../packages/ballerina-language-server/model-generator-commons/src/main/java/io/ballerina/modelgenerator/commons/AbstractLSTest.java) — config discovery, `skipList()`, `updateConfig()`, and `compareJsonElements()`.

---

## Foundation (shared infra)

Not a level, but everything above depends on it:
- **`@wso2/test-config`** — the shared Jest preset (jsdom, transforms, asset mocks, single-React pin) + `loadFixture(s)`. Adopt in ~3 lines: add the devDeps + `jest.config.js` = `{ ...require('@wso2/test-config/jest-preset'), rootDir: '.' }`. Full recipe: [`packages/test-config/README.md`](../packages/test-config/README.md).
- **Fixture recorder** — [`fixtureRecorder.ts`](../packages/ballerina-extension/src/utils/fixtureRecorder.ts): env-gated (`BAL_RECORD_FIXTURES`) taps on the LS client + webview RPC that dump `{method, request, response}`. Dormant otherwise (zero production impact).
- **Capture script** — [`capture-fixtures.js`](../packages/ballerina-extension/scripts/capture-fixtures.js) (`pnpm run capture-fixtures`): runs the E2E with recording on and dedupes the dump into per-method fixtures.

> **Review captured fixtures before committing.** Secret redaction is **key-name based** (`token`, `password`, `apiKey`, …) — a secret embedded inside a *value* under a non-matching key (e.g. a token in a URL query string) is **not** masked. The recorder is env-gated and fixtures are curated, so eyeball every new/updated `fixture.json` for leaked credentials or machine-specific data before it lands.

---

## Adding tests to a package that has none

```jsonc
// package.json
{ "scripts": { "test": "jest --coverage" },
  "devDependencies": { "@wso2/test-config": "workspace:*", "jest": "29.7.0", "ts-jest": "29.3.4",
    "babel-jest": "29.7.0", "@babel/core": "7.29.6", "@babel/preset-env": "7.27.2",
    "@babel/preset-react": "7.27.1", "@babel/preset-typescript": "7.27.1",
    "jest-environment-jsdom": "29.7.0", "@testing-library/react": "16.3.0",
    "@testing-library/dom": "10.4.0", "@types/jest": "29.5.14" } }
```
```js
// jest.config.js
const base = require('@wso2/test-config/jest-preset');
module.exports = { ...base, rootDir: '.' };          // testEnvironment: 'node' for host-side
```
Add a `tsconfig.spec.json` (copy a sibling's) and a `"test:typecheck": "tsc --noEmit -p tsconfig.spec.json"` script so the test code is type-checked (see below). Then `rush update` and `pnpm --filter <pkg> test`. The fast CI job auto-discovers the new `jest.config.js`.

---

## Type-checking test code

Test files are excluded from the emitting build (`tsconfig.json`) and babel/ts-jest don't type-check at run time — so a type error in a test (wrong prop, removed export, mis-shaped fixture) would otherwise ship silently. Each test package has a **`tsconfig.spec.json`** (`extends` its build tsconfig, `noEmit`, `include: src/**` for production context, shared `@wso2/test-config/jest-matchers.d.ts` ambient for jest-dom + Node globals). The CI step and [`scripts/typecheck-tests.js`](../scripts/typecheck-tests.js) run every package's `tsc --noEmit` and gate on **errors located in test files only** — pre-existing errors in production source (packages built via webpack never `tsc`) or in cross-package `src` imports are tallied but don't gate. Run locally: `node scripts/typecheck-tests.js` (all) or `pnpm --filter <pkg> test:typecheck` (one).

---

## Conventions checklist

- Invariants over targeted tests; a bug fix ⇒ a fixture feeding the relevant invariant (`issue-<n>.json`).
- Keep the fast suite fast: anything needing Java/LS/VSCode uses a non-`jest.config.js` config name.
- Extract, don't mock-the-world: a pure function trapped in a heavy module → move it to a narrow-import sibling + re-export.
- WSO2 Apache-2.0 header on every test file.
- Before pushing: the affected package's `test` is green (or intentionally-red with a documented `it`/comment + issue link), and `node scripts/typecheck-tests.js` passes.

# Project creation

Creating a project from the WSO2 Integrator welcome, through the Create flow the Ballerina
extension serves to it. This is the flow that broke in Ballerina extension 6.0.2
(wso2/product-integrator#3135): the Create screen showed "Update required" because the
extension's websocket bridge crashed on the form's first request. Until then no E2E test
created a project through the UI; every other spec opens a template project copied from disk.

The scenario starts from an empty folder with WSO2 Integrator from the Marketplace and the
locally built Ballerina VSIX, as CI runs it.

## Steps

| # | Action | Verification |
|---|--------|-------------|
| 1 | Open the WSO2 Integrator side bar, click Get Started, then Create on the "Create a Project" card | The Create screen shows "Project name", "Location", "What do you want to build?" and "Integration name"; it does not show "Update required" |
| 2 | Enter project name `Shop`, location `<data>/shop`, keep Integration, enter integration name `Orders`, click Create | The window lands on the Orders integration overview. On disk, `shop/Ballerina.toml` is a workspace listing `orders`, and `shop/orders` has a `Ballerina.toml` whose package title is `Orders` and a `main.bal` |
| 3 | In the same window, now on Shop, close all editors and run "WSO2 Integrator: Open Welcome Page" from the command palette, open the Create screen, enter project name `Toolkit`, choose Library, enter library name `Strings`, click Create | `toolkit/Ballerina.toml` is a workspace listing the library's folder, which holds `lib.bal` and no `main.bal` |

## Gaps

- Adding an integration to an existing project, and the standalone flow for a distribution
  without workspace support, are covered below E2E (`projectCreation.test.ts`,
  `EmbeddedBIProjectForm.test.tsx`), not here.

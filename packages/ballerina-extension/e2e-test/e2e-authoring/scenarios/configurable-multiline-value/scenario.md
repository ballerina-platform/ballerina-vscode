Entering a multiline value for a string configurable in the Configurable Variables view
(wso2/product-integrator#1513).

Create an integration, open the Configuration artifact and add a `string` configurable
`greeting` with no default value. In its inline value box type `first line`, Enter,
`second line`, Enter, `third line`. The box must hold exactly the typed text (no stray
`"` characters, no characters scattered after the cursor jumped) and must grow taller
than its one-line start. After the value is saved, Config.toml must hold it as a TOML
multi-line string, and the box must still show the same three lines once the page is
reopened and reads the value back from the language server.

## Steps

| # | Action | Verification |
|---|--------|-------------|
| 1 | Create project/integration, add a Configuration artifact | "Configurable Variables" heading visible |
| 2 | Add Config: name `greeting`, type `string`, Save | `config-value-greeting` present |
| 3 | Type the three lines with Enter between them, then Tab out | Box value is exactly `first line\nsecond line\nthird line`; box height grew |
| 4 | Wait for the save | Config.toml has `greeting = """first line⏎second line⏎third line"""` |
| 5 | Open the overview, then Configurations → View Configuration | Box shows the same three lines |

## Gaps

- The value box is a `vscode-text-area` carrying `data-testid="config-value-<var>"`; its
  inner `<textarea>` is reached through the open shadow root with `.locator('textarea')`.
- "Developer: Reload Webviews" is not a way to force a fresh read: the BI webview stays on
  "Your project is being prepared" after it. Reopening the page from the tree works.

Entering a multiline value for a string configurable in the Configurable Variables view
(wso2/product-integrator#1513).

Create an integration, open the Configuration artifact and add a `string` configurable
`greeting` with no default value. In its inline value box type `first line`, Enter,
`second line`, Enter, `third line`. The box must hold exactly the typed text (no stray
`"` characters, no characters scattered after the cursor jumped) and must grow taller
than its one-line start. After the value is saved, Config.toml must hold it as a TOML
multi-line string, and the box must still show the same three lines once the view
re-renders from the language server.

## Steps

| # | Action | Verification |
|---|--------|-------------|
| 1 | Create project/integration, add a Configuration artifact | "Configurable Variables" heading visible |
| 2 | Add Config: name `greeting`, type `string`, Save | `div#greeting-variable` present |
| 3 | Type the three lines with Enter between them, then Tab out | Box value is exactly `first line\nsecond line\nthird line`; box height grew |
| 4 | Wait for the save | Config.toml has `greeting = """first line⏎second line⏎third line"""` |
| 5 | Wait for the view to refetch | Box still shows the same three lines |

## Gaps

- The value box is a `vscode-text-area`; Playwright reaches the inner `<textarea>` through
  its open shadow root with `textarea[name="<var>-config-value"]`, as `ConfigEditor` does.

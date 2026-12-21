Agent Skills in the agent designer.

The scenario opens the `agent_skills_project` template, an integration whose
`supportAgent` has `skills = []` and that takes ballerina/ai 1.19.0, the first
version with skills in the designer, from Central. It adds skills to the agent
through the Import Skills panel that the agent's + Skill opens, and checks the
code and files after each save: Import copies each ticked skill into
`resources/<package>/<agent>/skills/` and adds one `{resourcePath}` entry for
it; a skill the agent can't load, or that Import can't copy, is listed with
why and can't be ticked. Remove takes an entry out and deletes the skill's
folder from resources/, unless other code in the package still uses it. It
ends on an instance of the project's own agent class, whose skills are shown
read-only.

| Step | Flow | Verifies |
|---|---|---|
| 01 | Open the template; open `supportAgent` from the chat resource | agent node with + Skill |
| 02 | Import `inbox/tone` (typed path) | folder copied with `references/style.md`; source kept; `{resourcePath: ".../skills/tone"}` |
| 03 | Import from `resources/skills_e2e/shared`, unticking `escalation` | only `faq` copied and added |
| 04 | Import from `inbox/` | `broken`, `tone` (folder exists) and `Bad_Name` refused, `notes` not listed; `checklist` imported |
| 05 | Remove `faq` from its row menu | entry gone; its copy in `resources/` deleted, and the message says so; the shared source kept |
| 06 | Remove `checklist` | entry gone; its copy in `resources/` deleted; `tone` and the source in `inbox/` kept |
| 07 | Instance of `PolicyAgent` | its `refunds` skill shown read-only: no + Skill, no menu |

The Playwright spec is `e2e-playwright-tests/api-integration/agent-skills.spec.ts`.

Gaps (covered by L1/L3 tests instead):
- An ai module older than 1.19.0 shows no + Skill: needs a second distribution
  of ai in the run. See `AgentSkillsTest.offersSkillsFromAi1190`.
- Picking a folder through the native folder dialog: the steps type the path,
  which runs the same folder check. The spec goes through the dialog.

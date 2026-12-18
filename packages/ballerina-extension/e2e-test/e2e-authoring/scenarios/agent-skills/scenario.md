Agent Skills in the agent designer.

The scenario opens the `agent_skills_project` template, an integration whose
`supportAgent` has `skills = []` and that uses ballerina/ai 1.19.0 from the
local repository. It adds skills to the agent entirely through the Add Skill
panel on the agent's canvas and checks the code and files after each save:
Create writes a new SKILL.md under `resources/` and a `{resourcePath}` entry;
Import copies a skill folder from outside `resources/`; Use Skill Folder adds
one entry per selected skill of an existing folder; Remove takes an entry out
and keeps its files, and the notification it shows moves the folder to the
trash only when asked. It ends on an instance of the project's own agent
class, whose skills are shown read-only.

| Step | Flow | Verifies |
|---|---|---|
| 01 | Open the template; open `supportAgent` from the chat resource | agent node with Add Skill |
| 02 | Add Skill > Create (`greeting`) | `resources/skills_e2e/supportAgent/skills/greeting/SKILL.md` with the name and description; `{resourcePath: "skills_e2e/supportAgent/skills/greeting"}`; a `greeting` row |
| 03 | Add Skill > Import (`inbox/tone`, typed path) | folder copied with `references/style.md`; source folder kept; `{resourcePath: ".../skills/tone"}` |
| 04 | Add Skill > Use Skill Folder (`resources/skills_e2e/shared`, pick `faq` only) | `{resourcePath: "skills_e2e/shared/faq"}`; no `escalation` entry |
| 05 | Remove `faq` from its row menu | entry gone, folder kept, notification offers Move to Trash; dismissed, folder still there |
| 06 | Remove `greeting`, then Move to Trash | entry gone; folder gone from `resources/` |
| 07 | Instance of `PolicyAgent` | its `refunds` skill shown read-only: no Add Skill, no Remove |

Gaps (covered by L1/L3 tests instead):
- An ai module older than 1.19.0 shows no Add Skill: needs a second
  distribution of ai in the run. See `AgentSkillsTest.offersSkillsFromAi1190`.
- Picking a folder through the native folder dialog: the steps type the path,
  which runs the same folder check.

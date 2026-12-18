// Stands in for an ai module that has skills: it defines `SkillSource` next to its agent class.

public type PackagedSkillSource record {|
    string resourcePath;
|};

public type LocalSkillSource record {|
    string path;
|};

public type Skill record {|
    string name;
    string description;
    string instructions;
|};

public type SkillSource PackagedSkillSource|LocalSkillSource;

public type AgentConfiguration record {|
    (SkillSource|Skill)[] skills = [];
|};

public isolated class Agent {
    public isolated function init(*AgentConfiguration config) {
    }
}

const SKILLS_DIR = "./skills/hr";

final PackagedSkillSource packaged = {resourcePath: "hr/agent/skills/leave"};
final LocalSkillSource local = {path: "./skills/local"};
final Skill inline = {name: "tone", description: "Be brief", instructions: "Say hi"};
final Skill & readonly frozen = {name: "frozen", description: "Fixed", instructions: "Stay"};
final string dynamicDir = "./skills/dynamic";

final Agent agent = new (skills = [
    packaged,
    local,
    inline,
    frozen,
    {path: SKILLS_DIR},
    {resourcePath: SKILLS_DIR},
    {path: dynamicDir},
    {path: string `${dynamicDir}/more`}
]);

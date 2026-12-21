// Stands in for a project's own agent classes, built on an ai module that has skills.

public type PackagedSkillSource record {|
    string resourcePath;
|};

public type LocalSkillSource record {|
    string path;
|};

public type SkillSource PackagedSkillSource|LocalSkillSource;

public type AgentConfiguration record {|
    string role = "";
    SkillSource[] skills = [];
|};

public isolated class Agent {
    public isolated function init(*AgentConfiguration config) returns error? {
    }
}

final SkillSource[] sharedSkills = [{path: "./shared"}];

// The agent in `init` lists its skills.
public isolated class HrAgent {
    private final Agent agent;

    public function init() returns error? {
        self.agent = check new (
            role = "HR",
            skills = [{resourcePath: "hr/HrAgent/skills/leave"}, {path: "./skills/tone"}]
        );
    }
}

// The agent in `init` has no skills.
public isolated class PlainAgent {
    private final Agent agent;

    public function init() returns error? {
        self.agent = check new (role = "Plain");
    }
}

// The agent's skills are a variable, which the designer can't change.
public isolated class SharedAgent {
    private final Agent agent;

    public function init() returns error? {
        self.agent = check new (skills = sharedSkills);
    }
}

// The agent is built without `check`.
public isolated class UncheckedAgent {
    private final Agent agent;

    public function init() {
        self.agent = new (skills = [{path: "./skills/unchecked"}]);
    }
}

// No `self.agent` assignment to read.
public isolated class NoAgent {
    public function init() {
    }
}

// The agent is configured with a record, which holds its skills.
public isolated class RecordAgent {
    private final Agent agent;

    public function init() returns error? {
        self.agent = check new ({role: "Records", skills: [{resourcePath: "hr/RecordAgent/skills/forms"}]});
    }
}

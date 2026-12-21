// Stands in for an ai module from before skills: it has an agent class but no `SkillSource`.

public type AgentConfiguration record {|
    string[] tools = [];
|};

public isolated class Agent {
    public isolated function init(*AgentConfiguration config) {
    }
}

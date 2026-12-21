// Stands in for a project's own agent class, built on an ai module from before skills.

public type AgentConfiguration record {|
    string role = "";
|};

public isolated class Agent {
    public isolated function init(*AgentConfiguration config) returns error? {
    }
}

public isolated class OldAgent {
    private final Agent agent;

    public function init() returns error? {
        self.agent = check new (role = "Old");
    }
}

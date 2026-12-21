import ballerina/ai;

final ai:Wso2ModelProvider supportModel = check ai:getDefaultModelProvider();

final ai:Agent supportAgent = check new (
    systemPrompt = {role: "Support Assistant", instructions: string `Answer customer questions.`},
    model = supportModel,
    tools = [],
    skills = []
);

final ai:SkillSource[] faqSkills = [{resourcePath: "skills_e2e/faqAgent/skills/hours"}];

// Its skills come from a variable: the designer shows them but leaves them to the code.
final ai:Agent faqAgent = check new (
    systemPrompt = {role: "FAQ Assistant", instructions: string `Answer frequent questions.`},
    model = supportModel,
    tools = [],
    skills = faqSkills
);

# An agent class of the project: its skills are packaged with it and edited in its code.
public isolated class PolicyAgent {
    *ai:FixedTypedAgent;

    private final ai:Agent agent;

    public function init(ai:ModelProvider model) returns error? {
        self.agent = check new (
            systemPrompt = {role: string `Policy Assistant`, instructions: string `Explain company policies.`},
            model = model,
            tools = [],
            skills = [{resourcePath: "skills_e2e/PolicyAgent/skills/refunds"}]
        );
    }

    public isolated function run(string|ai:Prompt query, string sessionId = "sessionId",
            ai:Context context = new) returns string|ai:Error {
        return self.agent.run(query, sessionId, context);
    }

    public isolated function trace(string|ai:Prompt query, string sessionId = "sessionId",
            ai:Context context = new) returns ai:Trace|ai:Error {
        return self.agent.run(query, sessionId, context);
    }
}

final PolicyAgent policyAgent = check new (supportModel);

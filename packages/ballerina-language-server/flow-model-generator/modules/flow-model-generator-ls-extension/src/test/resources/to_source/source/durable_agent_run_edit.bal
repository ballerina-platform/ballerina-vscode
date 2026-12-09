import ballerina/ai;
import ballerina/workflow;

final ai:Wso2ModelProvider supportModel = check new ("http://localhost:9099", "test-token");

final workflow:DurableAgent supportAgent = check new ({
    systemPrompt: {role: "Support triage", instructions: "Help the customer."},
    model: supportModel
});

function startCase(json input) returns string|error {
    string instanceId = check supportAgent.run("Handle the case", input);
    return supportAgent.run("Handle the case", input);
}

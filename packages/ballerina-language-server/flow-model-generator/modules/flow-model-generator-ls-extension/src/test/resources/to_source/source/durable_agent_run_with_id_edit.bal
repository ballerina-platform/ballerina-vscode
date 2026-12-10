import ballerina/ai;
import ballerina/workflow;

final ai:Wso2ModelProvider supportModel = check new ("http://localhost:9099", "test-token");

final workflow:DurableAgent supportAgent = check new ({
    systemPrompt: {role: "Support triage", instructions: "Help the customer."},
    model: supportModel
});

function startCase(json input) returns string|error {
    string savedId = "";
    savedId = check supportAgent.runWithId("case-1", "Handle the case", input);
    _ = check supportAgent.runWithId("case-2", "Handle the case");
    return supportAgent.runWithId("case-3", "Handle the case", input);
}

import ballerina/ai;
import ballerina/workflow;

final ai:Wso2ModelProvider reviewModel = check new ("http://localhost:9099", "test-token");

final workflow:DurableAgent reviewAgent = check new ({
    systemPrompt: {role: "Reviewer", instructions: "Review the input."},
    model: reviewModel
});

public function startReview(string id, json input) returns error? {
    string instanceId = check reviewAgent.runWithId(id, "Review this", input, ifRunning = workflow:USE_EXISTING);
}

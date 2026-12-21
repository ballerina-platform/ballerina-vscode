import ballerina/ai;

final ai:Wso2ModelProvider myModel = check ai:getDefaultModelProvider();

@ai:AgentTool
isolated function greet(string name) returns string => "Hello " + name;

@ai:AgentTool
isolated function shout(string text) returns string => text.toUpperAscii();

final ai:Agent commented = check new (
    model = myModel,   // the default
    systemPrompt = {role: string `Assistant`, instructions: string `Help users.`},
    tools = [
        greet, // first
        shout // note
    ]
);

final ai:ToolConfig[] myTools = [];

final ai:Agent held = check new (model = myModel, systemPrompt = {role: string `A`, instructions: string `B`}, tools = myTools);

public function main() returns error? {
    string result = check commented.run("hi");
}

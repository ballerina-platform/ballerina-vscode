import ballerina/ai;

final ai:Agent aiAgent = check new (
    systemPrompt = {role: "Assistant", instructions: "Help"}, model = aiOpenaiprovider, tools = [sum, average],
    skills = [
        // HR policies, packaged with the agent
        {resourcePath: "hr/agent/skills/leave"},
        {path: "./skills/onboarding"}, // a local folder
        ...sharedSkills
    ]
);

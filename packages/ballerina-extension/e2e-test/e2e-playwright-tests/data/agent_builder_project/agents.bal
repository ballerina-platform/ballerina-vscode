import ballerina/ai;

final ai:Agent greeterAgent = check new (
    systemPrompt = {role: string `Greeter`, instructions: string `Greet the user warmly.`}, model = check ai:getDefaultModelProvider()
);

final ai:Agent translatorAgent = check new (
    systemPrompt = {role: string `Translator`, instructions: string `Translate text to French.`}, model = check ai:getDefaultModelProvider()
);

import ballerina/ai;

final ai:Agent orderAgent = check new (
    systemPrompt = {role: string `Order Agent`, instructions: string `Answer questions about orders.`}, model = orderModel, tools = [findOrder], memory = orderMemory
);

final ai:Agent translatorAgent = check new (
    systemPrompt = {role: string `Translator`, instructions: string `Translate text to French.`}, model = check ai:getDefaultModelProvider()
);

final ai:Agent deskAgent = check new (
    systemPrompt = {role: string `Desk Agent`, instructions: string `Help the visitor.`}, model = check ai:getDefaultModelProvider(), tools = [translate]
);

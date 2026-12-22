import ballerina/ai;

final ai:Agent orderAgent = check new (
    systemPrompt = {role: string `Order Agent`, instructions: string `Answer questions about orders.`}, model = orderModel, tools = [findOrder], memory = orderMemory
);

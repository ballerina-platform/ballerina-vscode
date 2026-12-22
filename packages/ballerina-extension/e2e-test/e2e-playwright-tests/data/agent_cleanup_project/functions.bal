import ballerina/ai;

# Finds an order.
# + orderId - ID of the order
# + return - The status of the order
@ai:AgentTool
isolated function findOrder(string orderId) returns string {
    return string `Order ${orderId} has shipped.`;
}

# Translates text to French.
#
# + query - Text to translate
# + return - The translation
@ai:AgentTool
isolated function translate(string query) returns string|error {
    string result = check translatorAgent.run(query);
    return result;
}

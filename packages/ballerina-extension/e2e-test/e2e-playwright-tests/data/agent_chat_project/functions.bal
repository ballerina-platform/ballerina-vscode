import ballerina/ai;

# Finds an order.
# + orderId - ID of the order
# + return - The status of the order
@ai:AgentTool {
    requiresApproval: true
}
isolated function findOrder(string orderId) returns string {
    return string `Order ${orderId} has shipped.`;
}

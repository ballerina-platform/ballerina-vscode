import ballerina/ai;

final ai:ModelProvider orderModel = check ai:getDefaultModelProvider();
final ai:InMemoryShortTermMemoryStore orderStore = check new (10);
final ai:ShortTermMemory orderMemory = check new (orderStore);

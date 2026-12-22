import ballerina/ai;
import ballerina/http;

final http:Client weatherClient = check new ("http://localhost:9099");
final ai:VectorStore policyStore = check new ai:InMemoryVectorStore();
final ai:EmbeddingProvider policyEmbeddings = check ai:getDefaultEmbeddingProvider();
final ai:VectorKnowledgeBase policyKnowledgeBase = new (policyStore, policyEmbeddings);

import ballerina/test;

@test:Config
function testOnlyClientIsConfigured() returns error? {
    string _ = check testOnlyClient->get("/ping");
    test:assertTrue(true);
}

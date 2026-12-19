import ballerina/http;

service /local on new http:Listener(9092) {
    resource function get weather() returns json|error {
        http:Client localClient = check new ("http://localhost:9093");
        return localClient->get("/weather");
    }
}

function fetchLocally() returns json|error {
    http:Client idleClient = check new ("http://localhost:9094");
    http:Client usedClient = check new ("http://localhost:9095");
    return usedClient->get("/weather");
}

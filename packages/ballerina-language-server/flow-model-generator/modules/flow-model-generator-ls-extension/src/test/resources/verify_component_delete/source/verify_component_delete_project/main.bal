import ballerina/http;

listener http:Listener usedListener = new (9090);

listener http:Listener idleListener = new (9091);

service /api on usedListener {
    resource function get weather() returns json|error {
        return fetchWeather();
    }
}

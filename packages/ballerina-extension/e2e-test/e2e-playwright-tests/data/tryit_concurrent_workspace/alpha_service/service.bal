import ballerina/http;

listener http:Listener httpListener = new (9094);

// Started first and left running while Try It starts beta_service.
service /alpha on httpListener {
    resource function get ping() returns json {
        return {name: "alpha"};
    }
}

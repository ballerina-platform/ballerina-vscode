import ballerina/http;

listener http:Listener genListener = new (9090);

service /gen on genListener {
    resource function get test() returns string {
        do {
            return "test";
        }
    }
}

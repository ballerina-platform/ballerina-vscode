import ballerina/http;

listener http:Listener httpDefaultListener2 = http:getDefaultListener();

service / on httpDefaultListener2 {
    resource function get test() returns json|error {
        do {
        } on fail error err {
            // handle error
            return error("unhandled error", err);
        }
    }
}

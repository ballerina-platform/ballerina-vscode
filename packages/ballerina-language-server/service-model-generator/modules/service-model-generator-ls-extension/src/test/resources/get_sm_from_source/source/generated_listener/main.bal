import ballerina/http;

service /api on httpDefaultListener {
    resource function get greeting() returns string {
        return "hello";
    }
}

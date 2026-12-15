import ballerina/http;
import ballerina/io;

listener http:Listener usersListener = new (9097);

// Reads a file by a path relative to the integration's root
// (product-integrator#2491): it resolves only if the run starts there.
service / on usersListener {
    resource function get users() returns json|error {
        return io:fileReadJson("resources/data/users.json");
    }
}

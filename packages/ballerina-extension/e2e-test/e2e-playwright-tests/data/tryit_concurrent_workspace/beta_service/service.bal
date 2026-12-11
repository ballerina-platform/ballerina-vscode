import ballerina/http;
import ballerina/lang.runtime;

listener http:Listener httpListener = new (9096);

// Listeners start only after module initialization, so beta_service takes
// about 12 seconds to listen while alpha_service is already listening. Try It
// must wait for beta_service's own run, not stop at alpha_service's.
function init() {
    runtime:sleep(12);
}

service /beta on httpListener {
    resource function get ping() returns json {
        return {name: "beta"};
    }
}

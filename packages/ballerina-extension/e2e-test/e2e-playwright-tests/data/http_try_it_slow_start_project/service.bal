import ballerina/http;
import ballerina/lang.runtime;

listener http:Listener httpListener = new (9093);

// Listeners start only after module initialization, so this keeps the service
// from accepting connections for 15 seconds on any machine: longer than the
// 10 seconds Try It used to wait for a run's service before giving up.
function init() {
    runtime:sleep(15);
}

// `order` is a keyword, so the base path is written `/'order`; the running
// service and Try It requests use `/order`.
service /'order on httpListener {
    resource function get items() returns json {
        return {items: ["apple", "orange"]};
    }
}

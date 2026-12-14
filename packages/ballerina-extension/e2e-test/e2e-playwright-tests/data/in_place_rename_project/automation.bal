import ballerina/log;

public function main() returns error? {
    do {
        int count = 5;
        log:printInfo("count", count = count);
    } on fail error e {
        log:printError("Error: ", 'error = e);
        return e;
    }
}

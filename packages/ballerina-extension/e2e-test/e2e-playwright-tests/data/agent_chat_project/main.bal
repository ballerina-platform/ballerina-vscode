import ballerina/ai;
import ballerina/http;

listener ai:Listener chatListener = new (listenOn = check http:getDefaultListener());

service /orderAgent on chatListener {
    resource function post chat(@http:Payload ai:ChatReqMessage request) returns ai:ChatRespMessage|error {
        string result = check orderAgent.run(request.message, sessionId = request.sessionId);
        return {message: result};
    }

    resource function post decision(@http:Payload ai:DecisionMessage request) returns ai:ChatRespMessage|error {
        ai:Resume resume = {decisions: request.decisions};
        string result = check orderAgent.run(resume, sessionId = request.sessionId);
        return {message: result};
    }
}

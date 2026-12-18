import ballerina/ai;
import ballerina/http;

listener ai:Listener supportListener = new (listenOn = check http:getDefaultListener());

service /support on supportListener {
    resource function post chat(@http:Payload ai:ChatReqMessage request) returns ai:ChatRespMessage|error {
        string answer = check supportAgent.run(request.message, request.sessionId);
        return {message: answer};
    }
}

service /policy on new http:Listener(9091) {
    resource function post ask(@http:Payload string question) returns string|error {
        string answer = check policyAgent.run(question);
        return answer;
    }

    resource function post faq(@http:Payload string question) returns string|error {
        string answer = check faqAgent.run(question);
        return answer;
    }
}

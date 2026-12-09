import ballerina/http;



final http:Client spacedClient   =   check new ("https://foo.bar/spaced"); // moved up by the formatting
final http:Client splitClient =
    check new ("https://foo.bar/split"); // on two lines

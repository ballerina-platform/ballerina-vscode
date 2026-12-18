import ballerina/http;

final http:Client weatherClient = check new ("http://localhost:9090");

final http:Client unusedClient = check new ("http://localhost:9091");

final http:Client testOnlyClient = check new ("http://localhost:9092");

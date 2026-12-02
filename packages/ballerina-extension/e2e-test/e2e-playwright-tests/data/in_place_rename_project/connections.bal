import ballerina/http;

final http:Client httpClient = check new ("https://foo.bar/baz"); // renamed to a longer name
final http:Client petStoreClient = check new ("https://foo.bar/qux"); // renamed to a shorter name

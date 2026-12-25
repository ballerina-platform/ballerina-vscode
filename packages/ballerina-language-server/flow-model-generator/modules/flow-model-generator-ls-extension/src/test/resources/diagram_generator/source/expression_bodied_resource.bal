import ballerina/http;

type Product record {|
    readonly string id;
    string name;
|};

table<Product> key(id) products = table [];

service /products on new http:Listener(9090) {

    resource function get .() returns Product[] => products.toArray();
}

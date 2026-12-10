// Optional fields, nilable or not (wso2/product-integrator#725).
type Bar record {|
    Foo name1;
    string name2;
|};

type Foo record {|
    string? name1?;
    string name2?;
    int? name3;
|};

// Fields typed by inline records, nested and in lists (wso2/product-integrator#374).
type Output record {|
    record {|
        string 'type;
        record {|
            string MessageGuid;
            record {|
                int Type;
                string Id;
            |}[] Assets;
            Foo? foo;
        |} data;
    |}[] dtos;
    string status;
|};

// Members of a union and of an array type written as inline records.
type Payload record {|int code;|}|record {|string message;|};

type Entries record {|string key; int value;|}[];

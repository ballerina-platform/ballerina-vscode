
type Address record {|
    string street;
    string city;
    string country;
|};

type EmployeeLog record {|
    string timestamp;
    string action;
    string userId;
    string description;
|};

type Employee record {|
    *Address;
    string employeeId;
    string department;
    decimal salary;
    EmployeeLog...;
|};

public type Pet readonly & record {
    string[] photoUrls;
    string name;
    int id?;
};

enum Level {
    LOW,
    HIGH
}

enum Mode {
    FAST = "fast",
    SLOW
}

type Node record {|
    string val;
    Node? next = ();
|};

type Point record {|
    string name;
    int id;
|};

type Extra record {
    string a;
};

type Reading record {|
    Point home;
    Point work;
    Level level;
    Mode mode;
    map<string> tags;
    json data;
    Node node;
    Extra extra;
    Address address;
|};

type Choice record {|
    string|string[] scopes;
    string|int idOrName;
    float|decimal amount;
    string|int label;
    string? note;
|};

type FilterGroup record {|
    (FilterGroup|Filter)[] filters;
    string condition = "and";
|};

type Filter record {|
    string key;
    json value;
|};

type Shade "LIGHT"|"DARK";

type Palette record {|
    (Shade|int)[] list;
    Point|Shade one;
|};

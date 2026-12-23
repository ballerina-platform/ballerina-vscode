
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

type Department record {|
    string name;
    Address location;
    Address[] branches?;
|};

type Card record {|
    string number;
|};

type Cash record {|
    decimal amount;
|};

type Payment record {|
    string id;
    Card|Cash method;
    (Card|Cash)[] splits?;
    Address|map<string> extra?;
|};

type Site record {|
    string code;
    Address? address;
|};

type Tagged record {|
    string 'type;
    string label;
|};

type Item record {|
    *Tagged;
    int qty;
|};

type Order record {|
    string id;
    Item item;
|};

type City record {|
    string city;
|};

type Venue record {|
    string name;
    City location;
|};

type TreeNode record {|
    int id;
    TreeNode[] children?;
    TreeNode parent?;
|};

type Checkout record {|
    string ref;
    Payment payment;
|};

type Ledger record {|
    Address|map<string> extra;
|};

type Notes record {|
    map<string> extra;
|};

type Coord record {|
    int x;
|};

type Spot record {|
    int x;
|};

type Pin record {|
    Coord|Spot at;
|};

type Tack record {|
    Coord at;
|};

type Branch record {|
    int id;
    json parent?;
|};

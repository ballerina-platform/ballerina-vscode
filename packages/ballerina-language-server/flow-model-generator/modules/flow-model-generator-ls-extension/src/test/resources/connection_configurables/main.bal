import configurables.twina;
import configurables.twinb;

type Config record {|
    string foo_bar?;
    string fooBar?;
    string? password = ();
    int|string size?;
    float timeout?;
    decimal rate?;
|};

type Pool record {|
    string? password = ();
|};

type Auth record {|
    string token;
|};

type Client record {|
    Auth auth;
    string url?;
    int retries?;
|};

// A parameter given as a union of a string and a record, whose field is a union of a record and its list
// (as a MongoDB client's connection is).
type ServerAddress record {|
    string host = "localhost";
    int port = 27017;
|};

type ConnectionParameters record {|
    ServerAddress|ServerAddress[] serverAddress = {};
    Auth auth?;
|};

type Connection string|ConnectionParameters;

// Two members of one shape, which only a cast tells apart (as a MongoDB client's credentials are).
type BasicCredential record {|
    string username;
|};

type ScramCredential record {|
    string username;
|};

type Credentials record {|
    BasicCredential|ScramCredential auth?;
|};

// Two members of one name from different modules, whose fields differ in type.
type Twins record {|
    twina:Config|twinb:Config value?;
|};

configurable string sharedUrl = ?;
configurable int sharedSize = ?;
configurable string café = ?;

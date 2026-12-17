// Each level holds two of the one below: the type doubles per level when each occurrence is built on its own.
type L0 record {|
    string a;
|};

type L1 record {|
    L0 x;
    L0 y;
|};

type L2 record {|
    L1 x;
    L1 y;
|};

type L3 record {|
    L2 x;
    L2 y;
|};

type L4 record {|
    L3 x;
    L3 y;
|};

type L5 record {|
    L4 x;
    L4 y;
|};

type L6 record {|
    L5 x;
    L5 y;
|};

type L7 record {|
    L6 x;
    L6 y;
|};

type L8 record {|
    L7 x;
    L7 y;
|};

type L9 record {|
    L8 x;
    L8 y;
|};

type L10 record {|
    L9 x;
    L9 y;
|};

type L11 record {|
    L10 x;
    L10 y;
|};

type L12 record {|
    L11 x;
    L11 y;
|};

type L13 record {|
    L12 x;
    L12 y;
|};

type L14 record {|
    L13 x;
    L13 y;
|};

type L15 record {|
    L14 x;
    L14 y;
|};

type L16 record {|
    L15 x;
    L15 y;
|};

type L17 record {|
    L16 x;
    L16 y;
|};

type L18 record {|
    L17 x;
    L17 y;
|};

type L19 record {|
    L18 x;
    L18 y;
|};

type L20 record {|
    L19 x;
    L19 y;
|};

// Each level holds two of the one below, so a full build of Big20 passes the type size cap.
type Big0 record {|
    string a;
|};

type Big1 record {|
    Big0 x;
    Big0 y;
|};

type Big2 record {|
    Big1 x;
    Big1 y;
|};

type Big3 record {|
    Big2 x;
    Big2 y;
|};

type Big4 record {|
    Big3 x;
    Big3 y;
|};

type Big5 record {|
    Big4 x;
    Big4 y;
|};

type Big6 record {|
    Big5 x;
    Big5 y;
|};

type Big7 record {|
    Big6 x;
    Big6 y;
|};

type Big8 record {|
    Big7 x;
    Big7 y;
|};

type Big9 record {|
    Big8 x;
    Big8 y;
|};

type Big10 record {|
    Big9 x;
    Big9 y;
|};

type Big11 record {|
    Big10 x;
    Big10 y;
|};

type Big12 record {|
    Big11 x;
    Big11 y;
|};

type Big13 record {|
    Big12 x;
    Big12 y;
|};

type Big14 record {|
    Big13 x;
    Big13 y;
|};

type Big15 record {|
    Big14 x;
    Big14 y;
|};

type Big16 record {|
    Big15 x;
    Big15 y;
|};

type Big17 record {|
    Big16 x;
    Big16 y;
|};

type Big18 record {|
    Big17 x;
    Big17 y;
|};

type Big19 record {|
    Big18 x;
    Big18 y;
|};

type Big20 record {|
    Big19 x;
    Big19 y;
|};

type Pair record {|
    int x;
|};

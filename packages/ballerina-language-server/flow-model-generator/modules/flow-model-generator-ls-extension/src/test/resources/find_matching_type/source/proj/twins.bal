import 'source.twina;
import 'source.twinb;

type TwinHolder record {|
    twina:Config|twinb:Config value;
|};

type Config record {|
    decimal size;
|};

type OwnTwinHolder record {|
    twina:Config|Config value;
|};

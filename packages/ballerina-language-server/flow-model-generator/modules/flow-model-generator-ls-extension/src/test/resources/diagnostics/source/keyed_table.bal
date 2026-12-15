type Pet record {|
    readonly int id;
    string name;
|};

function removePet() {
    table<Pet> key(id) pets = table [];

}

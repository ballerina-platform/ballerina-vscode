function processOptionalNames(string[]? names = ()) {
}

function foo() {

}

function processMixedLists(string[]|int[] values) {
}

type Names string[];

type OptionalNames string[]?;

function processAliasedNames(Names? names = ()) {
}

function processOptionalAliasedNames(OptionalNames names = ()) {
}

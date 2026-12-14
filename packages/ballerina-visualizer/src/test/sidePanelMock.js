// The package root also exports the form editors, which cannot load under Jest, so tests see only these modules.
// LoadMoreButton loads on first use, so suites that need only formatMethodName do not load the UI toolkit.
module.exports = {
    ...require('../../../ballerina-side-panel/src/utils/formatMethodName.ts'),
    ...require('../../../ballerina-side-panel/src/utils/searchWords.ts'),
    // The form's field predicates load on first use too, so suites that never call them do not load ballerina-core.
    get PARAMETER_KINDS() {
        return require('../../../ballerina-side-panel/src/components/Form/utils.ts').PARAMETER_KINDS;
    },
    get isNodeTypeField() {
        return require('../../../ballerina-side-panel/src/components/Form/utils.ts').isNodeTypeField;
    },
    // Tests render no Copilot host, so a registered part and its change mark do nothing.
    useAssistSource: () => undefined,
    AssistMark: () => null,
    SectionChanges: () => null,
    FieldsFormAssist: () => null,
    // A popup's Copilot host and Data Browser scope are not under test either, so they show only what they wrap.
    AssistHostProvider: ({ children }) => children,
    DataBrowserBoundary: ({ children }) => children,
    get configLiteral() {
        return require('../../../ballerina-side-panel/src/components/editors/FieldAssist/FieldAssist.tsx').configLiteral;
    },
    get CheckBoxField() {
        return require('../../../ballerina-side-panel/src/components/editors/CheckBoxField.tsx').CheckBoxField;
    },
    get FieldLabel() {
        return require('../../../ballerina-side-panel/src/components/editors/CheckBoxField.tsx').FieldLabel;
    },
    get FieldDescription() {
        return require('../../../ballerina-side-panel/src/components/editors/CheckBoxField.tsx').FieldDescription;
    },
    get FORM_FIELD_GAP() {
        return require('../../../ballerina-side-panel/src/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/constants.ts').FORM_FIELD_GAP;
    },
    // The editors' modes are a plain enum, safe to load.
    get InputMode() {
        return require('../../../ballerina-side-panel/src/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/types.ts').InputMode;
    },
    get LoadMoreButton() {
        return require('../../../ballerina-side-panel/src/components/LoadMoreButton.tsx').LoadMoreButton;
    },
    get UnsavedChangesContext() {
        return require('../../../ballerina-side-panel/src/context/unsavedChanges.tsx').UnsavedChangesContext;
    },
    get useReportUnsavedChanges() {
        return require('../../../ballerina-side-panel/src/context/unsavedChanges.tsx').useReportUnsavedChanges;
    },
    get createUnsavedChangesScope() {
        return require('../../../ballerina-side-panel/src/context/unsavedChanges.tsx').createUnsavedChangesScope;
    },
    get useUnsavedChangesScope() {
        return require('../../../ballerina-side-panel/src/context/unsavedChanges.tsx').useUnsavedChangesScope;
    },
    get useConfirmDiscard() {
        return require('../../../ballerina-side-panel/src/context/unsavedChanges.tsx').useConfirmDiscard;
    },
};

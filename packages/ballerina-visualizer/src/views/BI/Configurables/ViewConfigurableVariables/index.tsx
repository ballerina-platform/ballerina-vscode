/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import styled from "@emotion/styled";
import { ConfigVariable, ConfirmUnsavedChangesResponse, isSamePath, UnsavedChangesAction, UpdateConfigVariableResponseV2 } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Button, Codicon, Dropdown, ErrorBanner, Icon, SplitView, TextField, Tooltip, TreeView, TreeViewItem, Typography, View, ViewContent } from "@wso2/ui-toolkit";
import { AddForm } from "../AddConfigurableVariables";
import { TopNavigationBar } from "../../../../components/TopNavigationBar";
import { TitleBar } from "../../../../components/TitleBar";
import ConfigurableItem from "../ConfigurableItem";
import type { EditOutcome } from "../EditConfigurableVariables";
import { classifySaveResponse, hasTextEdits, isRecordConfigType, validateTomlValue } from "../ConfigurableItem/utils";
import { RelativeLoader } from "../../../../components/RelativeLoader";
import { UnsavedChangesModal } from "./UnsavedChangesModal";

const Container = styled.div`
    width: 100%;
    padding: 10px 0px 10px 8px;
    height: calc(100vh - 220px);
    overflow-y: auto;
`;

const SearchStyle = {
    width: '100%',

    '& > vscode-text-field': {
        width: '100%',
        borderRadius: '5px'
    },
};

const EmptyReadmeContainer = styled.div`
    display: flex;
    margin: 80px 0px;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    height: 100%;
`;

const Description = styled(Typography)`
    color: var(--vscode-descriptionForeground);
`;

// A codicon glyph is 16px wide while the Codicon box is 14px; widened so the glyph does not eat into the gap,
// which then matches the one beside the Edit Config.toml icon.
const SAVE_BUTTON_ICON_SX = { width: 16, marginRight: 5 };

const TitleBoxShadow = styled.div`
    box-shadow: var(--vscode-scrollbar-shadow) 0 6px 6px -6px inset;
    height: 3px;
`;

const TitleContent = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
`;

const SearchContainer = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 15px;
    gap: 40px;
`;

const searchIcon = (<Codicon name="search" sx={{ cursor: "auto" }} />);

export interface ConfigProps {
    projectPath: string;
    fileName: string;
    testsConfigTomlPath?: string;
    org: string;
    addNew?: boolean;
}

interface CategoryWithModules {
    name: string;
    modules: string[];
}

type ConfigVariablesState = {
    [category: string]: {
        [module: string]: ConfigVariable[];
    };
};

interface PackageModuleState {
    category: string;
    module: string;
}

// How long the Save Changes button confirms a successful save before going back to its idle label.
const SAVED_CONFIRMATION_MS = 2000;

/** Something the user is about to do that would leave unsaved edits behind, held while the prompt is open. */
interface PendingNavigation {
    action: UnsavedChangesAction;
    /** Goes ahead; stillUnsaved says whether the edits stay (a run without saving) or are gone. */
    run: (stillUnsaved: boolean) => void;
    /** Gives up on it, when the prompt is cancelled. */
    cancel?: () => void;
}

/** A value edited in the view and not yet written to Config.toml. */
interface PendingEdit {
    category: string;
    module: string;
    name: string;
    value: string;
    /** Validation message for the value; a pending edit with one blocks Save. */
    error: string;
    /** Typed as text and checked against the variable's type, so checked again when that type changes. */
    isText: boolean;
}

const variableName = (variable: ConfigVariable) => String(variable?.properties?.variable?.value ?? '');

// Shown when the values on screen could not be refreshed, e.g. after a save, so they may be out of date.
const RELOAD_ERROR = 'Could not refresh the configurable variables. The values shown may be out of date.';

const pendingEditKey = (category: string, module: string, name: string) => JSON.stringify([category, module, name]);

const Overlay = styled.div`
    position: fixed;
    width: 100vw;
    height: 100vh;
    background: var(--vscode-settings-rowHoverBackground);
    z-index: 1000;
`;

enum Environment {
    Application = 'Application',
    Test = 'Test',
}

const environmentOptions = [
    { content: Environment.Application, id: Environment.Application, value: Environment.Application },
    { content: Environment.Test, id: Environment.Test, value: Environment.Test },
];

export function ViewConfigurableVariables(props?: ConfigProps) {

    const { rpcClient } = useRpcContext();
    const [configVariables, setConfigVariables] = useState<ConfigVariablesState>({});
    const [errorMessage, setErrorMessage] = useState<string>('');
    // Why the last save failed, kept apart from errorMessage, which every reload sets: the reload that follows a
    // write of Config.toml would clear it while the refused edit is still pending. The next save, an edit or
    // Discard clears it.
    const [saveFailure, setSaveFailure] = useState<string>('');
    const titleError = [...new Set([saveFailure, errorMessage].join('\n').split('\n').filter(Boolean))].join('\n');
    const [isAddConfigVariableFormOpen, setAddConfigVariableFormOpen] = useState<boolean>(props?.addNew || false);
    const [searchValue, setSearchValue] = React.useState<string>('');
    const [categoriesWithModules, setCategoriesWithModules] = useState<CategoryWithModules[]>([]);
    const [selectedModule, setSelectedModule] = useState<PackageModuleState>(null);
    const integrationCategory = useRef<string>('');
    // Shown wherever the project's own package is named, matching the overview: its title, else its package name.
    const [projectDisplayName, setProjectDisplayName] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isTestsContext, setIsTestsContext] = useState<boolean>(false);
    const isTestsContextRef = useRef<boolean>(false);
    const selectedModuleRef = useRef<PackageModuleState>(null);
    const [testConfigVariables, setTestConfigVariables] = useState<ConfigVariablesState>({});
    const [testCategoriesWithModules, setTestCategoriesWithModules] = useState<CategoryWithModules[]>([]);
    // Edits are kept here, not in each item, so they survive a search hiding the item or a module switch.
    const [pendingEdits, setPendingEdits] = useState<Record<string, PendingEdit>>({});
    const [isSaving, setIsSaving] = useState<boolean>(false);
    // For the content-updated handler, registered once: a save reloads the view itself once it is done.
    const isSavingRef = useRef<boolean>(false);
    // Bumped on discard so record editors reload the stored value they had replaced with the edit.
    const [resetToken, setResetToken] = useState<number>(0);
    const resetTokenRef = useRef<number>(resetToken);
    resetTokenRef.current = resetToken;
    // The navigation waiting on the unsaved-changes prompt.
    const [pendingNavigation, setPendingNavigation] = useState<PendingNavigation | null>(null);
    // Why the last save failed, for the unsaved-changes prompt, which covers the title bar's error icon.
    const [saveError, setSaveError] = useState<string>('');
    // Bumped on Cancel to remount the environment dropdown: after a refused switch its value prop is unchanged,
    // so React leaves the web component showing the environment the user picked.
    const [environmentSelectorKey, setEnvironmentSelectorKey] = useState<number>(0);
    // True for a moment after a save that wrote every edit, so the button confirms it instead of only going grey.
    const [justSaved, setJustSaved] = useState<boolean>(false);
    const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearSavedConfirmation = () => {
        if (savedTimerRef.current) {
            clearTimeout(savedTimerRef.current);
            savedTimerRef.current = null;
        }
        setJustSaved(false);
    };

    const showSavedConfirmation = () => {
        clearSavedConfirmation();
        setJustSaved(true);
        savedTimerRef.current = setTimeout(() => {
            savedTimerRef.current = null;
            setJustSaved(false);
        }, SAVED_CONFIRMATION_MS);
    };

    useEffect(() => () => {
        if (savedTimerRef.current) {
            clearTimeout(savedTimerRef.current);
        }
    }, []);

    const hasPendingEdits = Object.keys(pendingEdits).length > 0;
    // .toml files a save applied an edit to but could not write to disk. The edit is not pending any more, as sending
    // it again would apply it twice, but it is not saved either: the next Save saves these files first.
    const [unsavedTomlPaths, setUnsavedTomlPaths] = useState<string[]>([]);
    const hasUnsavedToml = unsavedTomlPaths.length > 0;
    const pendingNavigationRef = useRef<PendingNavigation | null>(null);
    pendingNavigationRef.current = pendingNavigation;
    // Record editors whose fields are not what Save would write: an invalid field, or a value that failed to build.
    const [recordErrors, setRecordErrors] = useState<Record<string, string>>({});
    const hasInvalidEdits = Object.values(pendingEdits).some(edit => !!edit.error) || Object.keys(recordErrors).length > 0;
    // Record values still being built from a field change, counted per variable: builds can overlap, e.g. one
    // from a discarded editor and one from its replacement, and only the last to finish frees the variable.
    const [busyKeys, setBusyKeys] = useState<Record<string, number>>({});
    const isBuildingValue = Object.keys(busyKeys).length > 0;
    // A value still being built is an edit on its way: leaving now would lose it, or stage it elsewhere. A kept record
    // error is an invalid input not staged yet: leaving or switching environment asks, so Discard can clear it.
    const hasUnsavedWork = hasPendingEdits || hasUnsavedToml || isBuildingValue || Object.keys(recordErrors).length > 0;
    // The variables whose value Save cannot write yet, named on the disabled Save button.
    const invalidVariableNames = [...new Set([
        ...Object.values(pendingEdits).filter(edit => !!edit.error).map(edit => edit.name),
        ...Object.keys(recordErrors).map(key => (JSON.parse(key) as [string, string, string])[2]),
    ])];
    const saveBlockedReason = invalidVariableNames.length > 0
        ? `Save is off until these values are valid: ${invalidVariableNames.join(', ')}`
        : undefined;
    // The latest value, for the handler the extension calls, which is registered once.
    const hasUnsavedWorkRef = useRef<boolean>(false);
    hasUnsavedWorkRef.current = hasUnsavedWork;

    useEffect(() => {
        rpcClient
            .getBIDiagramRpcClient()
            .getProjectStructure()
            .then((res) => {
                const projectInfo = res.projects.find(project => isSamePath(project.projectPath, props.projectPath));
                if (!projectInfo) {
                    setIsLoading(false);
                    return;
                }
                integrationCategory.current = `${props.org}/${projectInfo.projectName}`;
                setProjectDisplayName(projectInfo.projectTitle || projectInfo.projectName);
                setIsLoading(true);
                getConfigVariables(true);
            });

    }, [props.projectPath]);

    useEffect(() => {
        isTestsContextRef.current = isTestsContext;
    }, [isTestsContext]);

    useEffect(() => {
        selectedModuleRef.current = selectedModule;
    }, [selectedModule]);

    useEffect(() => {
        rpcClient.onProjectContentUpdated(() => {
            if (isSavingRef.current) {
                return;
            }
            if (isTestsContextRef.current) {
                getTestConfigVariables();
            } else {
                getConfigVariables();
            }
        });
    }, []);

    useEffect(() => {
        if (categoriesWithModules.length > 0 && !selectedModule && !isTestsContext) {
            const initialCategory = categoriesWithModules[0];
            const initialModule = initialCategory.modules[0];

            // Only set initial module if none is selected and not in tests context
            setSelectedModule({
                category: initialCategory.name,
                module: initialModule
            });
        }
    }, [categoriesWithModules, selectedModule, isTestsContext]);

    const getFilteredVariables = useCallback((variables: ConfigVariablesState) => {
        if (!searchValue || searchValue.trim() === '') {
            return variables;
        }

        const searchLower = searchValue.toLowerCase();
        const filteredData: ConfigVariablesState = {};

        Object.keys(variables).forEach(category => {
            const categoryModules: { [module: string]: ConfigVariable[] } = {};

            Object.keys(variables[category]).forEach(module => {
                const filteredVariables = variables[category][module].filter(variable =>
                    variable.properties.variable.value?.toString().toLowerCase().includes(searchLower)
                );

                if (filteredVariables.length > 0) {
                    categoryModules[module] = filteredVariables;
                }
            });

            if (Object.keys(categoryModules).length > 0) {
                filteredData[category] = categoryModules;
            }
        });

        return filteredData;
    }, [searchValue]);

    const filteredConfigVariables = useMemo(() => getFilteredVariables(configVariables), [getFilteredVariables, configVariables]);
    const filteredTestConfigVariables = useMemo(() => getFilteredVariables(testConfigVariables), [getFilteredVariables, testConfigVariables]);

    const filteredCategoriesWithModules = useMemo(() => {
        return Object.keys(filteredConfigVariables).map(category => ({
            name: category,
            modules: Object.keys(filteredConfigVariables[category])
        }));
    }, [filteredConfigVariables]);

    const filteredTestCategoriesWithModules = useMemo(() => {
        return Object.keys(filteredTestConfigVariables).map(category => ({
            name: category,
            modules: Object.keys(filteredTestConfigVariables[category])
        }));
    }, [filteredTestConfigVariables]);

    // Set selected module to first module in filtered results when search changes
    useEffect(() => {
        const filtered = isTestsContext ? filteredTestCategoriesWithModules : filteredCategoriesWithModules;
        if (searchValue && filtered.length > 0 && filtered[0].modules.length > 0) {
            const firstCategory = filtered[0];
            const firstModule = firstCategory.modules[0];
            setSelectedModule({
                category: firstCategory.name,
                module: firstModule
            });
        }
    }, [filteredCategoriesWithModules, filteredTestCategoriesWithModules, searchValue, isTestsContext]);

    const moduleWarningCount = useCallback((category: string, module: string) => {
        if (!configVariables?.[category]?.[module]) {
            return 0;
        }

        return configVariables[category][module].filter(variable => (
            !variable?.properties?.defaultValue?.value &&
            !variable?.properties?.configValue?.value
        )).length;
    }, [configVariables]);

    const categoryWarningCount = useCallback((category: string) => {
        if (!configVariables?.[category]) {
            return 0;
        }

        return Object.keys(configVariables[category]).reduce((total, module) => {
            return total + moduleWarningCount(category, module);
        }, 0);
    }, [configVariables, moduleWarningCount]);

    const handleSearch = (e: string) => {
        setSearchValue(e);
    }

    // Runs a navigation that would leave pending edits behind only once the user saved or discarded them.
    const runAfterUnsavedCheck = (run: () => void) => {
        if (hasUnsavedWork) {
            askAboutUnsavedEdits({ action: 'navigate', run: () => run() });
        } else {
            run();
        }
    };

    // Edits are kept across modules and Save Changes writes all of them, so a module switch,
    // like a search that moves the selection, leaves nothing behind and needs no prompt.
    const handleModuleSelect = (category: string, module: string) => {
        setSelectedModule({ category, module });
    };

    const handleValueChange = (category: string, module: string, variable: ConfigVariable, value: string | undefined, error: string, isText = false) => {
        const name = variableName(variable);
        const key = pendingEditKey(category, module, name);
        // A new edit makes the last confirmation stale, and the last failure too.
        clearSavedConfirmation();
        setSaveFailure('');
        setPendingEdits(prev => {
            const next = { ...prev };
            if (value === undefined) {
                delete next[key];
            } else {
                next[key] = { category, module, name, value, error, isText };
            }
            return next;
        });
    };

    const handleBusyChange = (category: string, module: string, variable: ConfigVariable, busy: boolean) => {
        const key = pendingEditKey(category, module, variableName(variable));
        setBusyKeys(prev => {
            const count = (prev[key] ?? 0) + (busy ? 1 : -1);
            const next = { ...prev };
            if (count > 0) {
                next[key] = count;
            } else {
                delete next[key];
            }
            return next;
        });
    };

    const handleRecordErrorChange = (category: string, module: string, variable: ConfigVariable, error: string, token?: number) => {
        // From an editor reset by Discard, going away mid-build: its error went with the edits
        if (token !== undefined && token !== resetTokenRef.current) {
            return;
        }
        const key = pendingEditKey(category, module, variableName(variable));
        setRecordErrors(prev => {
            if ((prev[key] ?? '') === error) {
                return prev;
            }
            const next = { ...prev };
            if (error) {
                next[key] = error;
            } else {
                delete next[key];
            }
            return next;
        });
    };

    // An edit's error was checked against its variable's type when it was typed. When the source changes that
    // type, every pending edit is checked again, also those of rows hidden by a search or another module. A record
    // editor's value is left to the editor, unless the type no longer has one.
    useEffect(() => {
        const activeVariables = isTestsContext ? testConfigVariables : configVariables;
        setPendingEdits(prev => {
            let next = prev;
            Object.entries(prev).forEach(([key, edit]) => {
                const variable = activeVariables?.[edit.category]?.[edit.module]?.find(v => variableName(v) === edit.name);
                if (!variable) {
                    return;
                }
                const error = !edit.isText && isRecordConfigType(variable.properties?.type)
                    ? ''
                    : validateTomlValue(edit.value, String(variable.properties?.type?.value || ''));
                if (error !== edit.error) {
                    next = next === prev ? { ...prev } : next;
                    next[key] = { ...edit, error };
                }
            });
            return next;
        });
    }, [configVariables, testConfigVariables, isTestsContext]);

    // A kept record error belongs to a variable whose editor went away. Once the variable is gone too, e.g. deleted,
    // or its type no longer has a record editor, no editor is left to clear it, so it is dropped rather than
    // blocking Save. A hidden row whose type still has one keeps it.
    useEffect(() => {
        const activeVariables = isTestsContext ? testConfigVariables : configVariables;
        if (!activeVariables) {
            return;
        }
        setRecordErrors(prev => {
            const goneKeys = Object.keys(prev).filter(key => {
                const [category, module, name] = JSON.parse(key) as [string, string, string];
                const variable = activeVariables[category]?.[module]?.find(v => variableName(v) === name);
                return !variable || !isRecordConfigType(variable.properties?.type);
            });
            if (goneKeys.length === 0) {
                return prev;
            }
            const next = { ...prev };
            goneKeys.forEach(key => delete next[key]);
            return next;
        });
    }, [configVariables, testConfigVariables, isTestsContext]);

    // A value saved to the Config.toml buffer but not to disk is not an edit of this view: it stays, so switching
    // environment, or leaving or running while the view is open, keeps asking until Save writes it to disk. Only
    // while the view is open: Discard on leaving it unmounts the view, and what it knew of that value goes with it.
    const discardPendingEdits = () => {
        setPendingEdits({});
        setSaveFailure('');
        // Errors kept from record editors that are gone go with the edits; the re-created editors start clean
        setRecordErrors({});
        setResetToken(token => token + 1);
    };

    // Writes every pending edit to Config.toml as one save: one request, after which the view reloads once.
    // Resolves to true when all of them were saved.
    const savePendingEdits = async (): Promise<boolean> => {
        const edits = Object.entries(pendingEdits);
        if ((edits.length === 0 && !hasUnsavedToml) || hasInvalidEdits || isBuildingValue) {
            return edits.length === 0 && !hasUnsavedToml;
        }
        const activeVariables = isTestsContext ? testConfigVariables : configVariables;
        const valueKey = isTestsContext ? 'testConfigValue' : 'configValue';
        const savedKeys: string[] = [];
        const errors: string[] = [];
        // Problems reported with a value that was written all the same, e.g. a syntax error elsewhere in Config.toml.
        const warnings: string[] = [];
        // Edits of a variable that is gone are dropped without a write; only writes earn the Saved confirmation.
        let writtenCount = 0;
        // A Config.toml saved here holds a value the last reload read from disk before it got there.
        let tomlSaved = false;
        // A new save replaces the last one's error; the Test environment's reload would never clear it.
        setErrorMessage('');
        setSaveError('');
        setSaveFailure('');
        setIsSaving(true);
        isSavingRef.current = true;
        try {
            if (hasUnsavedToml) {
                let tomlSaveError: string | undefined;
                try {
                    tomlSaveError = (await rpcClient.getBIDiagramRpcClient().saveConfigTomlFiles({ paths: unsavedTomlPaths }))?.errorMsg;
                } catch (error) {
                    console.error(">>> Error saving Config.toml", error);
                    tomlSaveError = 'Failed to save Config.toml';
                }
                if (tomlSaveError) {
                    // Each update saves the file first and would fail the same way: none is sent
                    errors.push(tomlSaveError);
                    return false;
                }
                setUnsavedTomlPaths([]);
                writtenCount++;
                tomlSaved = true;
            }
            const toSend: { key: string; edit: PendingEdit; variable: ConfigVariable }[] = [];
            for (const [key, edit] of edits) {
                const variable = activeVariables[edit.category]?.[edit.module]?.find(v => variableName(v) === edit.name);
                if (variable) {
                    toSend.push({ key, edit, variable });
                } else {
                    // Deleted or renamed meanwhile: there is nothing left to write the value to.
                    savedKeys.push(key);
                }
            }
            let results: UpdateConfigVariableResponseV2[] = [];
            if (toSend.length > 0) {
                try {
                    const response = await rpcClient.getBIDiagramRpcClient().updateConfigVariablesV2Batch({
                        updates: toSend.map(({ edit, variable }) => ({
                            configFilePath: props.fileName,
                            configVariable: {
                                ...variable,
                                properties: {
                                    ...variable.properties,
                                    [valueKey]: { ...variable.properties[valueKey], value: edit.value, modified: true }
                                }
                            },
                            packageName: edit.category,
                            moduleName: edit.module,
                        })),
                    });
                    results = response?.results ?? [];
                } catch (error) {
                    console.error(">>> Error saving config variables", error);
                    errors.push('Failed to save the changes');
                }
            }
            // An update past the last result was not sent, after one that reached the editor but not the disk:
            // it stays pending, as does every edit when the request itself failed.
            const notOnDisk: string[] = [];
            results.forEach((response, index) => {
                const { key, edit } = toSend[index];
                const outcome = classifySaveResponse(response, edit);
                if (outcome.saved) {
                    savedKeys.push(key);
                }
                if (outcome.written) {
                    writtenCount++;
                }
                if (outcome.error) {
                    errors.push(outcome.error);
                }
                if (outcome.written && response?.saveErrorMsg) {
                    notOnDisk.push(...Object.keys(response.textEdits ?? {}).filter(path => path.endsWith('.toml')));
                }
                if (outcome.warning) {
                    warnings.push(outcome.warning);
                }
            });
            if (notOnDisk.length > 0) {
                setUnsavedTomlPaths(prev => [...new Set([...prev, ...notOnDisk])]);
            }
            // Reload before dropping the edits, so a saved box never flashes its old value.
            if (savedKeys.length > 0 || tomlSaved) {
                await (isTestsContext ? getTestConfigVariables() : getConfigVariables());
            }
        } finally {
            setPendingEdits(prev => {
                const next = { ...prev };
                savedKeys.forEach(key => delete next[key]);
                return next;
            });
            if (errors.length > 0) {
                setSaveFailure([...errors, ...warnings].join('\n'));
                setSaveError(errors.join('\n'));
            } else {
                // A value written with a warning is saved all the same; the warning shows beside the confirmation.
                if (warnings.length > 0) {
                    setErrorMessage(warnings.join('\n'));
                }
                if (writtenCount > 0) {
                    showSavedConfirmation();
                }
            }
            setIsSaving(false);
            isSavingRef.current = false;
        }
        return errors.length === 0;
    };

    const handleUnsavedSave = async () => {
        const navigation = pendingNavigation;
        if (await savePendingEdits()) {
            setPendingNavigation(null);
            navigation?.run(false);
        }
    };

    const handleUnsavedCancel = () => {
        pendingNavigation?.cancel?.();
        setPendingNavigation(null);
        setEnvironmentSelectorKey(key => key + 1);
    };

    // Leaving discards the edits; running or debugging without saving keeps them for later.
    const handleUnsavedDiscard = () => {
        const navigation = pendingNavigation;
        const keepEdits = navigation?.action === 'run' || navigation?.action === 'debug';
        if (!keepEdits) {
            discardPendingEdits();
        }
        setPendingNavigation(null);
        navigation?.run(keepEdits);
    };

    // Opens the prompt for `navigation`. A prompt already open gives way: its action is cancelled.
    const askAboutUnsavedEdits = (navigation: PendingNavigation) => {
        pendingNavigationRef.current?.cancel?.();
        setSaveError('');
        setPendingNavigation(navigation);
    };

    // Tells the extension whether leaving, running or debugging would lose edits, so it asks before doing so.
    useEffect(() => {
        rpcClient.getVisualizerRpcClient().setUnsavedChanges({ hasUnsavedChanges: hasUnsavedWork });
    }, [hasUnsavedWork]);

    useEffect(() => {
        // Answers the extension when it is about to navigate away, run or debug.
        let answerPending: ((response: ConfirmUnsavedChangesResponse) => void) | undefined;
        const removeHandler = rpcClient.onConfirmUnsavedChanges(({ action }) => new Promise((resolve) => {
            if (!hasUnsavedWorkRef.current) {
                resolve({ proceed: true, hasUnsavedChanges: false });
                return;
            }
            // One prompt at a time, as the extension's guard does: the open one is answered first, and this
            // action does nothing.
            if (pendingNavigationRef.current) {
                resolve({ proceed: false, hasUnsavedChanges: true });
                return;
            }
            const answer = (response: ConfirmUnsavedChangesResponse) => {
                answerPending = undefined;
                resolve(response);
            };
            answerPending = answer;
            askAboutUnsavedEdits({
                action,
                run: (stillUnsaved) => answer({ proceed: true, hasUnsavedChanges: stillUnsaved }),
                cancel: () => answer({ proceed: false, hasUnsavedChanges: true }),
            });
        }));
        return () => {
            removeHandler();
            // Gone mid-question, so are the edits: the action may go ahead.
            answerPending?.({ proceed: true, hasUnsavedChanges: false });
            rpcClient.getVisualizerRpcClient().setUnsavedChanges({ hasUnsavedChanges: false });
        };
    }, []);

    const resolveNextSelectedModule = (
        categories: CategoryWithModules[],
        currentSelection: PackageModuleState,
        initialLoad: boolean = false
    ): PackageModuleState => {
        if (categories.length === 0) {
            return null;
        }

        const currentCategory = categories.find(category => category.name === currentSelection?.category);
        const currentModuleExists = !!currentCategory?.modules.includes(currentSelection?.module ?? '');
        const currentCategoryLevelSelection = currentSelection?.module === '' && !!currentCategory;

        if (currentSelection && (currentModuleExists || currentCategoryLevelSelection)) {
            return {
                category: currentSelection.category,
                module: currentSelection.module
            };
        }

        const firstCategoryWithModule = categories.find(category => category.modules.length > 0);
        const firstCategory = firstCategoryWithModule ?? categories[0];
        const fallbackModule = firstCategory.modules[0] ?? '';

        if (!currentSelection || initialLoad) {
            return {
                category: firstCategory.name,
                module: fallbackModule
            };
        }

        return {
            category: firstCategory.name,
            module: fallbackModule
        };
    };

    const handleEnvironmentChange = (value: string) => {
        if ((value === Environment.Test) === isTestsContext) {
            return;
        }
        runAfterUnsavedCheck(() => switchEnvironment(value));
    };

    const switchEnvironment = (value: string) => {
        if (value === Environment.Test) {
            setIsTestsContext(true);
            getTestConfigVariables();
        } else {
            setIsTestsContext(false);
            if (categoriesWithModules.length > 0) {
                const firstCat = categoriesWithModules[0];
                setSelectedModule({ category: firstCat.name, module: firstCat.modules[0] });
            }
        }
    };

    const handleOpenConfigFile = () => {
        runAfterUnsavedCheck(openConfigFile);
    };

    const openConfigFile = () => {
        let filePath: string;
        if (isTestsContext && props.testsConfigTomlPath) {
            // Pass the tests/ directory (strip the trailing "/Config.toml")
            filePath = props.testsConfigTomlPath.substring(0, props.testsConfigTomlPath.lastIndexOf('/'));
        } else {
            // openConfigToml expects a directory; projectPath is the project root
            filePath = props.projectPath;
        }
        rpcClient.getBIDiagramRpcClient().OpenConfigTomlRequest({ filePath });
    }

    const handleAddConfigVariableFormOpen = () => {
        setAddConfigVariableFormOpen(true);
    };

    const handleFormClose = () => {
        setAddConfigVariableFormOpen(false);
    };

    // A rename keys the variable's pending edit by its new name, so the edit still shows and is saved. The form
    // closes either way, so its error shows in the title bar, as a save's does.
    const handleVariableEdited = (category: string, module: string, variable: ConfigVariable, savedName?: string, outcome?: EditOutcome) => {
        const oldName = variableName(variable);
        if (savedName && savedName !== oldName) {
            const oldKey = pendingEditKey(category, module, oldName);
            const newKey = pendingEditKey(category, module, savedName);
            setPendingEdits(prev => {
                if (!prev[oldKey]) {
                    return prev;
                }
                const next = { ...prev, [newKey]: { ...prev[oldKey], name: savedName } };
                delete next[oldKey];
                return next;
            });
            // Its record error moves with it, or the reload would drop it as belonging to a variable that is gone
            setRecordErrors(prev => {
                if (!(oldKey in prev)) {
                    return prev;
                }
                const next = { ...prev, [newKey]: prev[oldKey] };
                delete next[oldKey];
                return next;
            });
        }
        if (outcome?.unsavedTomlPaths?.length) {
            setUnsavedTomlPaths(prev => [...new Set([...prev, ...outcome.unsavedTomlPaths])]);
        }
        void handleFormSubmit().then(() => {
            // After the reload, which sets the language server's own error
            if (outcome?.error) {
                setErrorMessage(outcome.error);
            }
        });
    };

    const handleFormSubmit = async () => {
        if (isTestsContext) {
            await getTestConfigVariables();
        } else {
            await getConfigVariables();
        }
    }

    const handleOnDeleteConfigVariable = async (index: number) => {
        if (!selectedModule) return;

        const activeVariables = isTestsContext ? testConfigVariables : configVariables;
        const activeFiltered = isTestsContext ? filteredTestConfigVariables : filteredConfigVariables;
        const variables = searchValue ?
            activeFiltered[selectedModule.category]?.[selectedModule.module] :
            activeVariables[selectedModule.category]?.[selectedModule.module];

        const variable = variables?.[index];
        if (!variable) return;
        const { category, module } = selectedModule;

        rpcClient
            .getBIDiagramRpcClient()
            .deleteConfigVariableV2({
                configFilePath: props.fileName,
                configVariable: variable,
                packageName: selectedModule.category,
                moduleName: selectedModule.module
            })
            .then((response) => {
                // A failed delete settles with no edits
                if (hasTextEdits(response)) {
                    console.log("Successfully deleted configurable variable");
                    // Its unsaved value goes with it; until then it stays, so a failed delete loses nothing.
                    handleValueChange(category, module, variable, undefined, '');
                } else {
                    console.error(">>> Error updating source code", response);
                }
            })
            .finally(() => {
                if (isTestsContext) {
                    getTestConfigVariables();
                } else {
                    getConfigVariables();
                }
            });
    };

    const getConfigVariables = async (initialLoad: boolean = false) => {

        let data: ConfigVariablesState = {};
        let errorMsg: string = '';

        try {
            const variables = await rpcClient
                .getBIDiagramRpcClient()
                .getConfigVariablesV2({
                    projectPath: ''
                });
            const raw = (variables as any).configVariables as ConfigVariablesState;
            errorMsg = (variables as any).errorMsg;
            if (!raw && errorMsg) {
                // A failed reload (e.g. a project the language server cannot load): the last variables stay, as below
                setErrorMessage(errorMsg);
                setIsLoading(false);
                return;
            }
            // Exclude variables that have 'isTestConfig' in codedata.data — those belong to Tests only.
            // Modules and categories are always preserved even if all variables are filtered out,
            // so submodules appear in both Application and Test environments.
            const filtered: ConfigVariablesState = {};
            Object.keys(raw || {}).forEach(category => {
                const filteredModules: { [module: string]: ConfigVariable[] } = {};
                Object.keys(raw[category]).forEach(module => {
                    filteredModules[module] = raw[category][module].filter(
                        variable => !('isTestConfig' in (variable.codedata?.data || {}))
                    );
                });
                filtered[category] = filteredModules;
            });
            data = filtered;
        } catch (error) {
            // A rejected/hung langclient call (e.g. LS not yet ready) must not
            // leave isLoading stuck true forever — that hides the whole view,
            // including the title, with no visible error.
            console.error(">>> Error fetching config variables", error);
            // The last variables stay, as in getTestConfigVariables: an empty set would read as every variable
            // deleted, and Save would drop their pending edits without writing them.
            setErrorMessage(RELOAD_ERROR);
            setIsLoading(false);
            return;
        }

        setConfigVariables(data);
        setErrorMessage(errorMsg);

        // Always refresh available categories/modules after fetching latest data.
        const extractedCategories = Object.keys(data).map(category => ({
            name: category,
            modules: Object.keys(data[category])
        }));
        setCategoriesWithModules(extractedCategories);

        // Preserve currently selected tab when still available after updates.
        // This is important for imported libraries where selection is category-level ("").
        const currentSelection = selectedModuleRef.current;
        setSelectedModule(resolveNextSelectedModule(extractedCategories, currentSelection, initialLoad));
        setIsLoading(false);
    };

    const getTestConfigVariables = async () => {
        setIsLoading(true);
        try {
            const variables = await rpcClient
                .getBIDiagramRpcClient()
                .getConfigVariablesV2({
                    projectPath: ''
                });
            const data = (variables as any).configVariables as ConfigVariablesState;
            const errorMsg = (variables as any).errorMsg;
            if (!data && errorMsg) {
                // A failed reload: the last variables stay, as in getConfigVariables
                setErrorMessage(errorMsg);
                return;
            }
            setTestConfigVariables(data || {});
            const categories = Object.keys(data || {}).map(category => ({
                name: category,
                modules: Object.keys(data[category])
            }));
            setTestCategoriesWithModules(categories);
            const currentSelection = selectedModuleRef.current;
            setSelectedModule(resolveNextSelectedModule(categories, currentSelection));
        } catch (error) {
            // As in getConfigVariables: a failed reload must not leave the view hidden behind the loader,
            // nor fail a save whose values were written.
            console.error(">>> Error fetching test config variables", error);
            setErrorMessage(RELOAD_ERROR);
        } finally {
            setIsLoading(false);
        }
    };

    const isTestsIntegrationModule = isTestsContext && selectedModule?.category === integrationCategory.current;
    const isTestsImportedLib = isTestsContext && selectedModule?.category && selectedModule.category !== integrationCategory.current;

    const categoryDisplay = !isTestsContext
        ? (selectedModule?.category === integrationCategory.current ? projectDisplayName : selectedModule?.category)
        : isTestsIntegrationModule ? `Tests : ${projectDisplayName}`
            : isTestsImportedLib ? `Tests : ${selectedModule?.category}`
                : 'Tests';

    const title = selectedModule?.module
        ? `${categoryDisplay} : ${selectedModule.module}`
        : categoryDisplay;

    let renderVariables: ConfigVariablesState = isTestsContext ? testConfigVariables : configVariables;
    if (searchValue) {
        renderVariables = isTestsContext ? filteredTestConfigVariables : filteredConfigVariables;
    }

    const activeCategories = isTestsContext
        ? (searchValue ? filteredTestCategoriesWithModules : testCategoriesWithModules)
        : (searchValue ? filteredCategoriesWithModules : categoriesWithModules);

    const renderWarningCount = (count: number, id?: string) => count > 0 && (
        <div style={{ display: 'flex', alignItems: 'center' }}>
            <Codicon name="warning"
                sx={{
                    marginLeft: 5,
                    fontSize: '0.8em',
                    color: 'var(--vscode-editorWarning-foreground)'
                }}
            />
            <span
                id={id}
                style={{
                    marginLeft: 3,
                    color: 'var(--vscode-editorWarning-foreground)',
                    fontSize: '0.85em'
                }}>
                {count}
            </span>
        </div>
    );

    const libraryRowId = (category: string, module: string) => module === "" ? category : `${category}-${module}`; // "" is the library node itself

    const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

    const renderImportedLibrary = (category: CategoryWithModules) => {
        const isSelected = (module: string) =>
            selectedModule?.category === category.name && selectedModule?.module === module;
        const submodules = category.modules.filter(module => module !== "");
        const hasDefaultModule = category.modules.includes("");
        const allModules = Object.keys((isTestsContext ? testConfigVariables : configVariables)[category.name] ?? {});
        const isFlat = allModules.length === 1; // a single-module library is a flat row bound to it, even mid-search
        const rowModule = isFlat ? allModules[0] : hasDefaultModule ? "" : submodules[0];
        const label = (name: string, module: string, isCurrent: boolean, warningCount: number, warningId?: string) => (
            <div
                style={{ display: 'flex', height: '22px', alignItems: 'center', minWidth: 0 }}
                onClick={(e) => {
                    e.stopPropagation(); // select only; the chevron expands and collapses
                    handleModuleSelect(category.name, module);
                }}
            >
                <Typography variant="body3" sx={{ ...ellipsis, fontWeight: isCurrent ? 'bold' : 'normal' }}>
                    {name}
                </Typography>
                {renderWarningCount(warningCount, warningId)}
            </div>
        );
        const isLibraryRowCurrent = isSelected(rowModule) && (isFlat || hasDefaultModule); // else the child is marked
        const libraryLabel = label(category.name, rowModule, selectedModule?.category === category.name, // bold even when collapsed
            categoryWarningCount(category.name), `${category.name}-warning-count`);

        if (isFlat) {
            return (
                <TreeViewItem
                    key={category.name}
                    id={libraryRowId(category.name, rowModule)}
                    sx={{
                        ...ellipsis,
                        backgroundColor: 'transparent',
                        paddingLeft: '35px',
                        height: '25px',
                        border: isLibraryRowCurrent ? '1px solid var(--vscode-focusBorder)' : 'none',
                        boxSizing: 'border-box'
                    }}
                >
                    {libraryLabel}
                </TreeViewItem>
            );
        }

        return (
            <TreeView
                key={`${category.name}-${!!searchValue}`} // remount on search start/end: TreeView reads expandByDefault at mount
                id={category.name}
                expandByDefault={!!searchValue || selectedModule?.category === category.name} // shows matches and the selection
                sx={{
                    paddingLeft: '16px', // 16px + chevron (14px) + gap (5px) lines up with the flat rows' 35px
                    '& > div:first-of-type > div': { paddingTop: 0 } // drop the toolkit's 3px so the label sits as in flat rows
                }}
                treeViewElementSX={{
                    ...ellipsis,
                    cursor: 'pointer',
                    height: '25px', // same row height as the flat rows
                    boxSizing: 'border-box',
                    border: isLibraryRowCurrent ? '1px solid var(--vscode-focusBorder)' : 'none'
                }}
                content={libraryLabel}
            >
                {submodules.map((moduleName) => (
                    <TreeViewItem
                        key={libraryRowId(category.name, moduleName)}
                        id={libraryRowId(category.name, moduleName)}
                        sx={{
                            ...ellipsis,
                            backgroundColor: 'transparent',
                            paddingLeft: '35px',
                            height: '25px',
                            border: isSelected(moduleName) ? '1px solid var(--vscode-focusBorder)' : 'none'
                        }}
                    >
                        {label(moduleName, moduleName, isSelected(moduleName), moduleWarningCount(category.name, moduleName))}
                    </TreeViewItem>
                ))}
            </TreeView>
        );
    };

    return (
        <View>
            <TopNavigationBar projectPath={props.projectPath} />
            <TitleBar title="Configurable Variables" subtitle="View and manage configurable variables" hideUndoRedo={true} actions={
                <div style={{ display: "flex", gap: '8px', alignItems: 'center' }}>
                    {titleError &&
                        <Tooltip content={titleError}>
                            <Codicon name="error"
                                sx={{
                                    marginLeft: 5,
                                    color: 'var(--vscode-editorError-foreground)'
                                }}
                                iconSx={{
                                    fontSize: '16px'
                                }}
                            />
                        </Tooltip>
                    }
                    <Button appearance="secondary" onClick={handleOpenConfigFile}>
                        <Icon sx={{ marginRight: 5, paddingTop: '2px' }} name="editIcon" />Edit {isTestsContext ? 'tests/Config.toml' : 'Config.toml'}
                    </Button>
                    {props.testsConfigTomlPath && (
                        <Dropdown
                            key={environmentSelectorKey}
                            id="environment-selector"
                            items={environmentOptions}
                            value={isTestsContext ? Environment.Test : Environment.Application}
                            onValueChange={handleEnvironmentChange}
                            sx={{ width: 120 }}
                        />
                    )}
                    {/* In the title bar, so no search or module selection can hide it; it saves the edits of every module.
                        The reason it is off is on a wrapper, as a disabled button may not show its own tooltip. */}
                    <span title={saveBlockedReason} data-testid="save-changes-reason">
                        <Button
                            id="save-changes-btn"
                            data-testid="save-changes-btn"
                            appearance="primary"
                            onClick={() => { void savePendingEdits(); }}
                            disabled={isSaving || (!hasPendingEdits && !hasUnsavedToml) || hasInvalidEdits || isBuildingValue}
                        >
                            {/* Laid out like the Edit Config.toml button beside it: icon, then text, straight in the button. */}
                            {isSaving
                                ? <Typography variant="progress">Saving...</Typography>
                                : justSaved
                                    ? <><Codicon name="check" sx={SAVE_BUTTON_ICON_SX} />Saved</>
                                    : <><Codicon name="save" sx={SAVE_BUTTON_ICON_SX} />Save Changes</>}
                        </Button>
                    </span>
                    {/* Announces the result to screen readers, which do not see the label change. */}
                    <span
                        role="status"
                        aria-live="polite"
                        data-testid="save-status"
                        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}
                    >
                        {justSaved ? 'Changes saved' : ''}
                    </span>
                </div>
            } />
            {isAddConfigVariableFormOpen && <Overlay data-testid="config-overlay" />}
            {pendingNavigation && (
                <UnsavedChangesModal
                    action={pendingNavigation.action}
                    isSaving={isSaving}
                    canSave={!hasInvalidEdits && !isBuildingValue}
                    errorMessage={saveError}
                    onSave={handleUnsavedSave}
                    onDiscard={handleUnsavedDiscard}
                    onCancel={handleUnsavedCancel}
                />
            )}
            <ViewContent padding>
                <div style={{ height: 'calc(100vh - 220px)' }}>
                    {/* Search bar and filters */}
                    <SearchContainer>
                        <TextField
                            sx={SearchStyle}
                            placeholder="Search Configurables"
                            value={searchValue}
                            onTextChange={handleSearch}
                            icon={{
                                iconComponent: searchIcon,
                                position: 'start',
                            }}
                        />
                    </SearchContainer>
                    <div style={{ width: "auto" }}>
                        {isLoading && <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "calc(100vh - 220px)" }}><RelativeLoader message="Loading configurable variables..." /></div>}
                        {!isLoading && <SplitView defaultWidths={[20, 80]}>
                            {/* Left side tree view */}
                            <div id={`package-treeview`} style={{ padding: "10px 0 50px 0" }}>
                                {/* Display integration category first */}
                                {activeCategories
                                    .filter(category => category.name === integrationCategory.current)
                                    .map((category) => (
                                        <TreeView
                                            key={category.name}
                                            rootTreeView
                                            id={category.name}
                                            expandByDefault={true}
                                            onSelect={() => {
                                                if (category.modules.length > 0) {
                                                    handleModuleSelect(category.name, category.modules[0]);
                                                }
                                            }}
                                            treeViewElementSX={{
                                                border: selectedModule?.category === category.name && selectedModule?.module === ""
                                                    ? '1px solid var(--vscode-focusBorder)'
                                                    : 'none'
                                            }}
                                            content={
                                                <div
                                                    title={projectDisplayName}
                                                    style={{
                                                        display: 'flex',
                                                        height: '22px',
                                                        alignItems: 'center',
                                                        minWidth: 0,
                                                    }}>
                                                    <Typography
                                                        variant="body3"
                                                        sx={{
                                                            ...ellipsis,
                                                            fontWeight: selectedModule?.category === category.name && selectedModule?.module === ""
                                                                ? 'bold' : 'normal'
                                                        }}
                                                    >
                                                        {projectDisplayName}
                                                    </Typography>
                                                    {renderWarningCount(categoryWarningCount(category.name), "integration-warning-count")}
                                                </div>
                                            }
                                        >
                                            {category.modules.filter(moduleName => moduleName !== "").map((moduleName) => (
                                                <TreeViewItem
                                                    key={`${category.name}-${moduleName}`}
                                                    id={`${category.name}-${moduleName}`}
                                                    sx={{
                                                        backgroundColor: 'transparent',
                                                        paddingLeft: '35px',
                                                        height: '25px',
                                                        border: selectedModule?.category === category.name && selectedModule?.module === moduleName
                                                            ? '1px solid var(--vscode-focusBorder)'
                                                            : 'none'
                                                    }}
                                                    selectedId={`${category.name}-${moduleName}`}
                                                >
                                                    <div
                                                        style={{ display: 'flex', height: '20px', alignItems: 'center' }}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleModuleSelect(category.name, moduleName);
                                                        }}
                                                    >
                                                        <Typography
                                                            variant="body3"
                                                            sx={{
                                                                fontWeight: selectedModule?.category === category.name && selectedModule?.module === moduleName
                                                                    ? 'bold' : 'normal'
                                                            }}
                                                        >
                                                            {moduleName}
                                                        </Typography>
                                                        {renderWarningCount(moduleWarningCount(category.name, moduleName))}
                                                    </div>
                                                </TreeViewItem>
                                            ))}
                                        </TreeView>
                                    ))}

                                {/* Group all other categories under "Imported libraries" */}
                                {activeCategories
                                    .filter(category => category.name !== integrationCategory.current).length > 0 && (
                                        <TreeView
                                            rootTreeView
                                            id="imported-libraries"
                                            expandByDefault={true}
                                            selectedId={selectedModule && libraryRowId(selectedModule.category, selectedModule.module)} // keeps the selection's library expanded
                                            content={
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        height: '22px',
                                                        alignItems: 'center',
                                                    }}>
                                                    <Typography
                                                        variant="body3"
                                                        sx={{
                                                            fontWeight: 'normal'
                                                        }}
                                                    >
                                                        Imported libraries
                                                    </Typography>
                                                </div>
                                            }
                                        >
                                            {/* Map all non-integration categories */}
                                            {activeCategories
                                                .filter(category => category.name !== integrationCategory.current)
                                                .map(renderImportedLibrary)}
                                        </TreeView>
                                    )}
                            </div>
                            {/* Right side view */}
                            <div style={{ height: '100%' }}>
                                <>
                                    {!renderVariables ?
                                        <ErrorBanner errorMsg={"Error fetching config variables"} />
                                        : searchValue && activeCategories.length === 0 ?
                                            <EmptyReadmeContainer>
                                                <Icon
                                                    name="searchIcon"
                                                    sx={{
                                                        fontSize: '3em',
                                                        color: 'var(--vscode-descriptionForeground)',
                                                        marginBottom: '10px'
                                                    }} />
                                                <Description variant="body2">
                                                    No configurable variables found matching "{searchValue}" in any module
                                                </Description>
                                                <Button appearance="secondary" onClick={() => setSearchValue('')}>
                                                    Clear Search
                                                </Button>
                                            </EmptyReadmeContainer>
                                            : <>
                                                <div
                                                    id="TitleDiv"
                                                    style={{
                                                        position: "sticky", top: 0, color: "var(--vscode-editor-foreground)",
                                                        backgroundColor: "var(--vscode-editor-background)"
                                                    }}>
                                                    <TitleContent>
                                                        <Typography
                                                            variant="h2"
                                                            sx={{
                                                                padding: "0px 0 0 20px",
                                                                margin: "10px 0px",
                                                                color: "var(--vscode-foreground)"
                                                            }}>
                                                            {title}
                                                        </Typography>
                                                        {/* Only show Add Config button at the top when the module has configurations */}
                                                        {selectedModule &&
                                                            renderVariables[selectedModule?.category]?.[selectedModule?.module]?.length > 0 &&
                                                            (selectedModule.category === integrationCategory.current) && (
                                                                <Button
                                                                    sx={{ display: 'flex', justifySelf: 'flex-end' }}
                                                                    appearance="primary"
                                                                    onClick={handleAddConfigVariableFormOpen}
                                                                    disabled={isSaving}
                                                                >
                                                                    <Codicon name="add" sx={{ marginRight: 5 }} />Add Config
                                                                </Button>
                                                            )}
                                                    </TitleContent>
                                                    <TitleBoxShadow />
                                                </div>
                                                <Container>
                                                    {selectedModule && (
                                                        <>
                                                            {/* Check if the selected module exists in the variables */}
                                                            {renderVariables[selectedModule?.category] &&
                                                                renderVariables[selectedModule?.category][selectedModule?.module] && (
                                                                    <div key={`${selectedModule?.category}-${selectedModule?.module}`}>
                                                                        {renderVariables[selectedModule?.category][selectedModule?.module].length > 0 ? (
                                                                            /* Variables under this selected module */
                                                                            renderVariables[selectedModule?.category][selectedModule?.module].map((variable, index) => (
                                                                                <ConfigurableItem
                                                                                    key={pendingEditKey(selectedModule.category, selectedModule.module, variableName(variable))}
                                                                                    variable={variable}
                                                                                    integrationCategory={integrationCategory.current}
                                                                                    packageName={selectedModule.category}
                                                                                    moduleName={selectedModule.module}
                                                                                    index={index}
                                                                                    fileName={props.fileName}
                                                                                    isTestsContext={isTestsContext}
                                                                                    pendingValue={pendingEdits[pendingEditKey(selectedModule.category, selectedModule.module, variableName(variable))]?.value}
                                                                                    isSaving={isSaving}
                                                                                    resetToken={resetToken}
                                                                                    onValueChange={(changed, value, error, isText) =>
                                                                                        handleValueChange(selectedModule.category, selectedModule.module, changed, value, error, isText)}
                                                                                    onBusyChange={(changed, busy) =>
                                                                                        handleBusyChange(selectedModule.category, selectedModule.module, changed, busy)}
                                                                                    onRecordErrorChange={(changed, error, token) =>
                                                                                        handleRecordErrorChange(selectedModule.category, selectedModule.module, changed, error, token)}
                                                                                    recordError={recordErrors[pendingEditKey(selectedModule.category, selectedModule.module, variableName(variable))]}
                                                                                    onDeleteConfigVariable={handleOnDeleteConfigVariable}
                                                                                    onFormSubmit={(savedName, outcome) =>
                                                                                        handleVariableEdited(selectedModule.category, selectedModule.module, variable, savedName, outcome)}
                                                                                />
                                                                            ))
                                                                        ) : (
                                                                            // No variables in this module (not search related)
                                                                            <EmptyReadmeContainer>
                                                                                <Description variant="body2">
                                                                                    No configurable variables found in this module
                                                                                </Description>
                                                                                {selectedModule.category === integrationCategory.current && (
                                                                                    <Button
                                                                                        appearance="primary"
                                                                                        onClick={handleAddConfigVariableFormOpen}>
                                                                                        <Codicon name="add" sx={{ marginRight: 5 }} />
                                                                                        Add Config
                                                                                    </Button>
                                                                                )}
                                                                            </EmptyReadmeContainer>
                                                                        )}
                                                                    </div>
                                                                )
                                                            }
                                                        </>
                                                    )}
                                                    {isAddConfigVariableFormOpen && selectedModule &&
                                                        <AddForm
                                                            isOpen={isAddConfigVariableFormOpen}
                                                            onClose={handleFormClose}
                                                            onSubmit={handleFormSubmit}
                                                            title={`Add Configurable Variable`}
                                                            filename={props.fileName}
                                                            packageName={selectedModule.category}
                                                            moduleName={selectedModule.module}
                                                        />
                                                    }
                                                </Container >
                                            </>
                                    }
                                </>
                            </div>
                        </SplitView>}
                    </div>
                </div>
            </ViewContent>
        </View>
    );
}

export default ViewConfigurableVariables;

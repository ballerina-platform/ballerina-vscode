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
import { ConfigVariable, isSamePath } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Button, Codicon, Dropdown, ErrorBanner, Icon, SplitView, TextField, Tooltip, TreeView, TreeViewItem, Typography, View, ViewContent } from "@wso2/ui-toolkit";
import { AddForm } from "../AddConfigurableVariables";
import { TopNavigationBar } from "../../../../components/TopNavigationBar";
import { TitleBar } from "../../../../components/TitleBar";
import ConfigurableItem from "../ConfigurableItem";
import { RelativeLoader } from "../../../../components/RelativeLoader";
import { useProductTerms } from "../../ProjectForm/useProductTerms";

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

// Every row keeps a border, so selecting one changes only its outline colour and never shifts its content.
const rowOutline = (selected: boolean) => ({
    border: `1px solid ${selected ? 'var(--vscode-focusBorder)' : 'transparent'}`,
    borderRadius: '4px',
    boxSizing: 'border-box' as const,
});

export interface ConfigProps {
    projectPath: string;
    fileName: string;
    testsConfigTomlPath?: string;
    org: string;
    addNew?: boolean;
    initialModuleIdentifier?: string;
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
    const terms = useProductTerms();
    const [configVariables, setConfigVariables] = useState<ConfigVariablesState>({});
    const [errorMessage, setErrorMessage] = useState<string>('');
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

    useEffect(() => {
        if (props.initialModuleIdentifier) {
            setSelectedModule({ category: props.initialModuleIdentifier, module: '' });
        }
    }, []);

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
        return rpcClient.onProjectContentUpdated(() => {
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

    const handleModuleSelect = (category: string, module: string) => {
        setSelectedModule({ category, module });
    };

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

    const handleFormSubmit = async () => {
        if (isTestsContext) {
            getTestConfigVariables();
        } else {
            getConfigVariables();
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

        rpcClient
            .getBIDiagramRpcClient()
            .deleteConfigVariableV2({
                configFilePath: props.fileName,
                configVariable: variable,
                packageName: selectedModule.category,
                moduleName: selectedModule.module
            })
            .then((response) => {
                if (response.textEdits) {
                    console.log("Successfully deleted configurable variable");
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
        const variables = await rpcClient
            .getBIDiagramRpcClient()
            .getConfigVariablesV2({
                projectPath: ''
            });
        const data = (variables as any).configVariables as ConfigVariablesState;
        setTestConfigVariables(data || {});
        const categories = Object.keys(data || {}).map(category => ({
            name: category,
            modules: Object.keys(data[category])
        }));
        setTestCategoriesWithModules(categories);
        const currentSelection = selectedModuleRef.current;
        setSelectedModule(resolveNextSelectedModule(categories, currentSelection));
        setIsLoading(false);
    };

    const updateErrorMessage = (message: string) => {
        setErrorMessage(message);
    };

    const isTestsIntegrationModule = isTestsContext && selectedModule?.category === integrationCategory.current;
    const isTestsImportedLib = isTestsContext && selectedModule?.category && selectedModule.category !== integrationCategory.current;

    const integrationName = projectDisplayName || terms.integrationLabel;
    const categoryDisplay = !isTestsContext
        ? (selectedModule?.category === integrationCategory.current ? integrationName : selectedModule?.category)
        : isTestsIntegrationModule ? `Tests : ${integrationName}`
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
                        ...rowOutline(isLibraryRowCurrent)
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
                    ...rowOutline(isLibraryRowCurrent)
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
                            ...rowOutline(isSelected(moduleName))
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
                    {errorMessage &&
                        <Tooltip content={errorMessage}>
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
                            id="environment-selector"
                            items={environmentOptions}
                            value={isTestsContext ? Environment.Test : Environment.Application}
                            onValueChange={handleEnvironmentChange}
                            sx={{ width: 120 }}
                        />
                    )}
                </div>
            } />
            {isAddConfigVariableFormOpen && <Overlay data-testid="config-overlay" />}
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
                                            sx={{ '& > div:first-of-type > div': { paddingTop: 0 } }}
                                            treeViewElementSX={{
                                                height: '25px',
                                                ...rowOutline(selectedModule?.category === category.name && selectedModule?.module === "")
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
                                                        {integrationName}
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
                                                        ...rowOutline(selectedModule?.category === category.name && selectedModule?.module === moduleName)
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
                                                                                    key={`${selectedModule.category}-${selectedModule.module}-${index}`}
                                                                                    variable={variable}
                                                                                    integrationCategory={integrationCategory.current}
                                                                                    packageName={selectedModule.category}
                                                                                    moduleName={selectedModule.module}
                                                                                    index={index}
                                                                                    fileName={props.fileName}
                                                                                    isTestsContext={isTestsContext}
                                                                                    onDeleteConfigVariable={handleOnDeleteConfigVariable}
                                                                                    onFormSubmit={handleFormSubmit}
                                                                                    updateErrorMessage={updateErrorMessage}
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

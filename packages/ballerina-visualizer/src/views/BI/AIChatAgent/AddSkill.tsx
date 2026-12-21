/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import styled from "@emotion/styled";
import { AgentSkillData, AgentSkillFolder, FlowNode, InspectAgentSkillFolderResponse, NodePosition } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Button, CheckBox, Codicon, DirectorySelector, ErrorBanner, ThemeColors, Typography } from "@wso2/ui-toolkit";
import { useEffect, useMemo, useRef, useState } from "react";
import { Container, Description } from "./AddTool";
import { agentFilePath, addSkillsToAgent } from "./agentSkillsActions";
import { agentNameOf, agentSkillsOf } from "./agentSkillsEdit";
import { TypeBadge } from "../AgentDefinitionEditor/styles";

/** The title of the panel the agent's + Skill button opens. */
export const ADD_SKILL_TITLE = "Import Skills";

const Form = styled.div`
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
`;

const Actions = styled.div`
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 8px;
`;

const Hint = styled.div`
    font-size: 12px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    line-height: 1.5;
    overflow-wrap: anywhere;
`;

const Code = styled.code`
    font-family: var(--vscode-editor-font-family);
    font-size: 12px;
    overflow-wrap: anywhere;
`;

const FolderList = styled.div`
    display: flex;
    flex-direction: column;
    border: 1px solid ${ThemeColors.OUTLINE_VARIANT};
    border-radius: 4px;
    min-width: 0;
`;

const FolderRow = styled.div<{ disabled?: boolean }>`
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 8px 10px;
    min-width: 0;
    opacity: ${({ disabled }: { disabled?: boolean }) => (disabled ? 0.6 : 1)};
    & + & {
        border-top: 1px solid ${ThemeColors.OUTLINE_VARIANT};
    }
`;

const FolderText = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    min-width: 0;
`;

const FolderName = styled.div`
    font-size: 13px;
    color: ${ThemeColors.ON_SURFACE};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const FolderTitle = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
`;

const FolderDescription = styled.div`
    font-size: 12px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
`;

const Issue = styled.div<{ error?: boolean }>`
    display: flex;
    gap: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: ${({ error }: { error?: boolean }) =>
        error ? "var(--vscode-errorForeground)" : "var(--vscode-editorWarning-foreground)"};
    overflow-wrap: anywhere;
`;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The reason the agent would skip a folder whose skill name it already has. */
export const duplicateSkillNameMessage = (name: string): string =>
    `A skill named ${name} is already added; the agent would skip this one`;

/**
 * The message for skills that were copied into the integration but couldn't be added to the agent: their folders are
 * there, so importing them again from those folders adds them without copying.
 */
export const partialSkillWriteMessage = (dirs: string[], error: unknown): string =>
    `The skill folder${dirs.length === 1 ? " was" : "s were"} copied to ${dirs.join(", ")}, but couldn't be added to the `
    + `agent: ${errorText(error)}. Import ${dirs.length === 1 ? "it" : "them"} again from there to add ${dirs.length === 1 ? "it" : "them"}.`;

/** The message for the skills that weren't imported, by name, with the reason for each. */
export const failedImportsMessage = (failed: { name: string; error: string }[]): string =>
    failed.map(({ name, error }) => `${name} wasn't imported: ${error}.`).join(" ");

interface SkillFormProps {
    agentNode: FlowNode;
    /**
     * The name the agent's skills folder is made from, resources/<package>/<agentName>/skills/; the agent's variable by
     * default. An agent built in a class's init (self.agent) uses the class's name.
     */
    agentName?: string;
    // `added` are the entries now in the agent's source, which the canvas draws until its model has them. `keepOpen`
    // is set when other skills failed: the panel stays open on the error while the saved ones are drawn.
    onSave(position?: NodePosition, added?: AgentSkillData[], keepOpen?: boolean): void;
    // Entries saved to the agent's source that its model doesn't have yet: they show as already added.
    pending?: AgentSkillData[];
}

/** The agent's package file and name, which every skill RPC needs. */
function useAgentPackage(agentNode: FlowNode, agentName?: string) {
    const { rpcClient } = useRpcContext();
    const [filePath, setFilePath] = useState<string>();
    const [error, setError] = useState<string>();
    useEffect(() => {
        agentFilePath(agentNode, rpcClient).then(setFilePath, (e) => setError(errorText(e)));
    }, [agentNode, rpcClient]);
    return { rpcClient, filePath, agentName: agentName ?? agentNameOf(agentNode), error };
}

const skillsDir = (agentName: string) => `resources/<package>/${agentName}/skills/`;

/** Reads a folder the user picked, and keeps what it found until another folder is picked. */
function useInspectedFolder(filePath: string | undefined, agentName: string) {
    const { rpcClient } = useRpcContext();
    const [folder, setFolder] = useState<string>("");
    const [inspected, setInspected] = useState<InspectAgentSkillFolderResponse>();
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!filePath || !folder) {
            setInspected(undefined);
            return;
        }
        let current = true;
        setLoading(true);
        rpcClient.getAIAgentRpcClient().inspectAgentSkillFolder({ filePath, path: folder, agentName })
            .then((response) => current && setInspected(response))
            .catch((e) => current && setInspected({ folders: [], error: errorText(e) }))
            .finally(() => current && setLoading(false));
        return () => { current = false; };
    }, [agentName, filePath, folder, rpcClient]);

    const pick = async (title: string) => {
        if (!filePath) {
            return;
        }
        const picked = await rpcClient.getAIAgentRpcClient().pickAgentSkillFolder({ filePath, title, agentName });
        if (picked.path) {
            setFolder(picked.path);
        }
    };
    return { folder, setFolder, inspected, loading, pick };
}

const hasError = (folder: AgentSkillFolder) => folder.issues.some((issue) => issue.severity === "error");

function SkillFolderRow(props: {
    folder: AgentSkillFolder; checked: boolean; onChange(checked: boolean): void; added?: boolean; conflict?: string;
}) {
    const { folder, checked, onChange, added, conflict } = props;
    const blocked = hasError(folder) || added || !!conflict;
    // A skill the agent already has is shown ticked, with an Added badge: it is on the agent, so it can't be ticked off.
    return (
        <FolderRow disabled={blocked && !added} data-testid={`skill-folder-${folder.name}`} data-added={added ? "true" : undefined}>
            <CheckBox label="" checked={added || (checked && !blocked)} disabled={blocked} onChange={onChange} />
            <FolderText>
                <FolderTitle>
                    <FolderName title={folder.dir}>{folder.name}</FolderName>
                    {added && <TypeBadge data-testid={`skill-folder-added-${folder.name}`}>Added</TypeBadge>}
                </FolderTitle>
                {folder.description && <FolderDescription title={folder.description}>{folder.description}</FolderDescription>}
                {folder.resources.length > 0 && (
                    <Hint>{folder.resources.length} file{folder.resources.length === 1 ? "" : "s"} in references/ and assets/</Hint>
                )}
                {conflict && (
                    <Issue error>
                        <Codicon name="error" />
                        <span>{conflict}</span>
                    </Issue>
                )}
                {folder.issues.map((issue) => (
                    <Issue key={issue.message} error={issue.severity === "error"}>
                        <Codicon name={issue.severity === "error" ? "error" : "warning"} />
                        <span>{issue.message}</span>
                    </Issue>
                ))}
            </FolderText>
        </FolderRow>
    );
}

/** The names of the skills the agent loads now: its folders' names, as the language server reads them, and its inline skills'. */
export const agentSkillNames = (skills: AgentSkillData[], folderNames: string[]): Set<string> =>
    new Set([...folderNames, ...skills.filter((skill) => skill.kind === "INLINE_SKILL" && skill.name).map((skill) => skill.name)]);

function useAgentSkillNames(agentNode: FlowNode, filePath: string | undefined, agentName: string): Set<string> {
    const { rpcClient } = useRpcContext();
    const [names, setNames] = useState<Set<string>>(() => new Set());
    useEffect(() => {
        const skills = agentSkillsOf(agentNode) || [];
        if (!filePath || skills.length === 0) {
            setNames(new Set());
            return;
        }
        let current = true;
        rpcClient.getAIAgentRpcClient().resolveAgentSkills({ filePath, agentName, skills })
            .then((resolved) => current && setNames(agentSkillNames(
                skills, (resolved.skills || []).flatMap((skill) => skill.folders.map((folder) => folder.name)))))
            // Without the names, a duplicate shows when the agent runs, as it would for a skill added in code.
            .catch(() => current && setNames(agentSkillNames(skills, [])));
        return () => { current = false; };
    }, [agentNode, agentName, filePath, rpcClient]);
    return names;
}

const PICK_TITLE = "Select a skill folder, or a folder of skills, to import";

/**
 * The panel the agent's + Skill button opens. The user picks a folder with Browse (or types its path); it can be one
 * skill or a folder of skills, and every skill in it is listed with what would stop the agent loading it. The ticked skills are copied to
 * the agent's skills folder under resources/, so they are packaged with it, and added to the agent one entry each.
 */
export function ImportSkillForm({ agentNode, agentName: agentNameProp, onSave, pending = [] }: SkillFormProps) {
    const { rpcClient, filePath, agentName, error: packageError } = useAgentPackage(agentNode, agentNameProp);
    const { folder, setFolder, inspected, loading, pick } = useInspectedFolder(filePath, agentName);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    // Skills this panel imported and added when others failed; they show as added until the panel closes.
    const [imported, setImported] = useState<Set<string>>(new Set());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string>();

    // Folders the agent already loads, by the path its entries name; they show as added rather than offered again.
    // Keyed by the pending paths, not the array, which hosts build on every render: a new array would reset the ticks.
    const pendingPaths = pending.map((skill) => skill.path).filter(Boolean).join("\n");
    const addedPaths = useMemo(() => new Set([...(agentSkillsOf(agentNode) || []).map((skill) => skill.path),
        ...pendingPaths.split("\n")].filter(Boolean)), [agentNode, pendingPaths]);
    const isAdded = (f: AgentSkillFolder) =>
        imported.has(f.dir) || (f.resourcePath && addedPaths.has(f.resourcePath)) || addedPaths.has(f.dir);
    const usedNames = useAgentSkillNames(agentNode, filePath, agentName);
    const folders = useMemo(() => inspected?.folders || [], [inspected]);
    // The agent loads one skill per name and skips the rest, so a folder whose name the agent (or a folder before it
    // here) already has can't be added.
    const conflicts = useMemo(() => {
        const seen = new Set(usedNames);
        const result = new Map<string, string>();
        for (const f of folders) {
            if (isAdded(f) || hasError(f)) {
                continue;
            }
            if (seen.has(f.name)) {
                result.set(f.dir, duplicateSkillNameMessage(f.name));
            } else {
                seen.add(f.name);
            }
        }
        return result;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [folders, usedNames, addedPaths, imported]);
    const selectable = folders.filter((f) => !hasError(f) && !isAdded(f) && !conflicts.has(f.dir));

    useEffect(() => {
        // Everything that can be imported starts ticked; the user unticks what the agent shouldn't have.
        setSelected(new Set(selectable.map((f) => f.dir)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inspected, conflicts]);

    const chosen = selectable.filter((f) => selected.has(f.dir));
    const pickError = inspected?.error
        || (inspected && folders.length === 0 ? "No skills here. Pick a folder with a SKILL.md, or one whose sub-folders have one." : undefined);
    const canImport = !!filePath && chosen.length > 0 && !saving;
    // Set at once, so a second click before the re-render that disables the button doesn't import twice.
    const submitting = useRef(false);

    const importSkills = async () => {
        if (!canImport || submitting.current) {
            return;
        }
        submitting.current = true;
        setSaving(true);
        setError(undefined);
        const aiAgent = rpcClient.getAIAgentRpcClient();
        const copied: { from: AgentSkillFolder; entry: AgentSkillData; dir: string }[] = [];
        const failed: { name: string; error: string }[] = [];
        // One at a time: each copy checks the skills folder, so two can't race for one folder name.
        for (const f of chosen) {
            try {
                const result = await aiAgent.importAgentSkill({ filePath, agentName, sourceDir: f.dir });
                if (result.error || !result.entry?.path) {
                    failed.push({ name: f.name, error: result.error || "The skill was not imported" });
                } else {
                    copied.push({ from: f, entry: result.entry, dir: result.folder?.dir ?? result.entry.path });
                }
            } catch (e) {
                failed.push({ name: f.name, error: errorText(e) });
            }
        }
        const added = copied.map((c) => c.entry);
        let position: NodePosition | undefined;
        if (added.length > 0) {
            try {
                position = await addSkillsToAgent(agentNode, added, rpcClient);
            } catch (e) {
                setError([partialSkillWriteMessage(copied.map((c) => c.dir), e), failedImportsMessage(failed)]
                    .filter(Boolean).join(" "));
                setSaving(false);
                submitting.current = false;
                return;
            }
        }
        if (failed.length === 0) {
            onSave(position, added);
            return;
        }
        // Keep the panel open on what went wrong; what was imported shows as added, and the agent draws it now.
        setImported((prev) => new Set([...prev, ...copied.map((c) => c.from.dir)]));
        setError(failedImportsMessage(failed));
        if (added.length > 0) {
            onSave(position, added, true);
        }
        setSaving(false);
        submitting.current = false;
    };

    const toggle = (dir: string, checked: boolean) => setSelected((prev) => {
        const next = new Set(prev);
        if (checked) {
            next.add(dir);
        } else {
            next.delete(dir);
        }
        return next;
    });

    return (
        <Container>
            <Form>
                <Description style={{ marginBottom: 0 }}>
                    Copies the skills you tick to <Code>{skillsDir(agentName)}</Code>, so they are packaged and
                    deployed with the agent. Hidden files and folders, such as .git and .env, are not copied.
                </Description>
                <DirectorySelector
                    id="import-skill-folder"
                    label="Folder"
                    required
                    placeholder="A skill folder, or a folder of skills"
                    selectedPath={folder}
                    onSelect={() => void pick(PICK_TITLE)}
                    onChange={setFolder}
                    errorMsg={pickError}
                />
                {loading && <Typography variant="progress">Reading the folder...</Typography>}
                {folders.length > 0 && (
                    <FolderList>
                        {/* What can still be imported first; skills the agent already has last. */}
                        {[...folders].sort((a, b) => Number(!!isAdded(a)) - Number(!!isAdded(b))).map((f) => (
                            <SkillFolderRow key={f.dir} folder={f} added={!!isAdded(f)} conflict={conflicts.get(f.dir)}
                                checked={selected.has(f.dir)} onChange={(checked) => toggle(f.dir, checked)} />
                        ))}
                    </FolderList>
                )}
                {(packageError || error) && <ErrorBanner errorMsg={packageError || error} />}
                <Actions>
                    <Button appearance="primary" disabled={!canImport} onClick={importSkills} data-testid="import-skill">
                        {saving ? <Typography variant="progress">Importing...</Typography>
                            : chosen.length > 1 ? `Import ${chosen.length} Skills` : "Import Skill"}
                    </Button>
                </Actions>
            </Form>
        </Container>
    );
}

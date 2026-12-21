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

/**
 * Agent Skills on disk: SKILL.md folders an `ai:Agent` loads through its `skills` field. Pure Node (fs and yaml), so
 * it is tested without VS Code. Not the skills of an A2A agent card.
 *
 * The checks mirror the ai module's loader: a missing or broken SKILL.md, or an empty name or description, makes the
 * agent skip the skill (an error); a name that breaks the Agent Skills naming rules, a name that differs from its
 * folder, or a long description still loads (a warning).
 */

import * as fs from "fs";
import * as path from "path";
import { parse as parseYaml } from "yaml";
import {
    AgentSkillData,
    AgentSkillFolder,
    AgentSkillIssue,
    AgentSkillPackageInfo,
    AgentSkillWriteResponse,
    ImportAgentSkillRequest,
    InspectAgentSkillFolderRequest,
    InspectAgentSkillFolderResponse,
    ResolveAgentSkillsRequest,
    ResolveAgentSkillsResponse,
    ResolvedAgentSkill,
    MAX_SKILL_DESCRIPTION_LENGTH,
    MAX_SKILL_NAME_LENGTH,
    SKILL_NAME_PATTERN,
} from "@wso2/ballerina-core";

// The skill name rules are shared with the designer's forms (ballerina-core).
export { MAX_SKILL_DESCRIPTION_LENGTH, MAX_SKILL_NAME_LENGTH };

export const SKILL_FILE_NAME = "SKILL.md";
export const RESOURCES_DIR = "resources";
export const SKILLS_DIR = "skills";
const RESOURCE_DIRS = ["references", "assets"];
/** A SKILL.md larger than this is reported rather than read: the folder may be anything the user picked. */
export const MAX_SKILL_MD_BYTES = 1024 * 1024;
/** Import copies at most this much, so picking a large folder by mistake copies nothing. */
export const MAX_IMPORT_FILES = 500;
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
// Ballerina package names: letters, digits, underscores and dots (bal new enforces the same).
const PACKAGE_NAME_PATTERN = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;
// What may name a folder after an agent, once the identifier's quote and escapes are taken off.
const AGENT_FOLDER_PATTERN = /^[\p{L}\p{N}_-]+$/u;

/**
 * Whether `child` is `parent` or inside it. Both are resolved first; no file system access. On Windows, another drive
 * is never inside, and case doesn't matter. `p` is the path flavour, so both are tested on any machine.
 */
export function isInside(parent: string, child: string, p: path.PlatformPath = path): boolean {
    const relative = p.relative(p.resolve(parent), p.resolve(child));
    return relative === "" || (relative !== ".." && !relative.startsWith(`..${p.sep}`) && !p.isAbsolute(relative));
}

/** The real path of `target`, or of its nearest existing ancestor joined with the rest, so links are followed. */
function realPathOf(target: string): string {
    const missing: string[] = [];
    let current = path.resolve(target);
    for (;;) {
        try {
            return path.join(fs.realpathSync(current), ...missing.reverse());
        } catch {
            const parent = path.dirname(current);
            if (parent === current) {
                return path.resolve(target);
            }
            missing.push(path.basename(current));
            current = parent;
        }
    }
}

/**
 * The folder name for an agent's skills: its identifier without the leading quote or escapes, as long as that is a
 * plain name. Anything that could name another folder (separators, dots, control characters) is refused.
 */
export function agentFolderName(agentName: string): string | undefined {
    const name = agentName.trim().replace(/^'/, "").replace(/\\(.)/gu, "$1");
    return AGENT_FOLDER_PATTERN.test(name) ? name : undefined;
}

/** The folder new and imported skills of an agent go in, made absolute and checked to be inside resources/. */
export function agentSkillsDir(pkg: AgentSkillPackageInfo, agentName: string): { dir?: string; error?: string } {
    const agentFolder = agentFolderName(agentName);
    if (!agentFolder) {
        return { error: `The agent name '${agentName}' can't be used as a folder name` };
    }
    if (!PACKAGE_NAME_PATTERN.test(pkg.packageName)) {
        return { error: `The package name '${pkg.packageName}' in Ballerina.toml can't be used as a folder name` };
    }
    const resources = path.join(pkg.packagePath, RESOURCES_DIR);
    const dir = path.join(resources, pkg.packageName, agentFolder, SKILLS_DIR);
    // A linked resources/ (or a linked folder below it) must not lead out of the package.
    if (!isInside(resources, dir) || !isInside(realPathOf(pkg.packagePath), realPathOf(dir))) {
        return { error: "The agent's skills folder would be outside this package's resources folder" };
    }
    return { dir };
}

/**
 * The folder a skill folder picker starts in: the agent's skills folder under resources/, or the nearest of its parents
 * that exists, down to the package itself. A name that can't be a folder starts in resources/ (or the package).
 */
export function skillPickerStartDir(pkg: AgentSkillPackageInfo, agentName?: string): string {
    const resources = path.join(pkg.packagePath, RESOURCES_DIR);
    let dir = (agentName && agentSkillsDir(pkg, agentName).dir) || resources;
    while (isInside(pkg.packagePath, dir) && !isDirectory(dir)) {
        dir = path.dirname(dir);
    }
    return isInside(pkg.packagePath, dir) ? dir : pkg.packagePath;
}

function isDirectory(dir: string): boolean {
    try {
        return fs.statSync(dir).isDirectory();
    } catch {
        return false;
    }
}

/** The Ballerina package a file belongs to: the nearest folder with a Ballerina.toml, and its package name. */
export function findPackage(filePath: string): AgentSkillPackageInfo | undefined {
    let dir = path.resolve(filePath);
    if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) {
        dir = path.dirname(dir);
    }
    for (;;) {
        const toml = path.join(dir, "Ballerina.toml");
        if (fs.existsSync(toml)) {
            const name = packageNameOf(fs.readFileSync(toml, "utf8"));
            return name ? { packagePath: dir, packageName: name } : undefined;
        }
        const parent = path.dirname(dir);
        if (parent === dir) {
            return undefined;
        }
        dir = parent;
    }
}

/** The `name` of the `[package]` table of a Ballerina.toml. */
export function packageNameOf(toml: string): string | undefined {
    let inPackage = false;
    for (const line of toml.split(/\r?\n/)) {
        const table = line.match(/^\s*\[([^\]]+)\]\s*(#.*)?$/);
        if (table) {
            inPackage = table[1].trim() === "package";
            continue;
        }
        const name = inPackage && line.match(/^\s*name\s*=\s*"([^"]+)"/);
        if (name) {
            return name[1];
        }
    }
    return undefined;
}

/** The folder new and imported skills of an agent go in: resources/<package>/<agent>/skills. */
export function agentSkillsResourcePath(pkg: AgentSkillPackageInfo, agentName: string): string {
    return `${pkg.packageName}/${agentFolderName(agentName) ?? agentName}/${SKILLS_DIR}`;
}

/** The path of `dir` relative to the package's resources/ folder, with "/", when it is inside it. */
export function toResourcePath(pkg: AgentSkillPackageInfo, dir: string, p: path.PlatformPath = path): string | undefined {
    const resources = p.join(pkg.packagePath, RESOURCES_DIR);
    if (!isInside(resources, dir, p)) {
        return undefined;
    }
    const relative = p.relative(resources, p.resolve(dir));
    return relative ? relative.split(p.sep).join("/") : undefined;
}

/**
 * Why a packaged skill path may not be the agent's own: the resources/ folders of a program and its dependencies
 * share one namespace, so a path outside resources/<package>/ can be replaced by a dependency's.
 */
export function layoutWarning(pkg: AgentSkillPackageInfo, resourcePath: string): string | undefined {
    // A dependency packages its skills under its own name, so only a path outside this package's can clash. Paths
    // under it, such as a folder shared by several agents (<pkg>/shared/faq), are this package's own.
    const normalized = resourcePath.replace(/^\/+|\/+$/g, "");
    if (normalized === pkg.packageName || normalized.startsWith(`${pkg.packageName}/`)) {
        return undefined;
    }
    return `Packaged skills of this integration belong under resources/${pkg.packageName}/. ` +
        `A skill at resources/${normalized} can be replaced by a skill at the same path in a dependency.`;
}

type Frontmatter = { name?: unknown; description?: unknown };

/** Splits a SKILL.md into its YAML frontmatter and body, as the ai module does. */
export function parseSkillMd(content: string): { frontmatter?: Frontmatter; body: string; error?: string } {
    const lines = content.trim().split(/\r?\n/);
    if (lines[0]?.trim() !== "---") {
        return { body: content, error: "SKILL.md must start with YAML frontmatter between '---' lines" };
    }
    const closing = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
    if (closing < 0) {
        return { body: content, error: "The SKILL.md frontmatter is not closed with a '---' line" };
    }
    let frontmatter: unknown;
    try {
        // The alias limit stops a "billion laughs" frontmatter from expanding without bound.
        frontmatter = parseYaml(lines.slice(1, closing).join("\n"), { maxAliasCount: 100, uniqueKeys: true });
    } catch (error) {
        return { body: content, error: `The SKILL.md frontmatter is not valid YAML: ${(error as Error).message}` };
    }
    if (!frontmatter || typeof frontmatter !== "object" || Array.isArray(frontmatter)) {
        return { body: content, error: "The SKILL.md frontmatter must be a YAML mapping" };
    }
    // Only the two fields the agent reads, taken as own properties, so keys such as __proto__ never reach an object.
    const own = (key: string) => (Object.prototype.hasOwnProperty.call(frontmatter, key)
        ? (frontmatter as Record<string, unknown>)[key] : undefined);
    return { frontmatter: { name: own("name"), description: own("description") }, body: lines.slice(closing + 1).join("\n").trim() };
}

/** Problems with a skill's name and description, as errors (skipped) and warnings (loaded). */
export function checkSkillMetadata(name: unknown, description: unknown, dirName?: string): AgentSkillIssue[] {
    const issues: AgentSkillIssue[] = [];
    if (typeof name !== "string" || typeof description !== "string") {
        issues.push({ severity: "error", message: "'name' and 'description' in the SKILL.md frontmatter must be text" });
        return issues;
    }
    if (!name.trim()) {
        issues.push({ severity: "error", message: "The skill has no 'name'" });
    }
    if (!description.trim()) {
        issues.push({ severity: "error", message: "The skill has no 'description', which the agent uses to pick it" });
    }
    if (name.trim() && (name.length > MAX_SKILL_NAME_LENGTH || !SKILL_NAME_PATTERN.test(name))) {
        issues.push({
            severity: "warning",
            message: `Use 1-${MAX_SKILL_NAME_LENGTH} lowercase letters, digits or single hyphens for the name`,
        });
    }
    if (name.trim() && dirName !== undefined && dirName !== name) {
        issues.push({ severity: "warning", message: `The name '${name}' differs from its folder '${dirName}'` });
    }
    if (description.length > MAX_SKILL_DESCRIPTION_LENGTH) {
        issues.push({
            severity: "warning",
            message: `The description is longer than ${MAX_SKILL_DESCRIPTION_LENGTH} characters`,
        });
    }
    return issues;
}

export function isSkillFolder(dir: string): boolean {
    return fs.existsSync(path.join(dir, SKILL_FILE_NAME));
}

/** Reads a skill folder (one with a SKILL.md). */
export function readSkillFolder(dir: string, pkg?: AgentSkillPackageInfo): AgentSkillFolder {
    const absolute = path.resolve(dir);
    const skillMdPath = path.join(absolute, SKILL_FILE_NAME);
    const dirName = path.basename(absolute);
    const folder: AgentSkillFolder = {
        dir: absolute,
        skillMdPath,
        name: dirName,
        description: "",
        resources: listResources(absolute),
        issues: [],
        resourcePath: pkg ? toResourcePath(pkg, absolute) : undefined,
    };
    let content: string;
    try {
        const size = fs.statSync(skillMdPath).size;
        if (size > MAX_SKILL_MD_BYTES) {
            folder.issues.push({ severity: "error", message: `SKILL.md is ${Math.ceil(size / 1024)} KB; skills over 1 MB are not read` });
            return folder;
        }
        content = fs.readFileSync(skillMdPath, "utf8");
    } catch (error) {
        folder.issues.push({ severity: "error", message: `Can't read SKILL.md: ${(error as Error).message}` });
        return folder;
    }
    const { frontmatter, error } = parseSkillMd(content);
    if (error || !frontmatter) {
        folder.issues.push({ severity: "error", message: error });
        return folder;
    }
    if (typeof frontmatter.name === "string" && frontmatter.name.trim()) {
        folder.name = frontmatter.name;
    }
    if (typeof frontmatter.description === "string") {
        folder.description = frontmatter.description;
    }
    folder.issues.push(...checkSkillMetadata(frontmatter.name ?? "", frontmatter.description ?? "", dirName));
    return folder;
}

/** Files directly in references/ and assets/, which the agent can read; the same list the ai module builds. */
function listResources(dir: string): string[] {
    const resources: string[] = [];
    for (const resourceDir of RESOURCE_DIRS) {
        const full = path.join(dir, resourceDir);
        if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
            continue;
        }
        for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
            if (entry.isFile()) {
                resources.push(`${resourceDir}/${entry.name}`);
            }
        }
    }
    return resources.sort();
}

/** The skill folders a path loads: itself when it has a SKILL.md, or its sub-folders that have one. */
export function readSkillFolders(dir: string, pkg?: AgentSkillPackageInfo): { isSkill: boolean; folders: AgentSkillFolder[] } {
    if (isSkillFolder(dir)) {
        return { isSkill: true, folders: [readSkillFolder(dir, pkg)] };
    }
    const folders = fs.readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && isSkillFolder(path.join(dir, entry.name)))
        .map((entry) => path.join(dir, entry.name))
        .sort()
        .map((sub) => readSkillFolder(sub, pkg));
    return { isSkill: false, folders };
}

/** The folder an entry loads from, made absolute; none for an inline skill or a path that isn't a literal. */
export function entryDir(pkg: AgentSkillPackageInfo, entry: AgentSkillData): string | undefined {
    if (!entry.path) {
        return undefined;
    }
    if (entry.kind === "PACKAGED_SKILL_SOURCE") {
        return path.join(pkg.packagePath, RESOURCES_DIR, ...entry.path.replace(/^\/+/, "").split("/"));
    }
    if (entry.kind === "LOCAL_SKILL_SOURCE") {
        return path.resolve(pkg.packagePath, entry.path);
    }
    return undefined;
}

export function resolveAgentSkills(request: ResolveAgentSkillsRequest): ResolveAgentSkillsResponse {
    const pkg = findPackage(request.filePath);
    if (!pkg) {
        return { skills: [], error: "This agent is not in a Ballerina package" };
    }
    const skills = request.skills.map((entry): ResolvedAgentSkill => {
        const packaged = entry.kind === "PACKAGED_SKILL_SOURCE";
        const resolved: ResolvedAgentSkill = { entry, folders: [], packaged };
        if (packaged && entry.path) {
            resolved.layoutWarning = layoutWarning(pkg, entry.path);
        }
        const dir = entryDir(pkg, entry);
        if (!dir) {
            return resolved;
        }
        if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
            resolved.issue = {
                severity: "error",
                message: packaged
                    ? `resources/${entry.path} does not exist in this package`
                    : `${entry.path} does not exist`,
            };
            return resolved;
        }
        resolved.folders = readSkillFolders(dir, pkg).folders;
        if (resolved.folders.length === 0) {
            resolved.issue = { severity: "warning", message: "This folder has no SKILL.md, and no sub-folder has one" };
        }
        return resolved;
    });
    // The agent loads skills in list order and skips a name it already has: say so on the one it skips.
    flagDuplicateNames(skills.flatMap((skill) => skill.folders));
    return { package: pkg, skills };
}

/**
 * The folder a removed entry loaded, when it is still inside the package's resources/ and so still packaged with the
 * integration: a skill folder or a folder of skills, never resources/ itself or a folder a link leads out of.
 */
export function packagedLeftover(pkg: AgentSkillPackageInfo, entry: AgentSkillData): string | undefined {
    const dir = entryDir(pkg, entry);
    const resources = path.join(pkg.packagePath, RESOURCES_DIR);
    if (!dir || !toResourcePath(pkg, dir) || !isDirectory(dir)) {
        return undefined;
    }
    if (!isInside(realPathOf(resources), realPathOf(dir)) || realPathOf(dir) === realPathOf(resources)) {
        return undefined;
    }
    return path.resolve(dir);
}

/** A string written in Ballerina code: a literal, or a template with its static text before the first `${`. */
interface WrittenString {
    text: string;
    /** A template with an interpolation, whose full value can't be known. */
    interpolated: boolean;
    /** Whether the template's static text has a path separator, so it may build a path. */
    pathLike?: boolean;
}

/**
 * The strings in Ballerina source, skipping comments: `"..."` literals, and the static start of `` `...` `` templates.
 * Escapes are kept as written, which is enough to compare paths.
 */
export function writtenStrings(source: string): WrittenString[] {
    const strings: WrittenString[] = [];
    let i = 0;
    while (i < source.length) {
        const ch = source[i];
        if (ch === "/" && source[i + 1] === "/") {
            const end = source.indexOf("\n", i);
            i = end < 0 ? source.length : end;
        } else if (ch === "\"" || ch === "`") {
            let j = i + 1;
            let interpolation = -1;
            while (j < source.length && source[j] !== ch && !(ch === "\"" && source[j] === "\n")) {
                if (source[j] === "\\") {
                    j++;
                } else if (ch === "`" && source[j] === "$" && source[j + 1] === "{" && interpolation < 0) {
                    interpolation = j;
                }
                j++;
            }
            const body = source.slice(i + 1, Math.min(j, source.length));
            strings.push(interpolation < 0
                ? { text: body, interpolated: false }
                : {
                    text: source.slice(i + 1, interpolation),
                    interpolated: true,
                    pathLike: /[\\/]/.test(body.replace(/\$\{[^}]*\}/g, "")),
                });
            i = j + 1;
        } else {
            i++;
        }
    }
    return strings;
}

/**
 * The folders under resources/ a path written in code may name (`<pkg>/a/skills/x`), "" for resources/ itself:
 * a packaged path, `resources/...`, `./resources/...` or an absolute path into resources/. A path with a leading slash
 * may be either an absolute path or a packaged one (the agent reads `/<pkg>/a` as `<pkg>/a`), so it names both.
 */
function writtenResourcePaths(pkg: AgentSkillPackageInfo, written: string): string[] {
    const text = written.trim().replace(/\\\\/g, "/");
    const paths: string[] = [];
    if (path.isAbsolute(text)) {
        const resources = path.join(pkg.packagePath, RESOURCES_DIR);
        const inResources = path.resolve(text) === path.resolve(resources) ? "" : toResourcePath(pkg, text);
        if (inResources !== undefined) {
            paths.push(inResources);
        }
    }
    const relative = text.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
    if (relative === RESOURCES_DIR || relative.startsWith(`${RESOURCES_DIR}/`)) {
        paths.push(relative.slice(RESOURCES_DIR.length).replace(/^\/+|\/+$/g, ""));
    } else if (relative) {
        paths.push(relative.replace(/\/+$/g, ""));
    }
    return paths;
}

/** Whether two folders under resources/ are the same, or one is inside the other: removing either touches both. */
const overlaps = (a: string, b: string): boolean =>
    a === "" || b === "" || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

/**
 * `resourcePath:` and `path:` values that aren't a string literal, a template (whose start is checked with the other
 * strings), nor a name given a string literal somewhere in the package: code that builds a skill path
 * (`base + "/leave"`, `getDir()`, a configurable), which can't be known without running it.
 */
function hasUnknownSkillPath(sources: string[]): boolean {
    const code = sources.join("\n");
    const literalNames = new Set(Array.from(code.matchAll(/\b([A-Za-z_][\w]*)\s*=\s*"/g), (match) => match[1]));
    return Array.from(code.matchAll(/(?<![\w.])(?:resourcePath|path)\s*:\s*([^,}\n]*)/g)).some((match) => {
        const value = match[1].trim();
        if (/^"(?:[^"\\]|\\.)*"$/.test(value) || /^(?:string\s*)?`/.test(value)) {
            return false;
        }
        const name = /^(?:[A-Za-z_]\w*:)?([A-Za-z_]\w*)$/.exec(value)?.[1];
        return !name || !literalNames.has(name);
    });
}

/**
 * Whether the package's code (`sources`, its .bal files) may still use `dir`, a skill folder in resources/, so it must
 * not be offered for deletion. A string names the folder when it is the folder, a folder above it (a folder of skills,
 * which loads it) or a folder inside it (which deleting it would take away too), however the path is written:
 * `"<pkg>/a/skills/x"`, `"resources/<pkg>/a/skills/x/"`, `"./resources/..."` or absolute. A path code builds, such as
 * a template `` `${base}/skills` `` or `resourcePath: base + "/x"`, can't be known, so it counts as using the folder.
 */
export function skillFolderStillUsed(pkg: AgentSkillPackageInfo, dir: string, sources: string[]): boolean {
    const resourcePath = toResourcePath(pkg, dir);
    if (!resourcePath) {
        return true;
    }
    if (hasUnknownSkillPath(sources)) {
        return true;
    }
    return sources.some((source) => writtenStrings(source).some(({ text, interpolated, pathLike }) => {
        if (interpolated) {
            // Only a template that may build a path: its static start may be any folder whose name begins with it.
            if (!pathLike) {
                return false;
            }
            // A template that starts with an interpolation (`${base}/skills`) may build any path.
            if (text.trim().replace(/^(\.\/)+/, "").replace(/^\/+/, "") === "") {
                return true;
            }
            return writtenResourcePaths(pkg, text).some((start) =>
                start === "" || resourcePath.startsWith(start) || start.startsWith(resourcePath));
        }
        if (!text.trim()) {
            return false;
        }
        return writtenResourcePaths(pkg, text).some((written) => overlaps(written, resourcePath));
    }));
}

/**
 * Whether the agent's source no longer holds the removed entry. Spacing is ignored, since the edit that removes it can
 * reflow the rest of the list. A missing source or entry counts as removed.
 */
export function entryRemovedFrom(source: string | undefined, entry: string | undefined): boolean {
    if (source === undefined || !entry?.trim()) {
        return true;
    }
    const flat = (text: string) => text.replace(/\s+/g, "");
    return !flat(source).includes(flat(entry));
}

/**
 * Waits until `read()` no longer holds `entry`, for at most `timeoutMs`. Remove reports success once its edit is sent,
 * before the file is written: checking the package's sources at once would still find the entry, and so the folder in
 * use. Resolves whether or not the entry went, so the caller checks either way.
 */
export async function waitForEntryRemoval(
    read: () => string | undefined, entry: string | undefined, timeoutMs = 5000, pollMs = 100
): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (!entryRemovedFrom(read(), entry)) {
        if (Date.now() >= deadline) {
            return false;
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    return true;
}

const SOURCE_SKIP_DIRS = new Set(["target", "resources", "node_modules"]);

/** The package's .bal files, read through `read` (so unsaved editor text can be preferred over the disk). */
export function packageBalSources(pkg: AgentSkillPackageInfo, read: (file: string) => string | undefined): string[] {
    const sources: string[] = [];
    const walk = (dir: string, depth: number) => {
        if (depth > 6) {
            return;
        }
        let entries: fs.Dirent[];
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory() && !entry.name.startsWith(".") && !SOURCE_SKIP_DIRS.has(entry.name)) {
                walk(full, depth + 1);
            } else if (entry.isFile() && entry.name.endsWith(".bal")) {
                const text = read(full);
                if (text !== undefined) {
                    sources.push(text);
                }
            }
        }
    };
    walk(pkg.packagePath, 0);
    return sources;
}

/**
 * Marks every skill folder whose name an earlier one already has, in the order the agent loads them, since the agent
 * skips it. Returns the folders it was given.
 */
export function flagDuplicateNames(folders: AgentSkillFolder[]): AgentSkillFolder[] {
    const seen = new Map<string, string>();
    for (const folder of folders) {
        const first = seen.get(folder.name);
        if (first === undefined) {
            seen.set(folder.name, folder.dir);
        } else if (first !== folder.dir) {
            folder.issues.push({
                severity: "warning",
                message: `Another skill named '${folder.name}' is loaded first (${first}); the agent skips this one`,
            });
        }
    }
    return folders;
}

export function inspectAgentSkillFolder(request: InspectAgentSkillFolderRequest): InspectAgentSkillFolderResponse {
    const pkg = findPackage(request.filePath);
    if (!pkg) {
        return { folders: [], error: "This agent is not in a Ballerina package" };
    }
    const dir = path.resolve(pkg.packagePath, request.path);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
        return { path: dir, folders: [], error: "Choose an existing folder" };
    }
    const { isSkill, folders } = readSkillFolders(dir, pkg);
    const skillsDir = agentSkillsDir(pkg, request.agentName).dir;
    return {
        path: dir,
        isSkill,
        folders: flagDuplicateNames(folders).map((folder) => withImportProblem(pkg, skillsDir, folder)),
        packaged: toResourcePath(pkg, dir) !== undefined,
        insidePackage: isInside(pkg.packagePath, dir),
    };
}

/** The code entry for a skill folder: packaged when it is in resources/, otherwise read from disk by path. */
export function skillEntryFor(pkg: AgentSkillPackageInfo, dir: string, p: path.PlatformPath = path): AgentSkillData {
    const resourcePath = toResourcePath(pkg, dir, p);
    if (resourcePath) {
        return { kind: "PACKAGED_SKILL_SOURCE", path: resourcePath };
    }
    const relative = p.relative(pkg.packagePath, p.resolve(dir));
    const local = relative && isInside(pkg.packagePath, dir, p)
        ? `./${relative.split(p.sep).join("/")}`
        : p.resolve(dir);
    return { kind: "LOCAL_SKILL_SOURCE", path: local };
}

/**
 * Whether Import leaves a file or folder behind: hidden ones, such as .git, .env or .DS_Store, may hold history or
 * secrets that must not be packaged and deployed with the agent.
 */
export const isSkippedOnImport = (name: string): boolean => name.startsWith(".");

/** Why a folder can't be copied as it is: a link in it, or more than the import limits. Hidden entries don't count. */
export function checkImportSource(source: string): string | undefined {
    let files = 0;
    let bytes = 0;
    const pending = [source];
    while (pending.length > 0) {
        const dir = pending.pop() as string;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (isSkippedOnImport(entry.name)) {
                continue;
            }
            const full = path.join(dir, entry.name);
            const relative = path.relative(source, full).split(path.sep).join("/");
            if (entry.isSymbolicLink()) {
                return `${relative} is a link. Replace it with the file itself, then import again`;
            }
            if (entry.isDirectory()) {
                pending.push(full);
            } else if (entry.isFile()) {
                files += 1;
                bytes += fs.statSync(full).size;
            } else {
                return `${relative} is not a regular file or folder`;
            }
            if (files > MAX_IMPORT_FILES) {
                return `The folder has more than ${MAX_IMPORT_FILES} files. Pick the skill's own folder`;
            }
            if (bytes > MAX_IMPORT_BYTES) {
                return `The folder is larger than ${MAX_IMPORT_BYTES / (1024 * 1024)} MB. Pick the skill's own folder`;
            }
        }
    }
    return undefined;
}

/** The folder name an imported skill gets: its name when that is valid, which is what the agent expects. */
export function importedFolderName(source: string, skillName: string): string | undefined {
    if (SKILL_NAME_PATTERN.test(skillName) && skillName.length <= MAX_SKILL_NAME_LENGTH) {
        return skillName;
    }
    const base = path.basename(source);
    return SKILL_NAME_PATTERN.test(base) && base.length <= MAX_SKILL_NAME_LENGTH ? base : undefined;
}

/**
 * Why Import can't add a skill folder to an agent as it is, or undefined: its name can't be a folder name, it holds
 * the integration or the agent's skills, or the agent's skills folder already has a folder by that name. The Import
 * panel shows this on the skill, so it is never ticked, and importAgentSkill refuses the skill for the same reason.
 */
export function importProblem(pkg: AgentSkillPackageInfo, skillsDir: string, source: string, skillName: string): string | undefined {
    const name = importedFolderName(source, skillName);
    if (!name) {
        return `Neither the skill's name '${skillName}' nor its folder name can be used: ` +
            "use lowercase letters, digits and single hyphens";
    }
    const dir = path.join(skillsDir, name);
    if (path.resolve(dir) === path.resolve(source)) {
        // Already where the agent's skills go: it is added without copying.
        return undefined;
    }
    if (isInside(source, pkg.packagePath) || isInside(source, dir) || isInside(dir, source)) {
        return "Pick the skill's own folder, not one that holds this integration or its skills";
    }
    if (fs.existsSync(dir)) {
        return `A skill folder named ${name} already exists for this agent`;
    }
    return undefined;
}

/** The folder with the reason Import can't add it, as an error, unless it already has one. */
const withImportProblem = (pkg: AgentSkillPackageInfo, skillsDir: string | undefined, folder: AgentSkillFolder): AgentSkillFolder => {
    if (!skillsDir || folder.issues.some((issue) => issue.severity === "error")) {
        return folder;
    }
    const problem = importProblem(pkg, skillsDir, folder.dir, folder.name);
    return problem ? { ...folder, issues: [...folder.issues, { severity: "error", message: problem }] } : folder;
};

export function importAgentSkill(request: ImportAgentSkillRequest): AgentSkillWriteResponse {
    const pkg = findPackage(request.filePath);
    if (!pkg) {
        return { error: "This agent is not in a Ballerina package" };
    }
    const source = path.resolve(request.sourceDir);
    if (!fs.existsSync(source) || !fs.lstatSync(source).isDirectory()) {
        return { error: "Choose a skill folder: one that has a SKILL.md" };
    }
    if (!isSkillFolder(source)) {
        return { error: "Choose a skill folder: one that has a SKILL.md" };
    }
    const folder = readSkillFolder(source);
    const blocking = folder.issues.find((issue) => issue.severity === "error");
    if (blocking) {
        return { error: `The agent can't load this skill: ${blocking.message}` };
    }
    const skillsDir = agentSkillsDir(pkg, request.agentName);
    if (!skillsDir.dir) {
        return { error: skillsDir.error };
    }
    const refused = importProblem(pkg, skillsDir.dir, source, folder.name);
    if (refused) {
        return { error: refused };
    }
    const name = importedFolderName(source, folder.name) as string;
    const dir = path.join(skillsDir.dir, name);
    if (path.resolve(dir) === source) {
        // Already where the agent's skills go: nothing to copy.
        return { entry: skillEntryFor(pkg, dir), folder: readSkillFolder(dir, pkg) };
    }
    const problem = checkImportSource(source);
    if (problem) {
        return { error: problem };
    }
    // Copy beside the destination, then rename, so a failed copy leaves no half-imported skill behind. The copy goes to
    // a folder that doesn't exist yet, inside the staging folder: with errorOnExist, Node 24's cpSync (VS Code 1.148)
    // refuses to copy into a folder that exists, even an empty one.
    fs.mkdirSync(skillsDir.dir, { recursive: true });
    const staging = fs.mkdtempSync(path.join(skillsDir.dir, `.${name}-import-`));
    const copy = path.join(staging, name);
    try {
        fs.cpSync(source, copy, {
            recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false,
            filter: (from) => from === source || !isSkippedOnImport(path.basename(from)),
        });
        // The folder could have changed since it was checked: check the copy, which is what gets packaged.
        const copied = checkImportSource(copy);
        if (copied) {
            throw new Error(copied);
        }
        fs.renameSync(copy, dir);
    } catch (error) {
        return { error: `The skill was not imported: ${(error as Error).message}` };
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
    return { entry: skillEntryFor(pkg, dir), folder: readSkillFolder(dir, pkg) };
}

/** What Open does with a path from the webview: open a SKILL.md, or reveal a folder. Nothing else is opened. */
export function openTarget(target: string, reveal?: boolean): { open?: string; reveal?: string; error?: string } {
    const resolved = path.resolve(target);
    const dir = path.basename(resolved) === SKILL_FILE_NAME ? path.dirname(resolved) : resolved;
    const skillMd = path.join(dir, SKILL_FILE_NAME);
    if (!reveal && fs.existsSync(skillMd) && fs.statSync(skillMd).isFile()) {
        return { open: skillMd };
    }
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return { reveal: dir };
    }
    return { error: `${dir} does not exist` };
}

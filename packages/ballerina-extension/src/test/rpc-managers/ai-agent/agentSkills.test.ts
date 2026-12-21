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

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { AgentSkillData } from "@wso2/ballerina-core";

// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));
import {
    flagDuplicateNames,
    toResourcePath,
    agentFolderName,
    agentSkillsDir,
    agentSkillsResourcePath,
    importedFolderName,
    isInside,
    MAX_IMPORT_FILES,
    MAX_SKILL_MD_BYTES,
    openTarget,
    checkSkillMetadata,
    findPackage,
    importAgentSkill,
    inspectAgentSkillFolder,
    layoutWarning,
    packageNameOf,
    parseSkillMd,
    readSkillFolder,
    resolveAgentSkills,
    skillEntryFor,
    skillPickerStartDir,
    packagedLeftover,
    skillFolderStillUsed,
    entryRemovedFrom,
    waitForEntryRemoval,
    packageBalSources,
} from "../../../rpc-managers/ai-agent/agent-skills";

let root: string;
let pkgDir: string;
let agentFile: string;

const write = (file: string, content: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
};

const skillMd = (name: string, description = "Use it for things.") =>
    `---\nname: ${name}\ndescription: ${description}\n---\n\nDo the thing.\n`;

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-skills-"));
    pkgDir = path.join(root, "hrassistant");
    agentFile = path.join(pkgDir, "agents.bal");
    write(path.join(pkgDir, "Ballerina.toml"), '[package]\norg = "amilasw"\nname = "hrassistant"\nversion = "0.1.0"\n');
    write(agentFile, "");
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("the package an agent belongs to", () => {
    it("is the nearest Ballerina.toml, named by its [package] table", () => {
        write(path.join(pkgDir, "modules", "hr", "hr.bal"), "");
        expect(findPackage(path.join(pkgDir, "modules", "hr", "hr.bal"))).toEqual({ packagePath: pkgDir, packageName: "hrassistant" });
    });

    it("ignores a name outside [package]", () => {
        expect(packageNameOf('[build-options]\nname = "x"\n[package]\nname = "pkg"\n')).toBe("pkg");
        expect(packageNameOf('[[dependency]]\nname = "x"\n')).toBeUndefined();
    });
});

describe("a SKILL.md", () => {
    it.each([
        ["no frontmatter", "# Title"],
        ["an unclosed frontmatter", "---\nname: a\n"],
        ["frontmatter that is not a mapping", "---\n- a\n---\n"],
        ["frontmatter that is not YAML", "---\nname: [\n---\n"],
    ])("with %s can't be loaded", (_case, content) => {
        expect(parseSkillMd(content).error).toBeDefined();
    });
});

describe("skill metadata", () => {
    it.each([
        ["", "d", "error"],
        ["a", " ", "error"],
        [1, "d", "error"],
        ["Leave Policy", "d", "warning"],
        ["leave--policy", "d", "warning"],
        ["a".repeat(65), "d", "warning"],
        ["leave", "d".repeat(1025), "warning"],
    ])("name %j, description %j has an %s", (name, description, severity) => {
        expect(checkSkillMetadata(name, description).map((issue) => issue.severity)).toContain(severity);
    });

    it("warns when the name differs from its folder", () => {
        expect(checkSkillMetadata("a", "d", "b")).toEqual([expect.objectContaining({ severity: "warning" })]);
    });
});

describe("a skill folder", () => {
    it("lists the files directly in references/ and assets/, as the agent does", () => {
        const dir = path.join(root, "leave");
        write(path.join(dir, "SKILL.md"), skillMd("leave"));
        write(path.join(dir, "references", "b.md"), "");
        write(path.join(dir, "references", "a.md"), "");
        write(path.join(dir, "references", "nested", "c.md"), "");
        write(path.join(dir, "assets", "form.json"), "");
        write(path.join(dir, "scripts", "x.sh"), "");
        expect(readSkillFolder(dir).resources).toEqual(["assets/form.json", "references/a.md", "references/b.md"]);
    });
});

describe("the layout of an agent's packaged skills", () => {
    const pkg = { packagePath: "/p", packageName: "hrassistant" };
    it.each([
        ["hrassistant/hrAgent/skills", false],
        ["hrassistant/hrAgent/skills/leave", false],
        ["/hrassistant/hrAgent/skills/leave/", false],
        // Review: a folder shared by several agents of the package is its own, so it can't be replaced.
        ["hrassistant/shared/faq", false],
        ["hrassistant/otherAgent/skills/leave", false],
        ["hrassistant", false],
        ["hrassistantX/leave", true],
        ["otherpkg/hrAgent/skills/leave", true],
        ["skills/leave", true],
    ])("%s warns: %s", (resourcePath, warns) => {
        expect(layoutWarning(pkg, resourcePath) !== undefined).toBe(warns);
    });
});

describe("the code entry for a skill folder", () => {
    it("is packaged inside resources/, a package-relative path inside the package, and absolute outside it", () => {
        const pkg = findPackage(agentFile);
        expect(skillEntryFor(pkg, path.join(pkgDir, "resources", "hrassistant", "a", "skills", "x"))).toEqual({
            kind: "PACKAGED_SKILL_SOURCE",
            path: "hrassistant/a/skills/x",
        });
        expect(skillEntryFor(pkg, path.join(pkgDir, "skills", "x"))).toEqual({ kind: "LOCAL_SKILL_SOURCE", path: "./skills/x" });
        expect(skillEntryFor(pkg, path.join(root, "shared", "x"))).toEqual({ kind: "LOCAL_SKILL_SOURCE", path: path.join(root, "shared", "x") });
    });
});

describe("importing a skill", () => {
    it("copies the folder, references and assets included, into the agent's skills and leaves the source as it was", () => {
        const source = path.join(root, "downloads", "expense-report");
        write(path.join(source, "SKILL.md"), skillMd("expense-report"));
        write(path.join(source, "references", "policy.md"), "rules");
        const imported = importAgentSkill({ filePath: agentFile, agentName: "hrAgent", sourceDir: source });
        expect(imported.entry).toEqual({ kind: "PACKAGED_SKILL_SOURCE", path: "hrassistant/hrAgent/skills/expense-report" });
        expect(imported.folder.resources).toEqual(["references/policy.md"]);
        expect(fs.existsSync(path.join(source, "SKILL.md"))).toBe(true);
    });

    // Review: Import copied hidden files, such as a .git history or a .env with secrets, into resources/.
    it("leaves hidden files and folders behind, wherever they are, and doesn't count them", () => {
        const source = path.join(root, "downloads", "expense-report");
        write(path.join(source, "SKILL.md"), skillMd("expense-report"));
        write(path.join(source, "references", "policy.md"), "rules");
        write(path.join(source, ".env"), "API_KEY=secret");
        write(path.join(source, ".git", "config"), "[core]");
        write(path.join(source, "references", ".DS_Store"), "x");
        for (let i = 0; i <= 500; i++) {
            write(path.join(source, ".git", "objects", `o${i}`), "x");
        }
        fs.symlinkSync(path.join(source, "SKILL.md"), path.join(source, ".git", "HEAD-link"));
        const imported = importAgentSkill({ filePath: agentFile, agentName: "hrAgent", sourceDir: source });
        expect(imported.error).toBeUndefined();
        const dir = path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills", "expense-report");
        const copied: string[] = [];
        const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) =>
            e.isDirectory() ? walk(path.join(d, e.name)) : copied.push(path.relative(dir, path.join(d, e.name)).split(path.sep).join("/")));
        walk(dir);
        expect(copied.sort()).toEqual(["SKILL.md", "references/policy.md"]);
        expect(fs.existsSync(path.join(source, ".env"))).toBe(true);
    });

    it("refuses a folder with no SKILL.md, or one the agent can't load", () => {
        const empty = path.join(root, "empty");
        fs.mkdirSync(empty);
        expect(importAgentSkill({ filePath: agentFile, agentName: "a", sourceDir: empty }).error).toBeDefined();
        const broken = path.join(root, "broken");
        write(path.join(broken, "SKILL.md"), "no frontmatter");
        expect(importAgentSkill({ filePath: agentFile, agentName: "a", sourceDir: broken }).error).toBeDefined();
    });
});

describe("resolving an agent's skills", () => {
    it("reads a folder of skills, flags a missing path and leaves inline skills alone", () => {
        const dir = path.join(pkgDir, "skills");
        write(path.join(dir, "b", "SKILL.md"), skillMd("b"));
        write(path.join(dir, "a", "SKILL.md"), skillMd("a"));
        write(path.join(dir, "notes", "readme.md"), "");
        const resolved = resolveAgentSkills({
            filePath: agentFile,
            agentName: "hrAgent",
            skills: [
                { kind: "LOCAL_SKILL_SOURCE", path: "./skills" },
                { kind: "PACKAGED_SKILL_SOURCE", path: "hrassistant/hrAgent/skills/missing" },
                { kind: "INLINE_SKILL", name: "tone" },
            ],
        });
        expect(resolved.skills.map((skill) => skill.folders.map((folder) => folder.name))).toEqual([["a", "b"], [], []]);
        expect(resolved.skills.map((skill) => skill.packaged)).toEqual([false, true, false]);
        expect(resolved.skills.map((skill) => skill.issue?.severity)).toEqual([undefined, "error", undefined]);
    });
});

describe("inspecting a folder picked for Import", () => {
    it("says whether it is one skill or several, and whether bal build packages it", () => {
        const packaged = path.join(pkgDir, "resources", agentSkillsResourcePath({ packagePath: pkgDir, packageName: "hrassistant" }, "a"));
        write(path.join(packaged, "x", "SKILL.md"), skillMd("x"));
        expect(inspectAgentSkillFolder({ filePath: agentFile, agentName: "a", path: packaged }))
            .toEqual(expect.objectContaining({ isSkill: false, packaged: true, insidePackage: true }));
        expect(inspectAgentSkillFolder({ filePath: agentFile, agentName: "a", path: path.join(packaged, "x") }))
            .toEqual(expect.objectContaining({ isSkill: true, packaged: true }));

        const outside = path.join(root, "shared");
        write(path.join(outside, "SKILL.md"), skillMd("shared"));
        expect(inspectAgentSkillFolder({ filePath: agentFile, agentName: "a", path: outside }))
            .toEqual(expect.objectContaining({ isSkill: true, packaged: false, insidePackage: false }));
    });

    // A skill that Import would refuse used to be ticked, so an import half failed and the saved skills weren't drawn.
    it("marks a skill that Import would refuse as an error, so it is never ticked", () => {
        const skillsDir = path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills");
        write(path.join(skillsDir, "tone", "SKILL.md"), skillMd("tone"));
        write(path.join(root, "pick", "Bad_Name", "SKILL.md"), skillMd("Bad_Name"));
        write(path.join(root, "pick", "tone", "SKILL.md"), skillMd("tone"));
        write(path.join(root, "pick", "fresh", "SKILL.md"), skillMd("fresh"));
        const { folders } = inspectAgentSkillFolder({ filePath: agentFile, agentName: "hrAgent", path: path.join(root, "pick") });
        const errors = Object.fromEntries(folders.map((f) => [path.basename(f.dir),
            f.issues.filter((i) => i.severity === "error").map((i) => i.message)]));
        expect(errors["Bad_Name"]).toContainEqual(expect.stringContaining("Neither the skill's name 'Bad_Name'"));
        expect(errors["tone"]).toEqual(["A skill folder named tone already exists for this agent"]);
        expect(errors["fresh"]).toEqual([]);
        // What it reports is what importAgentSkill refuses.
        for (const name of ["Bad_Name", "tone"]) {
            expect(importAgentSkill({ filePath: agentFile, agentName: "hrAgent", sourceDir: path.join(root, "pick", name) }).error)
                .toBe(errors[name][errors[name].length - 1]);
        }
    });

    it("doesn't mark a skill already in the agent's skills folder, which Import adds without copying", () => {
        const skillsDir = path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills");
        write(path.join(skillsDir, "tone", "SKILL.md"), skillMd("tone"));
        const { folders } = inspectAgentSkillFolder({ filePath: agentFile, agentName: "hrAgent", path: skillsDir });
        expect(folders.map((f) => f.issues.filter((i) => i.severity === "error"))).toEqual([[]]);
    });
});

describe("the folder an agent's skills go in", () => {
    it.each([
        ["hrAgent", "hrAgent"],
        ["'hrAgent", "hrAgent"],
        ["'hr\\-agent", "hr-agent"],
        ["  agent_1  ", "agent_1"],
        ["代理", "代理"],
        // An escaped ordinary letter is that letter: harmless, and what Ballerina means by it.
        ["a\\b", "ab"],
    ])("is named after the agent %j as %j", (agentName, folder) => {
        expect(agentFolderName(agentName)).toBe(folder);
        expect(agentSkillsDir({ packagePath: pkgDir, packageName: "hrassistant" }, agentName).dir)
            .toBe(path.join(pkgDir, "resources", "hrassistant", folder, "skills"));
    });

    const hostile = ["", "'", "..", ".", "../../outside", "a/b", "'..\\/x", "a\u0000b", "a\nb", "/abs", "C:\\x", "a b"];

    it.each(hostile)("refuses the agent name %j, which could name another folder", (agentName) => {
        expect(agentFolderName(agentName)).toBeUndefined();
        expect(agentSkillsDir({ packagePath: pkgDir, packageName: "hrassistant" }, agentName).error).toBeDefined();
    });

    it.each(["..", "../x", "a/b", "a..b", ".a", ""])("refuses the package name %j", (packageName) => {
        expect(agentSkillsDir({ packagePath: pkgDir, packageName }, "hrAgent").error).toBeDefined();
    });

    it.each(hostile)("Import writes nothing outside the package for the agent name %j", (agentName) => {
        const source = path.join(root, "outside", "leave");
        write(path.join(source, "SKILL.md"), skillMd("leave"));
        const before = fs.readdirSync(root).sort();
        expect(importAgentSkill({ filePath: agentFile, agentName, sourceDir: source }).error).toBeDefined();
        expect(fs.readdirSync(root).sort()).toEqual(before);
        expect(fs.existsSync(path.join(pkgDir, "resources"))).toBe(false);
    });

    it("refuses a resources folder that links out of the package", () => {
        const elsewhere = path.join(root, "elsewhere");
        fs.mkdirSync(elsewhere);
        fs.symlinkSync(elsewhere, path.join(pkgDir, "resources"), "dir");
        const source = path.join(root, "outside", "leave");
        write(path.join(source, "SKILL.md"), skillMd("leave"));
        const result = importAgentSkill({ filePath: agentFile, agentName: "hrAgent", sourceDir: source });
        expect(result.error).toMatch(/outside/);
        expect(fs.readdirSync(elsewhere)).toEqual([]);
    });

    it("knows what is inside what", () => {
        expect(isInside("/a/b", "/a/b")).toBe(true);
        expect(isInside("/a/b", "/a/b/c")).toBe(true);
        expect(isInside("/a/b", "/a/bc")).toBe(false);
        expect(isInside("/a/b", "/a/b/../c")).toBe(false);
    });
});

describe("importing a skill safely", () => {
    const source = () => path.join(root, "outside", "leave");
    const importIt = (sourceDir = source()) => importAgentSkill({ filePath: agentFile, agentName: "hrAgent", sourceDir });
    const skillsDir = () => path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills");

    beforeEach(() => write(path.join(source(), "SKILL.md"), skillMd("leave")));

    it("refuses a folder with a link in it, and names the link", () => {
        write(path.join(root, "secret.txt"), "private");
        fs.mkdirSync(path.join(source(), "references"));
        fs.symlinkSync(path.join(root, "secret.txt"), path.join(source(), "references", "key.md"));
        expect(importIt().error).toMatch(/references\/key\.md is a link/);
        expect(fs.existsSync(skillsDir()) && fs.readdirSync(skillsDir()).length).toBeFalsy();
    });

    it("refuses a linked folder too", () => {
        fs.mkdirSync(path.join(root, "docs"));
        fs.symlinkSync(path.join(root, "docs"), path.join(source(), "assets"), "dir");
        expect(importIt().error).toMatch(/assets is a link/);
    });

    it("refuses a folder with more files than a skill needs", () => {
        for (let i = 0; i <= MAX_IMPORT_FILES; i++) {
            write(path.join(source(), "assets", `f${i}.txt`), "x");
        }
        expect(importIt().error).toMatch(/more than 500 files/);
    });

    it("refuses a folder larger than the limit", () => {
        write(path.join(source(), "assets", "big.bin"), "");
        fs.truncateSync(path.join(source(), "assets", "big.bin"), 21 * 1024 * 1024);
        expect(importIt().error).toMatch(/larger than 20 MB/);
    });

    it("refuses the integration itself, or a folder that holds it", () => {
        write(path.join(pkgDir, "SKILL.md"), skillMd("hrassistant"));
        expect(importIt(pkgDir).error).toMatch(/own folder/);
        write(path.join(root, "SKILL.md"), skillMd("root"));
        expect(importIt(root).error).toMatch(/own folder/);
    });

    it("names the copy after the skill, so it matches what the agent expects", () => {
        const odd = path.join(root, "outside", "Leave Policy (v2)");
        write(path.join(odd, "SKILL.md"), skillMd("leave-policy"));
        const result = importIt(odd);
        expect(result.error).toBeUndefined();
        expect(result.entry?.path).toBe("hrassistant/hrAgent/skills/leave-policy");
        expect(importedFolderName("/x/My Skill", "Not Valid")).toBeUndefined();
        expect(importedFolderName("/x/leave", "Not Valid")).toBe("leave");
    });

    it("leaves no partial copy behind", () => {
        expect(importIt().error).toBeUndefined();
        expect(fs.readdirSync(skillsDir())).toEqual(["leave"]);
    });
});

describe("reading a SKILL.md from a folder the user picked", () => {
    it("reports a SKILL.md over 1 MB instead of reading it", () => {
        const dir = path.join(root, "big");
        write(path.join(dir, "SKILL.md"), skillMd("big"));
        fs.truncateSync(path.join(dir, "SKILL.md"), MAX_SKILL_MD_BYTES + 1);
        expect(readSkillFolder(dir).issues).toEqual([expect.objectContaining({ severity: "error", message: expect.stringMatching(/over 1 MB/) })]);
    });

    it("stops a frontmatter of nested aliases from expanding", () => {
        const bomb = ["a: &a [x, x, x, x, x, x, x, x, x, x]"];
        for (let i = 0; i < 12; i++) {
            bomb.push(`${String.fromCharCode(98 + i)}: &${String.fromCharCode(98 + i)} [${Array(10).fill(`*${String.fromCharCode(97 + i)}`).join(", ")}]`);
        }
        expect(parseSkillMd(`---\nname: x\ndescription: y\n${bomb.join("\n")}\n---\n`).error).toMatch(/not valid YAML/);
    });

    it("never lets a __proto__ key reach an object", () => {
        const parsed = parseSkillMd("---\n__proto__:\n  polluted: true\nname: x\ndescription: y\n---\n");
        expect(parsed.frontmatter).toEqual({ name: "x", description: "y" });
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it.each([
        ["a number", "name: 7\ndescription: y"],
        ["a list", "name: [a]\ndescription: y"],
        ["a mapping", "name: x\ndescription: {a: b}"],
    ])("treats %s as a name or description that isn't text", (_case, yaml) => {
        const { frontmatter } = parseSkillMd(`---\n${yaml}\n---\n`);
        expect(checkSkillMetadata(frontmatter?.name, frontmatter?.description)[0].severity).toBe("error");
    });
});

describe("opening a skill", () => {
    it("opens SKILL.md, reveals a folder, and opens nothing else", () => {
        const dir = path.join(root, "leave");
        write(path.join(dir, "SKILL.md"), skillMd("leave"));
        write(path.join(dir, "references", "notes.md"), "x");
        expect(openTarget(dir)).toEqual({ open: path.join(dir, "SKILL.md") });
        expect(openTarget(path.join(dir, "SKILL.md"))).toEqual({ open: path.join(dir, "SKILL.md") });
        expect(openTarget(dir, true)).toEqual({ reveal: dir });
        expect(openTarget(path.join(dir, "references", "notes.md")).open).toBeUndefined();
        expect(openTarget(path.join(dir, "references", "notes.md")).error).toBeDefined();
        expect(openTarget(path.join(root, "missing")).error).toBeDefined();
    });
});

describe("paths on Windows", () => {
    const w = path.win32;
    const pkg = { packagePath: "C:\\work\\hr", packageName: "hr" };

    it("gives packaged entries / separated paths", () => {
        expect(toResourcePath(pkg, "C:\\work\\hr\\resources\\hr\\agent\\skills\\leave", w)).toBe("hr/agent/skills/leave");
        expect(skillEntryFor(pkg, "C:\\work\\hr\\resources\\hr\\agent\\skills\\leave", w).path).toBe("hr/agent/skills/leave");
    });

    it("ignores case, as Windows does", () => {
        expect(toResourcePath(pkg, "c:\\WORK\\HR\\Resources\\hr\\leave", w)).toBe("hr/leave");
        expect(isInside("C:\\work\\hr", "c:\\Work\\Hr\\x", w)).toBe(true);
    });

    it("never treats another drive as inside the package", () => {
        expect(isInside("C:\\work\\hr", "D:\\work\\hr\\x", w)).toBe(false);
        expect(toResourcePath(pkg, "D:\\work\\hr\\resources\\x", w)).toBeUndefined();
        const entry = skillEntryFor(pkg, "D:\\skills\\leave", w);
        expect(entry).toEqual(expect.objectContaining({ kind: "LOCAL_SKILL_SOURCE", path: "D:\\skills\\leave" }));
    });

    it("writes a folder inside the package as ./relative with /", () => {
        expect(skillEntryFor(pkg, "C:\\work\\hr\\shared\\leave", w).path).toBe("./shared/leave");
    });

    it("doesn't mistake a sibling whose name starts with .. for the parent", () => {
        expect(isInside("/a/b", "/a/b/..x")).toBe(true);
        expect(isInside("C:\\a", "C:\\a\\..x", w)).toBe(true);
    });
});

describe("skills with the same name", () => {
    const folder = (dir: string, name: string) => ({ dir, skillMdPath: `${dir}/SKILL.md`, name, description: "d", resources: [], issues: [] });

    it("marks every later folder with a name the agent already loaded", () => {
        const folders = flagDuplicateNames([folder("/a/leave", "leave"), folder("/b/leave", "leave"), folder("/c/x", "x"), folder("/d/leave", "leave")]);
        expect(folders.map((f) => f.issues.length)).toEqual([0, 1, 0, 1]);
        expect(folders[1].issues[0].message).toMatch(/is loaded first \(\/a\/leave\)/);
    });

    it("doesn't flag the same folder reached twice", () => {
        expect(flagDuplicateNames([folder("/a/leave", "leave"), folder("/a/leave", "leave")])[1].issues).toEqual([]);
    });

    it("are flagged across an agent's entries, in list order", () => {
        write(path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills", "leave", "SKILL.md"), skillMd("leave"));
        write(path.join(pkgDir, "shared", "leave", "SKILL.md"), skillMd("leave"));
        const { skills } = resolveAgentSkills({
            filePath: agentFile, agentName: "hrAgent", skills: [
                { kind: "PACKAGED_SKILL_SOURCE", path: "hrassistant/hrAgent/skills/leave" },
                { kind: "LOCAL_SKILL_SOURCE", path: "./shared" },
            ],
        });
        expect(skills[0].folders[0].issues).toEqual([]);
        expect(skills[1].folders[0].issues[0].message).toMatch(/skips this one/);
    });

    it("are flagged within a folder picked for Import", () => {
        write(path.join(root, "pick", "a", "SKILL.md"), skillMd("same"));
        write(path.join(root, "pick", "b", "SKILL.md"), skillMd("same"));
        const { folders } = inspectAgentSkillFolder({ filePath: agentFile, agentName: "hrAgent", path: path.join(root, "pick") });
        expect(folders.map((f) => f.issues.some((i) => /skips this one/.test(i.message)))).toEqual([false, true]);
    });
});

describe("the folder a skill folder picker starts in", () => {
    const pkg = () => ({ packagePath: pkgDir, packageName: "hrassistant" });
    const resources = (...rest: string[]) => path.join(pkgDir, "resources", ...rest);

    // Folders as segments below resources/; [] is resources/ itself and null no resources/ at all.
    it.each([
        ["the agent's skills folder", ["hrassistant", "hrAgent", "skills"]],
        ["the agent's folder, before it has skills", ["hrassistant", "hrAgent"]],
        ["the package's resources folder", ["hrassistant"]],
        ["resources/", []],
        ["the package, with no resources/", null],
    ])("is %s when that is the deepest one there", (_case, segments) => {
        if (segments) {
            fs.mkdirSync(resources(...segments), { recursive: true });
        }
        expect(skillPickerStartDir(pkg(), "hrAgent")).toBe(segments ? resources(...segments) : pkgDir);
    });

    it("is resources/ for an agent name that can't be a folder, or no agent", () => {
        fs.mkdirSync(resources("hrassistant", "hrAgent", "skills"), { recursive: true });
        expect(skillPickerStartDir(pkg(), "../../etc")).toBe(resources());
        expect(skillPickerStartDir(pkg())).toBe(resources());
    });

    it("skips a file where a folder is expected", () => {
        write(resources("hrassistant", "hrAgent"), "not a folder");
        expect(skillPickerStartDir(pkg(), "hrAgent")).toBe(resources("hrassistant"));
    });

    it("never starts outside the package, even through a linked resources/", () => {
        const outside = path.join(root, "elsewhere");
        fs.mkdirSync(path.join(outside, "hrassistant", "hrAgent", "skills"), { recursive: true });
        fs.symlinkSync(outside, resources(), "dir");
        expect(isInside(pkgDir, skillPickerStartDir(pkg(), "hrAgent"))).toBe(true);
    });
});

describe("a removed skill's folder", () => {
    const pkg = () => ({ packagePath: pkgDir, packageName: "hrassistant" });
    const leave = () => path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills", "leave");
    const packaged = (p: string): AgentSkillData => ({ kind: "PACKAGED_SKILL_SOURCE", path: p, source: `{resourcePath: "${p}"}` });
    const local = (p: string): AgentSkillData => ({ kind: "LOCAL_SKILL_SOURCE", path: p, source: `{path: "${p}"}` });

    beforeEach(() => write(path.join(leave(), "SKILL.md"), skillMd("leave")));

    describe("is left in the package's build when", () => {
        it.each([
            ["a packaged skill", () => packaged("hrassistant/hrAgent/skills/leave"), () => leave()],
            ["a folder of packaged skills", () => packaged("hrassistant/hrAgent/skills"), () => path.dirname(leave())],
            ["a local path into resources/", () => local("./resources/hrassistant/hrAgent/skills/leave"), () => leave()],
        ])("it was %s", (_case, entry, expected) => {
            expect(packagedLeftover(pkg(), entry())).toBe(expected());
        });
    });

    describe("is not deleted when", () => {
        it.each([
            ["the entry is a folder outside resources/", () => { write(path.join(pkgDir, "skills", "tone", "SKILL.md"), skillMd("tone")); return local("./skills/tone"); }],
            ["the entry is inline", () => ({ kind: "INLINE_SKILL", name: "tone", source: "{name: \"tone\"}" } as AgentSkillData)],
            ["the entry is an expression", () => ({ kind: "EXPRESSION", source: "...more", readOnly: true } as AgentSkillData)],
            ["the folder is gone", () => packaged("hrassistant/hrAgent/skills/missing")],
            ["the entry is resources/ itself", () => local("./resources")],
            ["the path climbs out of resources/", () => packaged("../hrassistant")],
        ])("%s", (_case, entry) => {
            expect(packagedLeftover(pkg(), entry())).toBeUndefined();
        });

        it("a link in resources/ leads out of the package", () => {
            const outside = path.join(root, "elsewhere", "tone");
            write(path.join(outside, "SKILL.md"), skillMd("tone"));
            fs.symlinkSync(outside, path.join(pkgDir, "resources", "hrassistant", "linked"), "dir");
            expect(packagedLeftover(pkg(), packaged("hrassistant/linked"))).toBeUndefined();
        });
    });

    describe("is still used when the package's code names", () => {
        it.each([
            ["it as a packaged skill", '{resourcePath: "hrassistant/hrAgent/skills/leave"}'],
            ["it with a trailing slash", '{resourcePath: "hrassistant/hrAgent/skills/leave/"}'],
            ["it as a local path", '{path: "./resources/hrassistant/hrAgent/skills/leave"}'],
            ["the folder of skills it is in", '{resourcePath: "hrassistant/hrAgent/skills"}'],
            ["a folder further up", '{path: "resources/hrassistant"}'],
            // Review: one agent loads hr/ag/skills, another hr/ag/skills/leave; trashing the parent took the child.
            ["a skill in a sub-folder of it", '{resourcePath: "hrassistant/hrAgent/skills/leave/extra"}'],
            ["resources/ itself", '{path: "./resources"}'],
            ["it by a constant", 'const LEAVE = "hrassistant/hrAgent/skills/leave";'],
            ["it with a comment after it", '{resourcePath: "hrassistant/hrAgent/skills/leave"} // policy'],
            // Review: the agent reads a leading slash as a packaged path, so it isn't only an absolute path.
            ["it with a leading slash", '{resourcePath: "/hrassistant/hrAgent/skills/leave"}'],
            ["a folder above it with a leading slash", '{resourcePath: "/hrassistant/hrAgent/skills"}'],
        ])("%s", (_case, code) => {
            expect(skillFolderStillUsed(pkg(), leave(), [`ai:Agent other = check new (skills = [${code}]);`])).toBe(true);
        });

        it("it by an absolute path", () => {
            const absolute = path.join(pkgDir, "resources", "hrassistant", "hrAgent", "skills", "leave");
            expect(skillFolderStillUsed(pkg(), leave(), [`skills = [{path: ${JSON.stringify(absolute)}}]`])).toBe(true);
        });
    });

    // Review: a path code builds can't be known, so the folder is never deleted while one may name it.
    describe("may still be used, so is kept, when the package's code builds", () => {
        it.each([
            ["a template from a folder above it", "{path: string `./resources/${pkgName}/hrAgent/skills/leave`}"],
            ["a template that starts with a variable", "{path: string `${base}/skills/leave`}"],
            ["a template that starts with its folder", "{resourcePath: string `hrassistant/hrAgent/skills/${name}`}"],
            ["a packaged path from an expression", '{resourcePath: base + "/leave"}'],
            ["a packaged path from a call", "{resourcePath: skillPath()}"],
            ["a packaged path from a configurable", "configurable string dir = ?;\n{resourcePath: dir}"],
            // Review: a computed local path was missed; only a computed packaged path counted.
            ["a local path from an expression", '{path: base + "/resources/hrassistant/hrAgent/skills/leave"}'],
            ["a local path from a call", "{path: getDir()}"],
            ["a local path from a configurable", "configurable string dir = ?;\n{path: dir}"],
        ])("%s", (_case, code) => {
            expect(skillFolderStillUsed(pkg(), leave(), [code])).toBe(true);
        });
    });

    describe("is no longer used when the code only has", () => {
        it.each([
            ["nothing", ""],
            ["a sibling skill", '{resourcePath: "hrassistant/hrAgent/skills/leave-policy"}'],
            ["a same-named skill of another agent", '{resourcePath: "hrassistant/otherAgent/skills/leave"}'],
            ["the name in a comment", "// skills/leave was removed"],
            ["the path in a comment", '// {resourcePath: "hrassistant/hrAgent/skills/leave"}'],
            ["a template with no path in it", "string greeting = string `Hello ${name}, ${role}`;"],
            ["a template for another folder", "{path: string `./data/${name}/x`}"],
            ["a packaged path by a constant for another folder", 'const OTHER = "hrassistant/x";\n{resourcePath: OTHER}'],
            ["an absolute path elsewhere", '{path: "/opt/skills/leave"}'],
            ["a URL", 'string url = "http://localhost:9095/calendar";'],
            ["an HTTP path", 'resource function get calendar() {}\nstring p = "/calendar";'],
            ["a local path by a constant for another folder", 'const DATA = "./data";\n{path: DATA}'],
        ])("%s", (_case, code) => {
            expect(skillFolderStillUsed(pkg(), leave(), [code])).toBe(false);
        });
    });

    it("reads every .bal file but skips target/, resources/ and hidden folders", () => {
        write(path.join(pkgDir, "agents.bal"), "main");
        write(path.join(pkgDir, "modules", "hr", "hr.bal"), "module");
        write(path.join(pkgDir, "target", "gen.bal"), "generated");
        write(path.join(pkgDir, "resources", "x.bal"), "resource");
        write(path.join(pkgDir, ".git", "y.bal"), "hidden");
        const read = (file: string) => fs.readFileSync(file, "utf8");
        expect(packageBalSources(pkg(), read).sort()).toEqual(["main", "module"]);
    });

    it("reads a file through the given reader, so unsaved editor text wins", () => {
        expect(packageBalSources(pkg(), (file) => (file === agentFile ? "unsaved" : undefined))).toEqual(["unsaved"]);
    });
});


// Remove reports success once its edit is sent, before the file is written: the notification must not check the
// package's sources until the entry is gone, or the folder looks used and no notification shows.
describe("waiting for a removed entry to leave the agent's source", () => {
    const entry = '{resourcePath: "app/a/skills/faq"}';
    const before = `final ai:Agent a = check new (skills = [${entry}, {resourcePath: "app/a/skills/tone"}]);`;
    const after = 'final ai:Agent a = check new (skills = [{resourcePath: "app/a/skills/tone"}]);';

    it.each([
        ["the entry is still there", before, entry, false],
        ["the entry is gone", after, entry, true],
        ["the entry is still there, reflowed", "skills = [\n    {resourcePath:\n \"app/a/skills/faq\"},\n]", entry, false],
        ["the source can't be read", undefined, entry, true],
        ["the entry has no source text", before, "  ", true],
    ])("%s", (_case, source, removed, expected) => {
        expect(entryRemovedFrom(source, removed)).toBe(expected);
    });

    it("waits until the file no longer has the entry", async () => {
        let reads = 0;
        const read = () => (++reads < 4 ? before : after);
        await expect(waitForEntryRemoval(read, entry, 2000, 1)).resolves.toBe(true);
        expect(reads).toBe(4);
    });

    it("gives up after the timeout, so the check still runs", async () => {
        const started = Date.now();
        await expect(waitForEntryRemoval(() => before, entry, 30, 5)).resolves.toBe(false);
        expect(Date.now() - started).toBeLessThan(1000);
    });

    it("does not wait when the entry is already gone", async () => {
        const read = jest.fn(() => after);
        await expect(waitForEntryRemoval(read, entry, 2000, 1)).resolves.toBe(true);
        expect(read).toHaveBeenCalledTimes(1);
    });
});

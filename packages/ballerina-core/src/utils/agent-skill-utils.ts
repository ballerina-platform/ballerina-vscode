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

// The rules for an agent's skills that the extension, the visualizer and the canvas all apply, so they can't drift.

import { AgentSkillData } from "../interfaces/bi";
import type { AgentSkillIssue, ResolvedAgentSkill } from "../rpc-types/ai-agent/interfaces";

/** A skill name, as the Agent Skills spec allows it: lowercase letters, digits and single hyphens. */
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SKILL_NAME_LENGTH = 64;
export const MAX_SKILL_DESCRIPTION_LENGTH = 1024;

/** Whether `name` is a valid skill name. */
export const isValidSkillName = (name: string): boolean =>
    SKILL_NAME_PATTERN.test(name) && name.length <= MAX_SKILL_NAME_LENGTH;

/** Whether the designer may remove a skill entry: not one marked read-only, nor an expression such as `...more`. */
export const canRemoveAgentSkill = (skill: AgentSkillData): boolean => !skill.readOnly && skill.kind !== "EXPRESSION";

/**
 * Whether a skill entry has a folder to open: an inline skill lives in code, and an entry held in a variable or built
 * by an expression has a folder only when the language server knows its path.
 */
export const canOpenAgentSkill = (skill: AgentSkillData): boolean => skill.kind !== "INLINE_SKILL" && Boolean(skill.path);

/**
 * The name a skill entry is shown with: the skill folder's name, the inline skill's or variable's name, or for an
 * expression (such as ...moreSkills) the name the language server gives it.
 */
export const agentSkillLabel = (skill: AgentSkillData): string => {
    if (skill.kind === "EXPRESSION") {
        return skill.name || skill.source || "skills";
    }
    if (skill.path) {
        const segments = skill.path.split(/[\\/]/).filter((segment) => segment && segment !== ".");
        return segments[segments.length - 1] ?? skill.path;
    }
    return skill.name || "skill";
};

/**
 * The one problem to show for a skill entry, most serious first: the entry itself can't load (such as a missing
 * folder), a skill in it can't load, its packaged path may be replaced by another package's, or a skill in it has a
 * warning. Undefined when it loads cleanly.
 */
export const agentSkillProblem = (resolved: ResolvedAgentSkill | undefined): AgentSkillIssue | undefined => {
    if (!resolved) {
        return undefined;
    }
    const issues = resolved.folders.flatMap((folder) =>
        folder.issues.map((issue) => ({ ...issue, message: resolved.folders.length > 1 ? `${folder.name}: ${issue.message}` : issue.message })));
    return (resolved.issue?.severity === "error" ? resolved.issue : undefined)
        ?? issues.find((issue) => issue.severity === "error")
        ?? resolved.issue
        ?? (resolved.layoutWarning ? { severity: "warning", message: resolved.layoutWarning } : undefined)
        ?? issues.find((issue) => issue.severity === "warning");
};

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

import React, { useEffect, useState } from 'react';
import { Codicon, Dropdown, LinkButton, TextField, Typography } from '@wso2/ui-toolkit';
import styled from '@emotion/styled';
import { FormAssistSlot, ParameterModel, ProjectStructureArtifactResponse, PropertyModel, toDisplayPath } from '@wso2/ballerina-core';
import { SegmentParam, useAssistSource } from '@wso2/ballerina-side-panel';
import { parseResourcePath } from '../Utils/ResourcePathParser';
import { choiceSlot, slotProperty } from '../../../../Forms/form-assist/slots';
import { AssistedField } from '../../../../Forms/form-assist/PartsFormAssist';
import { getColorByMethod } from '../../../../../../utils/utils';
import { ParamEditor } from '../Parameters/ParamEditor';


const MethodLabel = styled.label`
    display: flex;
	margin-bottom: 5px;
    font-size: var(--vscode-editor-font-size);
	width: 100px;
`;

const MethodBox = styled.div`
    display: flex;
    justify-content: center;
    height: 25px;
    min-width: 70px;
    width: auto;
    margin-left: 0px;
    text-align: center;
    padding: 3px 5px 3px 5px;
    background-color: ${(p: any) => p.color};
    color: #FFF;
    align-items: center;
    font-weight: bold;
    border-radius: var(--vscode-cornerRadius-small, 4px);
`;

export const verbs = [
	{
		content: 'GET',
		id: 'GET',
		value: 'GET'
	},
	{
		content: 'POST',
		id: 'POST',
		value: 'POST'
	},
	{
		content: 'PUT',
		id: 'PUT',
		value: 'PUT'
	},
	{
		content: 'DELETE',
		id: 'DELETE',
		value: 'DELETE'
	},
	{
		content: 'PATCH',
		id: 'PATCH',
		value: 'PATCH'
	},
	{
		content: 'DEFAULT',
		id: 'DEFAULT',
		value: 'DEFAULT'
	}
];

const PathContainer = styled.div`
    display: flex;
	flex-direction: row;
`;

const AddButtonWrapper = styled.div`
    display: flex;
	justify-content: flex-end;
	margin: 8px 0;
`;

export interface ResourcePathProps {
	path: PropertyModel;
	method: PropertyModel;
	onChange: (method: PropertyModel, path: PropertyModel) => void;
	onError: (hasErros: boolean) => void;
	isNew?: boolean;
	/**
	 * Whether the method renders as a fixed label instead of a dropdown. Defaults to `isNew`, which
	 * is how the resource designer has always drawn its add form. `isNew` separately controls the
	 * collision check, so a caller that adds a resource but lets the user pick the verb sets this.
	 */
	fixedMethod?: boolean;
	readonly?: boolean;
	existingResources?: ProjectStructureArtifactResponse[];
}

const PATH_PARAM_SEGMENT_REGEX = /^\[[^\]]+\]$/;

/**
 * A resource path ID (`get#orders/line\-items`) with a lowercase method and a plain path (`get#orders/line-items`),
 * so a path typed plain matches the same path read back from the source.
 */
export function normalizeResourcePathId(resourceId: string): string {
	const [method, path] = splitResourcePathId(resourceId);
	return path === undefined ? method.toLowerCase() : `${method.toLowerCase()}#${toDisplayPath(path)}`;
}

/** Splits a resource path ID at its first `#`: the path itself may hold a `#` (`orders\#draft`). */
function splitResourcePathId(resourceId: string): [string, string | undefined] {
	const separator = resourceId.indexOf('#');
	return separator === -1 ? [resourceId, undefined] : [resourceId.slice(0, separator), resourceId.slice(separator + 1)];
}

export function getResourcePathId(method: PropertyModel, path: PropertyModel | string): string {
	const pathValue = typeof path === 'string' ? path : path.value as string;
	return normalizeResourcePathId(`${method.value?.toLowerCase()}#${pathValue}`);
}

function hasSameResourcePathPattern(pathA: string, pathB: string): boolean {
	const segmentsA = pathA.split('/');
	const segmentsB = pathB.split('/');

	if (segmentsA.length !== segmentsB.length) {
		return false;
	}

	return segmentsA.every((segment, index) => {
		const existingSegment = segmentsB[index];
		const isPathParam = PATH_PARAM_SEGMENT_REGEX.test(segment);
		const isExistingPathParam = PATH_PARAM_SEGMENT_REGEX.test(existingSegment);
		return segment === existingSegment ||
			isPathParam ||
			isExistingPathParam;
	});
}

function isDuplicateResourcePath(pathID: string, existingPathID: string): boolean {
	if (pathID === existingPathID) {
		return true;
	}

	const [method, path = ""] = splitResourcePathId(pathID);
	const [existingMethod, existingPath = ""] = splitResourcePathId(existingPathID);
	return method === existingMethod && hasSameResourcePathPattern(path, existingPath);
}

const METHOD_SLOT = "resource.method";
const PATH_SLOT = "resource.path";

function resourceSlots(method: PropertyModel, path: PropertyModel, methodEditable: boolean): FormAssistSlot[] {
	const methodSlot: FormAssistSlot = {
		path: METHOD_SLOT, label: "HTTP Method", value: (method.value ?? "").toUpperCase(),
		property: choiceSlot(verbs.map(({ value }) => ({ value, label: value }))),
	};
	return [
		...(methodEditable ? [methodSlot] : []),
		{
			path: PATH_SLOT, label: "Resource Path", value: toDisplayPath(path.value ?? ""), property: slotProperty({ fieldType: "STRING" }),
			description: "The path after the service's base path; a segment in brackets, e.g. [string id], is a path parameter.",
		},
	];
}

export function ResourcePath(props: ResourcePathProps) {
	const { method, path, onChange, onError, isNew, readonly, existingResources } = props;
	const methodIsFixed = props.fixedMethod ?? isNew;

	const [inputValue, setInputValue] = useState('');
	const [initialPathID] = useState(() => getResourcePathId(method, path));
	const [resourcePathErrors, setResourcePathErrors] = useState<string>("");
	const [editModel, setEditModel] = useState<ParameterModel | undefined>(undefined);
	const [showParamEditor, setShowParamEditor] = useState<boolean>(false);

	useAssistSource({
		describe: () => ({ slots: readonly ? [] : resourceSlots(method, path, !methodIsFixed), groups: [] }),
		apply: ({ values = {} }) => {
			const nextMethod = values[METHOD_SLOT] ? { ...method, value: values[METHOD_SLOT].toLowerCase() } : method;
			const nextPath = values[PATH_SLOT] !== undefined ? { ...path, value: values[PATH_SLOT] } : path;
			setInputValue(nextPath.value ?? "");
			onChange(nextMethod, nextPath);
			// A new path is checked when it lands; the same path under another method is checked here.
			if ((nextPath.value ?? "") === inputValue) {
				handleBlur(nextMethod);
			}
		},
	});

	useEffect(() => {
		const resourePathStr = path.value ? path.value : "";
		onError(!resourePathStr);
		setInputValue(toDisplayPath(resourePathStr));
	}, []);

	useEffect(() => {
		if (inputValue) {
			handleBlur();
		}
	}, [inputValue]);

	const handleMethodChange = (value: string) => {
		const updatedMethod = { ...method, value: value.toLowerCase() };
		onChange(updatedMethod, path);
		handleBlur(updatedMethod);
	};

	const handlePathChange = (value: string) => {
		setInputValue(value);
		onChange(method, { ...path, value });
	};

	const handleBlur = (selectedMethod: PropertyModel = method) => {
		const { errors, valid, segments } = parseResourcePath(inputValue);
		if (errors.length > 0) {
			onError(true);
			setResourcePathErrors(errors[0].message);
			return;
		}

		// Path ID ex: get#foo/bar
		const pathID = getResourcePathId(selectedMethod, inputValue);
		// Get the paths and split by # to lowercase the method and concat again to get the path ID
		const existingResourcePaths = existingResources?.map((resource) => normalizeResourcePathId(resource.id));
		if (existingResourcePaths?.some((existingPathID) => {
			if (!isNew && existingPathID === initialPathID) {
				return false;
			}
			return isDuplicateResourcePath(pathID, existingPathID);
		})) {
			onError(true);
			setResourcePathErrors("Resource path already exists for the selected HTTP method");
			return;
		}

		let allPathParams: string[] = [];
		for (let i = 0; i < segments.length; i++) {
			const segment = segments[i];
			if (segment.type === 'param') {
				const param = segment as SegmentParam;
				const paramName = param.paramName;
				if (paramName && allPathParams.includes(paramName)) {
					onError(true);
					setResourcePathErrors(`Duplicate path parameter: ${paramName}`);
					return;
				}
				allPathParams.push(paramName);
			}
		}
		setResourcePathErrors("");
		onError(false);
	}

	const handlePathAdd = () => {
		// Create a new parameter model for path parameter
		const newPathParam: ParameterModel = {
			name: {
				value: 'param',
				types: [{ fieldType: 'IDENTIFIER', selected: false }],
				placeholder: 'param',
				enabled: true
			},
			type: {
				value: 'string',
				types: [{ fieldType: 'EXPRESSION', selected: false }],
				placeholder: 'string',
				enabled: true
			},
			kind: 'REQUIRED',
			enabled: true,
			metadata: {
				label: 'Path Parameter',
				description: 'Path parameter configuration'
			}
		};
		setEditModel(newPathParam);
		setShowParamEditor(true);
	};

	const onChangeParam = (param: ParameterModel) => {
		setEditModel(param);
	};

	const onSaveParam = (param: ParameterModel) => {
		// Extract the parameter name and type from the saved param
		const paramName = param.name.value || 'param';
		const paramType = param.type.value || 'string';

		// Build the path parameter string: [type paramName]
		const pathParamStr = `[${paramType} ${paramName}]`;

		// Append to existing path
		const current = (path.value ?? '').trim();
		// "." is the service root, so a first parameter replaces it rather than nesting under it.
		const value = !current || current === '.' ? pathParamStr : `${current}/${pathParamStr}`;
		setInputValue(value);
		onChange(method, { ...path, value });

		// Close the editor
		setShowParamEditor(false);
		setEditModel(undefined);
	};

	const onParamEditCancel = () => {
		setShowParamEditor(false);
		setEditModel(undefined);
	};


	return (
		<>
			<AssistedField path={METHOD_SLOT}>
			<AssistedField path={PATH_SLOT}>
			<PathContainer>
				<div
					style={{
						width: 100,
						marginRight: methodIsFixed ? 10 : 0
					}}
				>
					{!methodIsFixed && !readonly && (
						<Dropdown
							sx={{ width: 100, background: getColorByMethod(method.value?.toUpperCase()), color: "#fff" }}
							isRequired
							errorMsg=""
							id="drop-down"
							items={verbs}
							label="HTTP Method"
							onValueChange={handleMethodChange}
							value={method.value.toUpperCase() || method.placeholder.toUpperCase()}
						/>
					)}
					{(methodIsFixed || readonly) && (
						<>
							<MethodLabel>HTTP Method</MethodLabel>
							<MethodBox color={getColorByMethod(method.value?.toUpperCase())}>
								{method.value.toUpperCase()}
							</MethodBox>
						</>
					)}
				</div>
				<TextField
					sx={{ marginLeft: methodIsFixed ? 0 : 15, flexGrow: 1 }}
					autoFocus
					required
					errorMsg={resourcePathErrors}
					label="Resource Path"
					size={70}
					onTextChange={(input) => {
						handlePathChange(input);
					}}
					disabled={readonly}
					onKeyUp={() => handleBlur()}
					onBlur={() => handleBlur()}
					placeholder="path/foo"
					value={toDisplayPath(path.value as string)}
					onFocus={(e) => e.target.select()}
				/>
			</PathContainer>
			</AssistedField>
			</AssistedField>
			<>
				{showParamEditor && editModel ? (
					<ParamEditor
						param={editModel}
						onChange={onChangeParam}
						onSave={onSaveParam}
						onCancel={onParamEditCancel}
						type="PATH"
						isNew={true}
					/>
				) : (
					!readonly && (
						<AddButtonWrapper>
							<LinkButton onClick={handlePathAdd} >
								<Codicon name="add" />
								<>Path Param</>
							</LinkButton>
						</AddButtonWrapper>
					)
				)}
			</>
		</>
	);
}

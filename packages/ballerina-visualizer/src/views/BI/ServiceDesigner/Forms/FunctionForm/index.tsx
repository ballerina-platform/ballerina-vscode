/* eslint-disable react-hooks/exhaustive-deps */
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
import { ActionButtons, Divider, SidePanelBody, Typography, ProgressIndicator } from '@wso2/ui-toolkit';
import { FunctionName } from './FunctionName/FunctionName';
import { FunctionReturn } from './Return/FunctionReturn';
import styled from '@emotion/styled';
import { FunctionModel, ParameterModel, PropertyModel, ReturnTypeModel } from '@wso2/ballerina-core';
import { useAssistSource } from '@wso2/ballerina-side-panel';
import { Parameters } from './Parameters/Parameters';
import { EditorContentColumn } from '../../styles';
import { AssistedField, PartsFormAssist, useEndOfFileLocation } from '../../../Forms/form-assist/PartsFormAssist';
import { applyFunction, describeFunction, FUNCTION_SLOT } from './functionAssist';

export interface ResourceFormProps {
	model: FunctionModel;
	filePath: string;
	onSave: (functionModel: FunctionModel) => void;
	onClose: () => void;
}

export function FunctionForm(props: ResourceFormProps) {
	const { model, filePath, onSave, onClose } = props;

	const [isLoading, setIsLoading] = useState<boolean>(false);
	const [functionModel, setFunctionModel] = useState<FunctionModel>(model);
	const assistLocation = useEndOfFileLocation(filePath);

	useAssistSource({
		describe: () => ({ slots: describeFunction(functionModel), groups: [] }),
		apply: ({ values = {} }) => setFunctionModel(applyFunction(functionModel, values)),
	});

	useEffect(() => {
		console.log("Function Model", model);
	}, []);

	const onNameChange = (name: PropertyModel) => {
		const updatedFunctionModel = {
			...functionModel,
			name: name,
		};
		setFunctionModel(updatedFunctionModel);
		console.log("Name Change: ", updatedFunctionModel);
	}

	const handleParamChange = (params: ParameterModel[]) => {
		const updatedFunctionModel = {
			...functionModel,
			parameters: params
		};
		setFunctionModel(updatedFunctionModel);
		console.log("Parameter Change: ", updatedFunctionModel);
	};

	const handleResponseChange = (response: ReturnTypeModel) => {
		const updatedFunctionModel = {
			...functionModel,
			returnType: response
		};
		setFunctionModel(updatedFunctionModel);
		console.log("Response Change: ", updatedFunctionModel);
	};

	const handleSave = () => {
		onSave({ ...functionModel, returnType: { ...functionModel.returnType, value: functionModel.returnType.value?.trim() } });
	}

	return (
		<>
			{isLoading && <ProgressIndicator id="resource-loading-bar" />}
			<SidePanelBody>
				<PartsFormAssist location={assistLocation} node={`the ${model.name.value || "new"} function of a service`} subjectRange={model.codedata?.lineRange} />
				<EditorContentColumn>
					<AssistedField path={FUNCTION_SLOT.name}>
						<FunctionName name={functionModel.name} onChange={onNameChange} readonly={!functionModel.name.editable} />
					</AssistedField>
					<Divider />
					<Parameters parameters={[]} onChange={handleParamChange} canAddParameters={true} />
					<Typography sx={{ marginBlockEnd: 10 }} variant="h4">Returns</Typography>
					<AssistedField path={FUNCTION_SLOT.returnType}>
						<FunctionReturn returnType={functionModel.returnType} onChange={handleResponseChange} readonly={!functionModel.returnType.editable} />
					</AssistedField>
				</EditorContentColumn>
				<ActionButtons
					primaryButton={{ text: "Save", onClick: handleSave, tooltip: "Save" }}
					secondaryButton={{ text: "Cancel", onClick: onClose, tooltip: "Cancel" }}
					sx={{ justifyContent: "flex-end" }}
				/>
			</SidePanelBody>
		</>
	);
}

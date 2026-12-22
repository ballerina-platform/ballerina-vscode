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

// VS Code inherits the test process's environment, so the mode the suite runs in is the mode the app opens in.
export const IS_AGENT_BUILDER = process.env.WSO2_PRODUCT_MODE === 'agent-builder';
export const BI_INTEGRATOR_LABEL = IS_AGENT_BUILDER ? 'Choreo Agent Builder' : 'Choreo Integrator';
// The activity-bar entry belongs to the separately installed Integrator extension, which still reads
// "WSO2 Integrator" until a rebranded build of it is the one under test, so match either name.
export const WI_ACTIVITY_LABELS = ['Choreo Integrator', 'WSO2 Integrator'];
export const wiActivitySelector = (base: string) => WI_ACTIVITY_LABELS.map((label) => `${base}[aria-label="${label}"]`).join(', ');
export const BI_WEBVIEW_NOT_FOUND_ERROR = `${BI_INTEGRATOR_LABEL} webview not found`;
export const DEFAULT_PROJECT_NAME = 'test-project';
export const DEFAULT_PROJECT_FOLDER_NAME = 'test_project';
export const BI_SIDEBAR_VIEW_ID = 'workbench.view.extension.wso2-integrator';

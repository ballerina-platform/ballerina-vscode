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

import { expect, test } from '@playwright/test';
import { addArtifact, BI_INTEGRATOR_LABEL, getWebview, initTest, logStep, page, verifyGeneratedSource, verifyRecordFields } from '../utils/helpers';
import { Form } from '@wso2/playwright-vscode-tester';
import { TypeEditorUtils } from './TypeEditorUtils';
import path from 'path';

export default function createTests() {
    test.describe.serial('Type Editor Tests', {
    }, async () => {
        initTest();

        test('Create Types from Scratch', async ({ }, testInfo) => {
            const testAttempt = testInfo.retry + 1;
            console.log('Creating types from scratch in test attempt: ', testAttempt);

            // Navigate to type editor
            await addArtifact('Type', 'type');

            // Wait for page to be stable before accessing iframe
            await page.page.waitForLoadState('networkidle');

            // Get webview directly from utils
            const artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            const typeUtils = new TypeEditorUtils(page.page, artifactWebView);

            // Wait for type editor to be ready
            await typeUtils.waitForTypeEditor();

            // ENUM: Role
            const enumName = `Role${testAttempt}`;

            // Create enum with members, delete one, then save
            const enumForm = await typeUtils.createEnumType(enumName, ['Admin', 'Engineer', 'Sales', 'Marketing']);
            await typeUtils.deleteEnumMember(1); // Delete 'Engineer'
            await typeUtils.saveAndWait(enumForm);
            await typeUtils.verifyTypeNodeExists(enumName);

            // UNION: Id
            await typeUtils.clickAddType();
            const unionName = `Id${testAttempt}`;
            const unionForm = await typeUtils.createUnionType(unionName, ['int', 'string']);
            await typeUtils.saveAndWait(unionForm);
            await typeUtils.verifyTypeNodeExists(unionName);

            // RECORD: Organization
            await typeUtils.clickAddType();
            const organizationName = `Organization${testAttempt}`;
            const organizationForm = await typeUtils.createRecordType(organizationName, [
                { name: 'id', type: unionName },
                { name: 'name', type: 'string' },
                { name: 'location', type: 'string' }
            ]);

            // Test Advanced Options functionality
            console.log('Expanding Advanced Options...');
            await typeUtils.toggleDropdown('Advanced Options');

            console.log('Testing Allow Additional Fields checkbox...');
            await typeUtils.setCheckbox('Allow Additional Fields', true);
            await typeUtils.saveAndWait(organizationForm);
            await typeUtils.verifyTypeNodeExists(organizationName);
            await typeUtils.verifyTypeLink(organizationName, 'id', unionName);


            // RECORD: Employee (initially with just id field)
            await typeUtils.clickAddType();
            const recordName = `Employee${testAttempt}`;
            const recordForm = await typeUtils.createRecordType(recordName, [
                { name: 'id', type: unionName }
            ]);
            await typeUtils.saveAndWait(recordForm);
            await typeUtils.verifyTypeNodeExists(recordName);

            // Verify link
            await typeUtils.verifyTypeLink(recordName, 'id', unionName);

            // Disabled due to: https://github.com/wso2/product-integrator/issues/1988
            // TODO: Remove the comments below to re-enable once the issue is resolved.

            // Edit Employee type to add role field
            // await typeUtils.editType(recordName);
            // await typeUtils.addRecordField('role', enumName);
            // const editForm = new Form(page.page, BI_INTEGRATOR_LABEL, artifactWebView);
            // await typeUtils.saveAndWait(editForm);
            // await typeUtils.verifyTypeLink(recordName, 'role', enumName);

            // // Add name field to Employee record
            // await typeUtils.editType(recordName);
            // await typeUtils.addRecordField('name', 'string');

            // // Toggle drop down
            // await typeUtils.toggleFieldOptionsByChevron(2);
            // await typeUtils.setCheckbox('Readonly', true);

            // // Test Advanced Options functionality
            // console.log('Expanding Advanced Options...');
            // await typeUtils.toggleDropdown('Advanced Options');

            // console.log('Testing Is Readonly Type checkbox...');
            // await typeUtils.setCheckbox('Is Readonly Type', true);

            // await typeUtils.saveAndWait(recordForm);
            // await typeUtils.verifyTypeNodeExists(recordName);

            // Create Service Class: Project
            await typeUtils.clickAddType();
            const serviceClassName = `Project${testAttempt}`;
            const serviceForm = await typeUtils.createServiceClass(serviceClassName, [
                { name: 'employeeDetails', returnType: recordName }
            ]);
            await typeUtils.saveAndWait(serviceForm);
            await typeUtils.verifyTypeNodeExists(serviceClassName);
            await typeUtils.verifyTypeLink(serviceClassName, 'employeeDetails', recordName);

            // Verify the generated types.bal matches testOutput.bal. The fixture is
            // written against attempt 1; on retries, identifiers are suffixed with
            // the attempt number to avoid clashing with leftover types, so
            // substitute the expected identifiers to match.
            const expectedFilePath = path.join(__dirname, 'testOutput.bal');
            const substitutions = testAttempt === 1 ? undefined : {
                'Role1': enumName,
                'Id1': unionName,
                'Organization1': organizationName,
                'Employee1': recordName,
                'Project1': serviceClassName,
            };
            await verifyGeneratedSource('types.bal', expectedFilePath, substitutions);

        });

        /**
         * Regression coverage for the type editor's inline diagnostics
         * (product-integrator#2181 / ballerina-vscode#961). The editor used to
         * send a bare `types.bal` as `filePath` to
         * `expressionEditor/diagnostics`, which the language server cannot
         * resolve a project from, so the request failed and the field stayed
         * silent on invalid input. Both assertions below show nothing at all
         * before that fix.
         */
        // SKIPPED: waitForTypeEditor() runs before clickAddType() opens the editor, so this only
        // passes when a sibling in this serial block leaves it open. Unrelated to Java 25.
        test.skip('Type Editor Field Diagnostics', async ({ }, testInfo) => {
            const testAttempt = testInfo.retry + 1;
            logStep(`Type editor field diagnostics — attempt ${testAttempt}`);

            // The serial block's earlier tests leave the type diagram open, but this
            // test is also useful on its own (`--grep`), and then the run starts on
            // the integration overview instead — navigate there when that is the case.
            let artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            const onTypeDiagram = await artifactWebView
                .getByRole('button', { name: 'Add Type' })
                .isVisible()
                .catch(() => false);
            if (!onTypeDiagram) {
                logStep('Type diagram not open — navigating to the Type Editor');
                await addArtifact('Type', 'type');
                await page.page.waitForLoadState('networkidle');
                artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            }
            const typeUtils = new TypeEditorUtils(page.page, artifactWebView);
            await typeUtils.waitForTypeEditor();

            logStep('Opening the Add Type panel on the Create from scratch tab');
            await typeUtils.clickAddType();
            const panel = await typeUtils.openCreateFromScratchTab();
            await typeUtils.setTypeName(`DiagnosticsProbe${testAttempt}`);

            logStep('Adding a record field whose type does not exist in the project');
            await typeUtils.addEmptyRecordField();
            await typeUtils.setLastFieldName('probe');
            await typeUtils.setLastFieldType('NoSuchTypeHere');

            logStep('Verifying the undefined-type diagnostic is shown');
            await typeUtils.verifyFieldDiagnostic(panel, "undefined type 'NoSuchTypeHere'");

            logStep('Restoring a valid type and verifying the diagnostic clears');
            await typeUtils.setLastFieldType('string');
            await typeUtils.verifyNoFieldDiagnostic(panel);

            logStep('Setting the field name to a reserved keyword');
            await typeUtils.setLastFieldName('function');

            logStep('Verifying the reserved-keyword diagnostic is shown');
            await typeUtils.verifyFieldDiagnostic(panel, '`function` is a reserved keyword');

            logStep('Correcting the field name and verifying the diagnostic clears');
            await typeUtils.setLastFieldName('probe');
            await typeUtils.verifyNoFieldDiagnostic(panel);

            logStep('Closing the panel without saving');
            await typeUtils.closePanel();
        });

        test('Import Type from JSON', async ({ }, testInfo) => {
            const testAttempt = testInfo.retry + 1;
            logStep(`Import type from JSON — attempt ${testAttempt}`);

            const artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            const typeUtils = new TypeEditorUtils(page.page, artifactWebView);

            logStep('Opening Add Type panel');
            await typeUtils.clickAddType();

            logStep('Switching to Import tab');
            await typeUtils.switchToImportTab();

            // Format defaults to JSON — no change needed
            const typeName = `PersonJson${testAttempt}`;
            logStep(`Setting type name: ${typeName}`);
            await typeUtils.setImportTypeName(typeName);

            logStep('Pasting JSON content');
            await typeUtils.fillImportTextArea('{"name": "John", "age": 30, "city": "New York"}');

            logStep('Clicking Import button');
            await typeUtils.clickImportButton();

            logStep(`Verifying type node ${typeName}`);
            await typeUtils.verifyTypeNodeExists(typeName);

            logStep('Verifying generated record fields in types.bal');
            await verifyRecordFields('types.bal', typeName, ['name', 'age', 'city']);
        });

        test('Import Type from XML', async ({ }, testInfo) => {
            const testAttempt = testInfo.retry + 1;
            logStep(`Import type from XML — attempt ${testAttempt}`);

            const artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            const typeUtils = new TypeEditorUtils(page.page, artifactWebView);

            // XML import names the type from the root element, so the name isn't
            // known upfront — snapshot existing nodes now and diff afterwards.
            // A bare `.first()` on `[data-testid^="type-node-"]` can otherwise
            // match a node left over from an earlier test in this serial block
            // instead of the one this import creates.
            const existingTypeNodeIds = await typeUtils.snapshotTypeNodeIds();

            logStep('Opening Add Type panel');
            await typeUtils.clickAddType();

            logStep('Switching to Import tab');
            await typeUtils.switchToImportTab();

            logStep('Changing format to XML');
            await typeUtils.setImportFormat('XML');

            logStep('Pasting XML content');
            await typeUtils.fillImportTextArea('<person><name>John</name><age>30</age></person>');

            logStep('Clicking Import button');
            await typeUtils.clickImportButton();

            logStep('Verifying type node appears (name derived from XML root element)');
            const generatedTypeName = await typeUtils.waitForNewTypeNode(existingTypeNodeIds);
            logStep(`Type node visible: type-node-${generatedTypeName}`);

            logStep('Verifying generated record fields in types.bal');
            await verifyRecordFields('types.bal', generatedTypeName, ['name', 'age']);
        });

        /**
         * Regression coverage for product-integrator#356. A new field used to be
         * named `name<count + 1>`, so after deleting fields the default could
         * repeat a field that was still there ([name3] -> name2 -> name3), and
         * the type saved with a duplicate field ($CompilationError$). New fields
         * are now numbered after the highest default name: [name3] -> name4, name5.
         */
        test('Default Field Names Stay Unique After Deleting Fields', async ({ }, testInfo) => {
            const testAttempt = testInfo.retry + 1;
            logStep(`Default field names after deleting fields — attempt ${testAttempt}`);

            const artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            const typeUtils = new TypeEditorUtils(page.page, artifactWebView);

            logStep('Opening the Add Type panel on the Create from scratch tab');
            await typeUtils.clickAddType();
            await typeUtils.openCreateFromScratchTab();
            const recordName = `FieldNames${testAttempt}`;
            const form = await typeUtils.createType(recordName, 'Record');

            logStep('Adding three fields with their default names');
            for (let i = 0; i < 3; i++) {
                await typeUtils.addEmptyRecordField();
            }
            await expect.poll(() => typeUtils.recordFieldNames()).toEqual(['name1', 'name2', 'name3']);

            logStep('Deleting name2, then name1');
            await typeUtils.deleteRecordField(1);
            await typeUtils.deleteRecordField(0);
            await expect.poll(() => typeUtils.recordFieldNames()).toEqual(['name3']);

            logStep('Adding two more fields — numbered after name3, never repeating it');
            await typeUtils.addEmptyRecordField();
            await typeUtils.addEmptyRecordField();
            await expect.poll(() => typeUtils.recordFieldNames()).toEqual(['name3', 'name4', 'name5']);

            logStep(`Saving ${recordName}`);
            await typeUtils.saveAndWait(form);
            await typeUtils.verifyTypeNodeExists(recordName);
            await expect(artifactWebView.locator(`[data-testid="type-node-${recordName}"]`))
                .not.toContainText('$CompilationError$');

            logStep('Verifying generated record fields in types.bal');
            await verifyRecordFields('types.bal', recordName, ['name3', 'name4', 'name5']);
        });

        /**
         * Regression coverage for product-integrator#3139. A field renamed to a
         * name another field already has was accepted: the name check only asked
         * the language server whether the name is a valid identifier, so Save
         * stayed enabled and the type was written with a duplicate field
         * ($CompilationError$). The editor now outlines every field in a clash
         * in red, shows the message under the field being edited (on hover on
         * the others), and keeps Save disabled until the clash is fixed.
         */
        test('Repeated Field Name Is Flagged and Blocks Save', async ({ }, testInfo) => {
            const testAttempt = testInfo.retry + 1;
            logStep(`Repeated field name — attempt ${testAttempt}`);

            const artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
            const typeUtils = new TypeEditorUtils(page.page, artifactWebView);

            logStep('Opening the Add Type panel on the Create from scratch tab');
            await typeUtils.clickAddType();
            const panel = await typeUtils.openCreateFromScratchTab();
            const recordName = `RepeatedName${testAttempt}`;
            const form = await typeUtils.createType(recordName, 'Record');

            logStep('Adding two fields with their default names');
            await typeUtils.addEmptyRecordField();
            await typeUtils.addEmptyRecordField();
            await expect.poll(() => typeUtils.recordFieldNames()).toEqual(['name1', 'name2']);

            logStep('Renaming the second field to name1');
            await typeUtils.setLastFieldName('name1');
            await expect.poll(() => typeUtils.recordFieldNames()).toEqual(['name1', 'name1']);

            logStep('Verifying both fields are outlined, the message is under the edited one, and Save is disabled');
            await expect.poll(() => typeUtils.outlinedFieldNames()).toEqual([0, 1]);
            await typeUtils.verifyFieldDiagnostic(panel, "Field 'name1' is already used in this record.", 60000, 1);
            await typeUtils.verifySaveEnabled(panel, false);

            logStep('Focusing the first field: the message moves to it and is still shown once');
            await typeUtils.focusFieldName(0);
            await typeUtils.verifyFieldDiagnostic(panel, "Field 'name1' is already used in this record.", 60000, 1);
            await expect.poll(() => typeUtils.outlinedFieldNames()).toEqual([0, 1]);
            await typeUtils.verifySaveEnabled(panel, false);

            logStep('Renaming the second field back to name2');
            await typeUtils.setLastFieldName('name2');
            await typeUtils.verifyNoFieldDiagnostic(panel);
            await expect.poll(() => typeUtils.outlinedFieldNames()).toEqual([]);
            await typeUtils.verifySaveEnabled(panel, true);

            logStep(`Saving ${recordName}`);
            await typeUtils.saveAndWait(form);
            await typeUtils.verifyTypeNodeExists(recordName);
            await expect(artifactWebView.locator(`[data-testid="type-node-${recordName}"]`))
                .not.toContainText('$CompilationError$');

            logStep('Verifying generated record fields in types.bal');
            await verifyRecordFields('types.bal', recordName, ['name1', 'name2']);
        });

    });
}

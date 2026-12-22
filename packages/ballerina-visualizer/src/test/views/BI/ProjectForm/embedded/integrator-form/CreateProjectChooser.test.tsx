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

// L2: the Create flow's first screen in WSO2 Integrator. It owns two things: the request its
// Create button sends to the extension, and when that button (and the library route's) is held
// back. The fields themselves are ProjectDestinationForm's, stubbed here to capture what the
// chooser hands it; projectCreation.test.ts in ballerina-extension covers what the extension
// writes for the request.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).React = React;

let mockDestinationProps: any;
const mockOrganizations = [{ id: 1, handle: "acme", name: "Acme" }];

jest.mock("../../../../../../views/BI/ProjectForm/embedded/integrator-form/context/WsClientContext", () => ({
    __esModule: true,
    useVisualizerContext: () => ({ wsClient: { kind: "host client" } }),
}));
jest.mock("../../../../../../views/BI/ProjectForm/embedded/integrator-form/providers", () => ({
    __esModule: true,
    useCloudContext: () => ({ authState: { userInfo: { organizations: mockOrganizations } } }),
}));
jest.mock("../../../../../../views/BI/ProjectForm/embedded/integrator-form/shared/CreateFlowShell", () => ({
    __esModule: true,
    CreateFlowShell: ({ title, children }: any) => <section><h1>{title}</h1>{children}</section>,
}));
jest.mock("../../../../../../views/BI/ProjectForm/embedded/integrator-form/shared/ProjectDestinationForm", () => ({
    __esModule: true,
    ProjectDestinationForm: (props: any) => {
        mockDestinationProps = props;
        return <div>[destination form]</div>;
    },
}));
jest.mock("../../../../../../views/BI/ProjectForm/components", () => ({ __esModule: true, PROJECT_TYPE_OPTIONS: [] as unknown[] }));
jest.mock("../../../../../../views/BI/ProjectForm/embedded/integrator-form/LibraryCreationView", () => ({
    __esModule: true,
    LibraryCreationView: ({ isCreateDisabled, embedded }: any) => (
        <div>[library form{embedded ? ", embedded" : ""}{isCreateDisabled ? ", Create disabled" : ""}]</div>
    ),
}));

import { CreateProjectChooser } from "../../../../../../views/BI/ProjectForm/embedded/integrator-form/CreateProjectChooser";
import type { ProjectDestinationValues } from "../../../../../../views/BI/ProjectForm/embedded/integrator-form/shared/ProjectDestinationForm";

/** What a user entered, for a new project and for adding into an existing one. */
const NEW_PROJECT: ProjectDestinationValues = {
    projectName: "Shop",
    location: "/home/user/integrations",
    directoryName: "shop",
    projectPath: "/home/user/integrations/shop",
    newProject: true,
    isLibrary: false,
    integrationName: "Order Service",
    packageName: "order_service",
    artifactDirectoryName: "order-service",
    orgName: "acme",
    orgHandle: "acme",
    version: "1.2.0",
};
const INTO_EXISTING: ProjectDestinationValues = {
    ...NEW_PROJECT,
    newProject: false,
    orgName: "",
    version: "",
};

describe("CreateProjectChooser", () => {
    let container: HTMLDivElement;
    let root: Root;
    let biWsClient: { createIntegration: jest.Mock };

    beforeEach(() => {
        mockDestinationProps = undefined;
        biWsClient = { createIntegration: jest.fn(async (): Promise<void> => undefined) };
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    function renderChooser(props: { ballerinaUnavailable?: boolean; workspaceSupportPending?: boolean } = {}) {
        act(() => {
            root.render(<CreateProjectChooser biWsClient={biWsClient as any} {...props} />);
        });
    }

    it.each([
        ["a new project", NEW_PROJECT],
        ["an existing project", INTO_EXISTING],
    ])("Create sends an empty integration with everything entered, into %s", async (_case, values) => {
        renderChooser();
        await act(async () => { await mockDestinationProps.onSubmit(values); });

        expect(biWsClient.createIntegration).toHaveBeenCalledTimes(1);
        const sent = biWsClient.createIntegration.mock.calls[0][0];
        // No artifact: the extension creates an empty integration package.
        expect(Object.keys(sent)).toEqual(["project"]);
        expect(sent.project).toEqual({
            integrationName: values.integrationName,
            packageName: values.packageName,
            // The project's own folder; the package goes in its own folder inside it.
            projectPath: values.projectPath,
            directoryName: values.artifactDirectoryName,
            newProject: values.newProject,
            workspaceName: values.projectName,
            // Empty optional fields are left to the extension's defaults rather than sent as "".
            orgName: values.orgName || undefined,
            orgHandle: values.orgHandle,
            version: values.version || undefined,
        });
    });

    it("lets a failed create reach the form, which shows the error", async () => {
        biWsClient.createIntegration.mockRejectedValueOnce(new Error("A project already exists at the selected location"));
        renderChooser();
        await expect(mockDestinationProps.onSubmit(NEW_PROJECT)).rejects.toThrow("already exists");
        expect(mockDestinationProps.submitErrorPrefix).toBe("Failed to create the integration.");
    });

    it.each([
        [{}, false, undefined],
        [{ ballerinaUnavailable: true }, true, "Ballerina distribution is not set up. Use Configure to set it up."],
        [{ workspaceSupportPending: true }, true, "Finishing start-up…"],
        [{ ballerinaUnavailable: true, workspaceSupportPending: true }, true, "Ballerina distribution is not set up. Use Configure to set it up."],
    ])("with %j, Create disabled is %s", (props, disabled, tooltip) => {
        renderChooser(props);
        expect(!!mockDestinationProps.submitDisabled).toBe(disabled);
        expect(mockDestinationProps.submitDisabledTooltip).toBe(tooltip);
    });

    it.each([
        [true, false, false],
        [false, false, true],
        [true, true, true],
    ])("library route: when the destination can proceed is %s and support is pending is %s, Create disabled is %s",
        (canProceed, workspaceSupportPending, disabled) => {
            renderChooser({ workspaceSupportPending });
            act(() => {
                root.render(<>{mockDestinationProps.renderLibraryRoute({ projectContext: { projectPath: NEW_PROJECT.projectPath }, canProceed })}</>);
            });
            expect(container.textContent).toBe(`[library form, embedded${disabled ? ", Create disabled" : ""}]`);
        });

    it("offers both starting points and the signed-in user's organizations", () => {
        renderChooser();
        expect(container.textContent).toContain("Create a Project");
        expect(mockDestinationProps.showStartingPoint).toBe(true);
        expect(mockDestinationProps.organizations).toBe(mockOrganizations);
        expect(mockDestinationProps.wsClient).toEqual({ kind: "host client" });
    });
});

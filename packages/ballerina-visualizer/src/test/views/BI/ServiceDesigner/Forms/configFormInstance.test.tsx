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

// The service and listener forms of the service configure view are saved by the view's own Save Changes, outside the
// side-panel form, which then cannot tell the saved edits from unsaved ones. When the view reloads what it saved, each
// form starts a fresh side-panel form on it, so the form no longer reports the saved edits as unsaved changes: the
// extension asks before leaving a form that holds unsaved changes, which blocked opening the saved HTTP service from
// the project explorer (wso2/product-integrator#3164).

import React from "react";
import type { ConfigProperties, ListenerModel, ServiceModel } from "@wso2/ballerina-core";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    getPrimaryInputType: (types?: { fieldType: string }[]) => types?.[0],
    toDisplayPath: (path: string) => path,
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Typography: ({ children }: any) => require("react").createElement("div", null, children),
    ProgressRing: (): null => null,
}));

jest.mock("../../../../../components/FormHeader", () => ({ __esModule: true, FormHeader: (): null => null }));
jest.mock("../../../../../utils/bi", () => ({ __esModule: true, getImportsForProperty: (): undefined => undefined }));

// Each mount of the side-panel form, with the value it starts from
const mockMounts: string[] = [];
jest.mock("../../../../../views/BI/Forms/ArtifactForm", () => {
    const { createElement, useEffect } = require("react");
    const MockArtifactForm = (props: any) => {
        useEffect(() => {
            mockMounts.push(props.fields[0]?.value);
        }, []);
        return createElement("div", { "data-testid": "artifact-form" });
    };
    return { __esModule: true, ArtifactForm: MockArtifactForm, default: MockArtifactForm };
});

import { TestRpcContext } from "../../../../rpcHarness";
import ServiceConfigForm from "../../../../../views/BI/ServiceDesigner/Forms/ServiceConfigForm";
import { ListenerConfigForm } from "../../../../../views/BI/ServiceDesigner/Forms/ListenerConfigForm";

(global as any).IS_REACT_ACT_ENVIRONMENT = true;
// The forms are written for the automatic JSX runtime; tests compile JSX against a global React
(globalThis as unknown as { React: typeof React }).React = React;

const rpcClient = {
    getVisualizerRpcClient: () => ({ joinProjectPath: async () => ({ filePath: "/project/main.bal" }) }),
    getBIDiagramRpcClient: () => ({ getEndOfFile: async () => ({ line: 10, offset: 0 }) }),
};

const property = (key: string, value: string): ConfigProperties => ({
    [key]: {
        metadata: { label: key, description: "" },
        value,
        types: [{ fieldType: "SERVICE_PATH", selected: true }],
        enabled: true,
        editable: true,
        optional: false,
        advanced: false,
    },
});

// What the language server sends for a model, besides its properties
const artifact = {
    id: 0,
    moduleName: "http",
    orgName: "ballerina",
    version: "2.0.0",
    packageName: "http",
    listenerProtocol: "http",
    icon: "",
};

const serviceModel = (path: string): ServiceModel => ({
    ...artifact,
    name: "HTTP Service",
    type: "http",
    properties: property("basePath", path),
});

const listenerModel = (port: string): ListenerModel => ({
    ...artifact,
    name: "httpListener",
    type: "http",
    displayName: "HTTP Listener",
    documentation: "",
    properties: property("port", port),
});

const flush = async () => {
    for (let i = 0; i < 5; i++) {
        await act(async (): Promise<void> => undefined);
    }
};

const inRpc = (ui: React.ReactNode) => <TestRpcContext.Provider value={{ rpcClient }}>{ui}</TestRpcContext.Provider>;

let container: HTMLDivElement;
let root: Root;
const render = async (ui: React.ReactNode) => {
    await act(async () => {
        root.render(inRpc(ui));
    });
    await flush();
};

describe("service configure view forms — a reloaded save", () => {
    beforeEach(() => {
        mockMounts.length = 0;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("INVARIANT: the service form starts a fresh form on each service it loads", async () => {
        const onChange = jest.fn();
        await render(
            <ServiceConfigForm serviceModel={serviceModel("/sample")} onSubmit={jest.fn()} onChange={onChange} />);
        expect(mockMounts).toEqual(["/sample"]);

        await render(
            <ServiceConfigForm serviceModel={serviceModel("/editedSample1")} onSubmit={jest.fn()} onChange={onChange} />);
        expect(mockMounts).toEqual(["/sample", "/editedSample1"]);
    });

    it("INVARIANT: the listener form starts a fresh form on each listener it loads", async () => {
        const onChange = jest.fn();
        await render(
            <ListenerConfigForm listenerModel={listenerModel("8080")} filePath="/project/main.bal" onSubmit={jest.fn()}
                onChange={onChange} />);
        expect(mockMounts).toEqual(["8080"]);

        await render(
            <ListenerConfigForm listenerModel={listenerModel("9090")} filePath="/project/main.bal" onSubmit={jest.fn()}
                onChange={onChange} />);
        expect(mockMounts).toEqual(["8080", "9090"]);
    });

    it("keeps the form across a re-render that loads nothing new", async () => {
        const model = serviceModel("/sample");
        await render(<ServiceConfigForm serviceModel={model} onSubmit={jest.fn()} />);
        await render(<ServiceConfigForm serviceModel={model} onSubmit={jest.fn()} isSaving={true} />);
        expect(mockMounts).toEqual(["/sample"]);
    });
});

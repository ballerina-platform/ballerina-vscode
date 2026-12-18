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

// L2: the library overview draws its section icons at the size the rest of the UI draws them. A glyph without the
// padding of the `bi-*` icons (GLYPH_SCALE) has to be scaled down wherever it is drawn, or it looks larger than its
// neighbours — `configurable-icon` on the Configurations card did.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

// artifactCards builds JSX at module load, before any component renders.
(globalThis as any).React = React;

// The core barrel pulls in ESM-only LS transport modules that jest cannot load; only its enums are read here.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    DIRECTORY_MAP: jest.requireActual("../../../../../../ballerina-core/src/interfaces/bi").DIRECTORY_MAP,
    EVENT_TYPE: { OPEN_VIEW: "OPEN_VIEW" },
    MACHINE_VIEW: {},
    VISIBILITY: { PUBLIC: "PUBLIC" },
    ProductMode: jest.requireActual("../../../../../../ballerina-core/src/state-machine-types").ProductMode,
    seededProductMode: (): undefined => undefined,
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// Icon renders its name and the iconSx it was given, which is all these assertions read.
jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Icon: ({ name, iconSx }: any) => <i data-icon={name} data-icon-sx={JSON.stringify(iconSx ?? {})} />,
    Codicon: (): null => null,
    Button: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
    Typography: ({ children }: any) => <div>{children}</div>,
    ThemeColors: { PRIMARY: "#000", ON_SURFACE: "#000", SURFACE_BRIGHT: "#fff", OUTLINE_VARIANT: "#ccc" },
}));

jest.mock("@wso2/bi-diagram", () => ({ __esModule: true, DurableAgentIcon: (): null => null }));

jest.mock("@vscode/webview-ui-toolkit/react", () => ({
    __esModule: true,
    VSCodeLink: ({ children, onClick }: any) => <a onClick={onClick}>{children}</a>,
}));
jest.mock("../../../../components/Markdown", () => ({ __esModule: true, Markdown: (): null => null }));

import { DIRECTORY_MAP, ProjectStructure } from "@wso2/ballerina-core";
import { TestRpcContext } from "../../../rpcHarness";
import { LibraryOverview } from "../../../../views/BI/PackageOverview/LibraryOverview";
import { GLYPH_SCALE, glyphScaleSx } from "../../../../views/BI/components/glyphScale";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// LibraryOverview is written for the automatic JSX runtime; jest compiles it with the classic one.
(globalThis as unknown as { React: typeof React }).React = React;

const rpcClient = {
    getBIDiagramRpcClient: () => ({ getReadmeContent: () => Promise.resolve({ content: "" }) }),
    getCommonRpcClient: () => ({ experimentalEnabled: () => Promise.resolve(true) }),
    getVisualizerRpcClient: () => ({ openView: (): void => undefined }),
    onProjectContentUpdated: (): void => undefined,
};

// One artifact in every directory, so every section card is on screen.
const projectStructure = {
    projectName: "my_library",
    isLibrary: true,
    directoryMap: Object.fromEntries(Object.values(DIRECTORY_MAP).map((key) => [key, [{ id: `${key}-1`, name: `${key}1` }]])),
} as unknown as ProjectStructure;

describe("LibraryOverview section icons", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(async () => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <LibraryOverview projectStructure={projectStructure} isNPSupported={true} projectPath="/ws/lib"
                        onRefresh={(): void => undefined} />
                </TestRpcContext.Provider>
            );
        });
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const icons = () => Array.from(container.querySelectorAll("i[data-icon]")).map((el) => ({
        name: el.getAttribute("data-icon"),
        sx: JSON.parse(el.getAttribute("data-icon-sx")),
    }));

    it("draws every section icon with its glyph correction, and no other icon scaled", () => {
        expect(icons().length).toBeGreaterThan(0);
        for (const { name, sx } of icons()) {
            const scale = GLYPH_SCALE[name];
            expect({ name, transform: sx.transform }).toEqual({ name, transform: scale ? `scale(${scale})` : undefined });
        }
    });

    it.each(Object.keys(GLYPH_SCALE))("draws %s smaller, as everywhere else", (iconName) => {
        const drawn = icons().filter((icon) => icon.name === iconName);
        expect(drawn.length).toBeGreaterThan(0);
        drawn.forEach(({ sx }) => expect(sx).toMatchObject(glyphScaleSx(iconName)));
    });
});

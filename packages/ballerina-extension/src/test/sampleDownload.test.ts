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

// Modules that common/utils imports but the download does not use.
jest.mock("../stateMachine", () => ({ StateMachine: {} }));
jest.mock("../utils", () => ({}));
jest.mock("../rpc-managers/bi-diagram/utils", () => ({}));
jest.mock("../utils/bi", () => ({}));
jest.mock("@wso2/ballerina-core", () => ({ PROJECT_KIND: {} }));

import * as fs from "fs";
import * as http from "http";
import { AddressInfo } from "net";
import * as os from "os";
import * as path from "path";
import { window } from "vscode";
import { handleDownloadFile } from "../rpc-managers/common/utils";

const progress = { report: () => undefined };

describe("handleDownloadFile", () => {
    let server: http.Server;
    let baseUrl: string;
    let dir: string;
    let file: string;

    beforeAll(() => new Promise<void>((resolve) => {
        server = http.createServer((req, res) => {
            if (req.url === "/sample.zip") {
                res.end("zip bytes");
            } else if (req.url === "/endless.zip") {
                // Sends a chunk every 10 ms until the client goes away.
                res.writeHead(200, { "Content-Length": String(100 * 1024 * 1024) });
                const timer = setInterval(() => res.write(Buffer.alloc(1024)), 10);
                res.on("close", () => clearInterval(timer));
            } else {
                res.statusCode = 404;
                res.end();
            }
        });
        server.listen(0, "127.0.0.1", () => {
            baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
            resolve();
        });
    }));
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "download-"));
        file = path.join(dir, "sample.zip.part");
    });
    afterEach(() => {
        jest.restoreAllMocks();
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it("writes the whole response to the file", async () => {
        await handleDownloadFile(`${baseUrl}/sample.zip`, file, progress);

        expect(fs.readFileSync(file, "utf-8")).toBe("zip bytes");
    });

    it("rejects on a missing file, and creates nothing", async () => {
        await expect(handleDownloadFile(`${baseUrl}/missing.zip`, file, progress)).rejects.toThrow("404");

        expect(fs.existsSync(file)).toBe(false);
    });

    it("stops the transfer when cancelled, and shows no error", async () => {
        const showError = jest.spyOn(window, "showErrorMessage");
        const abort = new AbortController();
        const download = handleDownloadFile(`${baseUrl}/endless.zip`, file, progress, abort.signal);
        // Cancel only once the transfer has written bytes to the file.
        while (!(fs.existsSync(file) && fs.statSync(file).size > 0)) {
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
        const cancelled = Date.now();
        abort.abort();

        await expect(download).rejects.toThrow();

        expect(Date.now() - cancelled).toBeLessThan(2000);
        expect(showError).not.toHaveBeenCalled();
        // Nothing is written after the rejection.
        const size = fs.statSync(file).size;
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(fs.statSync(file).size).toBe(size);
    });
});

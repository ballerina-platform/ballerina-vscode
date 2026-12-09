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

import * as net from "net";
import * as os from "os";

import { TraceServer } from "../features/tracing/trace-server";
import { escapeMarkdown } from "../features/tracing/utils";

const PORT = 59591;

function canConnect(host: string, port = PORT): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port });
        // Resolve false on a host that drops the connection instead of refusing it.
        socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
        socket.once("connect", () => { socket.destroy(); resolve(true); });
        socket.once("error", () => resolve(false));
    });
}

const ipv6Loopback = Object.values(os.networkInterfaces()).flat()
    .some((i) => i && i.family === "IPv6" && i.internal && i.address === "::1");

describe("trace server", () => {
    beforeAll(() => TraceServer.start(PORT));
    afterAll(() => TraceServer.stop());

    it("accepts connections on the IPv4 loopback address", async () => {
        expect(await canConnect("127.0.0.1")).toBe(true);
    });

    // Skipped, and reported as skipped, on a machine without IPv6 loopback.
    (ipv6Loopback ? it : it.skip)("accepts connections on the IPv6 loopback address", async () => {
        expect(await canConnect("::1")).toBe(true);
    });

    const external = Object.values(os.networkInterfaces()).flat()
        .find((i) => i && i.family === "IPv4" && !i.internal);

    // Skipped, and reported as skipped, on a machine with no non-loopback interface.
    (external ? it : it.skip)("does not accept connections on other interfaces", async () => {
        expect(await canConnect(external!.address)).toBe(false);
    });
});

describe("trace server, port taken on 127.0.0.1", () => {
    let blocker: net.Server;

    beforeAll(() => new Promise<void>((resolve) => {
        blocker = net.createServer().listen(PORT + 1, "127.0.0.1", resolve);
    }));
    afterAll(() => new Promise<void>((resolve) => blocker.close(() => resolve())));

    it("fails to start and leaves nothing listening", async () => {
        await expect(TraceServer.start(PORT + 1)).rejects.toThrow("EADDRINUSE");
        expect(TraceServer.isRunning()).toBe(false);
        expect(await canConnect("::1", PORT + 1)).toBe(false);
    });
});

(ipv6Loopback ? describe : describe.skip)("trace server, port taken on ::1", () => {
    let blocker: net.Server;

    beforeAll(() => new Promise<void>((resolve) => {
        blocker = net.createServer().listen(PORT + 2, "::1", resolve);
    }));
    afterAll(() => new Promise<void>((resolve) => blocker.close(() => resolve())));

    it("fails to start and leaves nothing listening", async () => {
        await expect(TraceServer.start(PORT + 2)).rejects.toThrow("EADDRINUSE");
        expect(TraceServer.isRunning()).toBe(false);
        expect(await canConnect("127.0.0.1", PORT + 2)).toBe(false);
    });
});

describe("escapeMarkdown", () => {
    it("escapes link syntax so the text renders literally", () => {
        expect(escapeMarkdown("[open](command:x.y)")).toBe("\\[open\\]\\(command\\:x\\.y\\)");
    });

    it("escapes table pipes and keeps the text on one line", () => {
        expect(escapeMarkdown("a|b\nc")).toBe("a\\|b c");
        expect(escapeMarkdown("a\r\nb\rc")).toBe("a b c");
    });

    it("escapes the URL scheme so a bare URL is not turned into a link", () => {
        expect(escapeMarkdown("https://example.com")).toBe("https\\://example\\.com");
    });

    it("escapes ampersands so entities render literally", () => {
        expect(escapeMarkdown("a &amp; b")).toBe("a \\&amp; b");
    });

    it("leaves plain text unchanged", () => {
        expect(escapeMarkdown("service name 42")).toBe("service name 42");
    });
});

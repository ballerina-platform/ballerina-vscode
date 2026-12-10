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

import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { extractArchive, extractSampleFolder, resolveArchiveEntryPath, SampleFolderExistsError } from "../utils/archive";

// A plain copy of fs, so the tests can replace renameSync on it. The real module's properties cannot be redefined.
jest.mock("fs", () => ({ ...jest.requireActual("fs") }));
const mockableFs: typeof fs = jest.requireMock("fs");

const root = path.resolve("/tmp/samples");

describe("resolveArchiveEntryPath", () => {
    it("resolves entries inside the root", () => {
        expect(resolveArchiveEntryPath(root, "sample/main.bal")).toBe(path.join(root, "sample", "main.bal"));
        expect(resolveArchiveEntryPath(root, "sample/")).toBe(path.join(root, "sample"));
        expect(resolveArchiveEntryPath(root, "sample/../other.bal")).toBe(path.join(root, "other.bal"));
    });

    it("rejects entries that leave the root", () => {
        expect(resolveArchiveEntryPath(root, "../outside.txt")).toBeUndefined();
        expect(resolveArchiveEntryPath(root, "sample/../../outside.txt")).toBeUndefined();
        expect(resolveArchiveEntryPath(root, path.resolve("/etc/passwd"))).toBeUndefined();
    });

    it("rejects a sibling folder whose name starts with the root name", () => {
        expect(resolveArchiveEntryPath(root, "../samples-other/x.bal")).toBeUndefined();
    });
});

function crc32(data: Buffer): number {
    let crc = 0xffffffff;
    for (const byte of data) {
        crc ^= byte;
        for (let k = 0; k < 8; k++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
}

// Writes an uncompressed zip with the entry names exactly as given. Zip libraries clean up names
// such as "../x", so they cannot build the archives these tests need.
function writeZip(file: string, entries: [string, string][]): void {
    const local: Buffer[] = [];
    const central: Buffer[] = [];
    let offset = 0;
    for (const [name, text] of entries) {
        const nameBuf = Buffer.from(name);
        const data = Buffer.from(text);
        const crc = crc32(data);
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50, 0);
        header.writeUInt16LE(20, 4);
        header.writeUInt32LE(crc, 14);
        header.writeUInt32LE(data.length, 18);
        header.writeUInt32LE(data.length, 22);
        header.writeUInt16LE(nameBuf.length, 26);
        const entry = Buffer.alloc(46);
        entry.writeUInt32LE(0x02014b50, 0);
        entry.writeUInt16LE(20, 4);
        entry.writeUInt16LE(20, 6);
        entry.writeUInt32LE(crc, 16);
        entry.writeUInt32LE(data.length, 20);
        entry.writeUInt32LE(data.length, 24);
        entry.writeUInt16LE(nameBuf.length, 28);
        entry.writeUInt32LE(offset, 42);
        local.push(header, nameBuf, data);
        central.push(entry, nameBuf);
        offset += header.length + nameBuf.length + data.length;
    }
    const centralBuf = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    fs.writeFileSync(file, Buffer.concat([...local, centralBuf, end]));
}

describe("extractArchive", () => {
    let dir: string;
    let dest: string;
    let zip: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "archive-"));
        dest = path.join(dir, "dest");
        zip = path.join(dir, "sample.zip");
        fs.mkdirSync(dest);
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it("extracts every entry under the destination", async () => {
        writeZip(zip, [["sample/", ""], ["sample/main.bal", "main"], ["sample/lib/", ""], ["sample/lib/util.bal", "util"]]);

        await extractArchive(zip, dest);

        expect(fs.readFileSync(path.join(dest, "sample", "main.bal"), "utf-8")).toBe("main");
        expect(fs.readFileSync(path.join(dest, "sample", "lib", "util.bal"), "utf-8")).toBe("util");
    });

    it("rejects an entry that leaves the destination, and writes nothing outside it or after it", async () => {
        writeZip(zip, [["sample/main.bal", "main"], ["../outside.txt", "evil"], ["sample/after.bal", "after"]]);

        await expect(extractArchive(zip, dest)).rejects.toThrow('Invalid entry path "../outside.txt"');

        expect(fs.existsSync(path.join(dir, "outside.txt"))).toBe(false);
        expect(fs.existsSync(path.join(dest, "sample", "after.bal"))).toBe(false);
    });

    it("rejects a file that is not a zip archive", async () => {
        fs.writeFileSync(zip, "not a zip");

        await expect(extractArchive(zip, dest)).rejects.toThrow("Failed to parse zip file");
    });

    // /dev/fd lists the open files on Linux and macOS.
    (fs.existsSync("/dev/fd") ? it : it.skip)("closes a bad archive before it rejects", async () => {
        // Larger than one read chunk, so the parser fails before the file is read to the end.
        fs.writeFileSync(zip, Buffer.alloc(300000, "<html>"));
        const openFiles = () => fs.readdirSync("/dev/fd").length;
        const before = openFiles();

        await expect(extractArchive(zip, dest)).rejects.toThrow("Failed to parse zip file");
        expect(openFiles()).toBe(before);
    });

    it("rejects a zip that ends in the middle of an entry", async () => {
        writeZip(zip, [["sample/main.bal", "x".repeat(1000)]]);
        fs.truncateSync(zip, 200);

        await expect(extractArchive(zip, dest)).rejects.toThrow("Failed to parse zip file");
    });

    it("rejects an entry name that the file system rejects, and settles", async () => {
        writeZip(zip, [["sample/bad\u0000.bal", "x"], ["sample/ok.bal", "y"]]);

        await expect(extractArchive(zip, dest)).rejects.toThrow("Failed to write file");
    });

    it("rejects a missing archive", async () => {
        await expect(extractArchive(path.join(dir, "missing.zip"), dest)).rejects.toThrow("Failed to read zip file");
    });
});

describe("extractSampleFolder", () => {
    let dir: string;
    let parent: string;
    let zip: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "sample-"));
        parent = path.join(dir, "downloads");
        zip = path.join(dir, "sample.zip");
        fs.mkdirSync(parent);
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it("moves the sample folder into place and writes nothing else to the parent", async () => {
        writeZip(zip, [["sample/main.bal", "main"], ["README.md", "readme"], ["other/x.bal", "x"]]);

        await extractSampleFolder(zip, parent, "sample");

        expect(fs.readdirSync(parent)).toEqual(["sample"]);
        expect(fs.readFileSync(path.join(parent, "sample", "main.bal"), "utf-8")).toBe("main");
    });

    it("leaves nothing in the parent when extraction fails", async () => {
        writeZip(zip, [["sample/main.bal", "x".repeat(1000)]]);
        fs.truncateSync(zip, 200);

        await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow("Failed to parse zip file");
        expect(fs.readdirSync(parent)).toEqual([]);
    });

    it("rejects an archive without the sample folder", async () => {
        writeZip(zip, [["other/main.bal", "main"]]);

        await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow('has no "sample" folder');
        expect(fs.readdirSync(parent)).toEqual([]);
    });

    it.each(["../sample", "a/b", "a\\b", "..", "."])("rejects the sample name %j and writes nothing", async (name) => {
        writeZip(zip, [["sample/main.bal", "main"]]);

        await expect(extractSampleFolder(zip, parent, name)).rejects.toThrow("Invalid sample name");
        expect(fs.readdirSync(parent)).toEqual([]);
        expect(fs.readdirSync(dir).sort()).toEqual(["downloads", "sample.zip"]);
    });

    it("rejects an archive whose sample is a file, not a folder", async () => {
        writeZip(zip, [["sample", "not a folder"]]);

        await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow('has no "sample" folder');
        expect(fs.readdirSync(parent)).toEqual([]);
    });

    it("does not touch a sample folder that already exists", async () => {
        fs.mkdirSync(path.join(parent, "sample"));
        fs.writeFileSync(path.join(parent, "sample", "mine.bal"), "mine");
        writeZip(zip, [["sample/main.bal", "main"]]);

        await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow(SampleFolderExistsError);
        expect(fs.readdirSync(parent)).toEqual(["sample"]);
        expect(fs.readdirSync(path.join(parent, "sample"))).toEqual(["mine.bal"]);
    });

    describe("when the move fails", () => {
        const renameSync = fs.renameSync;
        const errnoError = (code: string) => Object.assign(new Error(code), { code });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        it("rejects with SampleFolderExistsError if another run moved its folder into place first", async () => {
            writeZip(zip, [["sample/main.bal", "main"]]);
            jest.spyOn(mockableFs, "renameSync").mockImplementation(() => {
                fs.mkdirSync(path.join(parent, "sample"));
                throw errnoError("ENOTEMPTY");
            });

            await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow(SampleFolderExistsError);
            expect(fs.readdirSync(parent)).toEqual(["sample"]);
        });

        it("retries while the files are held, as antivirus does on Windows", async () => {
            writeZip(zip, [["sample/main.bal", "main"]]);
            const rename = jest.spyOn(mockableFs, "renameSync")
                .mockImplementationOnce(() => { throw errnoError("EPERM"); })
                .mockImplementationOnce(() => { throw errnoError("EBUSY"); })
                .mockImplementation(renameSync);

            await extractSampleFolder(zip, parent, "sample");

            expect(rename).toHaveBeenCalledTimes(3);
            expect(fs.readdirSync(parent)).toEqual(["sample"]);
        });

        it("keeps an empty folder that appears during a retry wait", async () => {
            writeZip(zip, [["sample/main.bal", "main"]]);
            const rename = jest.spyOn(mockableFs, "renameSync").mockImplementationOnce(() => {
                // Appears after this attempt fails, before the next one. A rename would replace it.
                setTimeout(() => fs.mkdirSync(path.join(parent, "sample")), 20);
                throw errnoError("EPERM");
            });

            await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow(SampleFolderExistsError);
            expect(rename).toHaveBeenCalledTimes(1);
            expect(fs.readdirSync(path.join(parent, "sample"))).toEqual([]);
        });

        it("gives up after a few attempts, and does not retry other errors", async () => {
            writeZip(zip, [["sample/main.bal", "main"]]);
            const held = jest.spyOn(mockableFs, "renameSync").mockImplementation(() => { throw errnoError("EACCES"); });
            await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow("EACCES");
            expect(held).toHaveBeenCalledTimes(5);

            held.mockReset().mockImplementation(() => { throw errnoError("EXDEV"); });
            await expect(extractSampleFolder(zip, parent, "sample")).rejects.toThrow("EXDEV");
            expect(held).toHaveBeenCalledTimes(1);
            expect(fs.readdirSync(parent)).toEqual([]);
        });
    });
});

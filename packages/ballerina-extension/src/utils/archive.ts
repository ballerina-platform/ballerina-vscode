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
import * as path from "path";
import * as unzipper from "unzipper";

/**
 * Returns the path an archive entry extracts to under `root`, or undefined if the entry
 * would land outside `root`, for example through `../` or an absolute path.
 */
export function resolveArchiveEntryPath(root: string, entryPath: string): string | undefined {
    const base = path.resolve(root);
    const target = path.resolve(base, entryPath);
    const prefix = base.endsWith(path.sep) ? base : base + path.sep;
    return target === base || target.startsWith(prefix) ? target : undefined;
}

/**
 * Extracts the zip archive at `zipPath` into `destDir`. Rejects on the first read, parse, or write error,
 * or on an entry whose path would land outside `destDir`, and skips the entries after it.
 * Settles only after the archive file and every file write it started have closed. On a read or parse error
 * it closes the writes still open, because unzipper does not end the entry it was reading, for example in a
 * truncated archive.
 */
export function extractArchive(zipPath: string, destDir: string): Promise<void> {
    return new Promise((resolve, reject) => {
        let failure: Error | undefined;
        let settled = false;
        const writes: Promise<void>[] = [];
        const openWrites = new Set<fs.WriteStream>();
        const fail = (message: string) => {
            failure = failure ?? new Error(message);
        };
        const settle = () => {
            if (settled) {
                return;
            }
            settled = true;
            // Piping does not close the archive file when the parser fails, or when it stops reading early.
            readStream.destroy();
            Promise.all(writes).then(() => (failure ? reject(failure) : resolve()));
        };

        const readStream = fs.createReadStream(zipPath);
        const parseStream = unzipper.Parse();
        // The caller may delete the archive on failure, which fails on Windows while the file is open.
        writes.push(new Promise((done) => readStream.on("close", () => done())));

        const abort = (message: string) => {
            fail(message);
            openWrites.forEach((writeStream) => writeStream.destroy());
            settle();
        };

        readStream.on("error", (error) => abort(`Failed to read zip file: ${error.message}`));
        parseStream.on("error", (error) => abort(`Failed to parse zip file. The file may be corrupted: ${error.message}`));

        parseStream.on("entry", (entry: unzipper.Entry) => {
            if (failure) {
                entry.autodrain();
                return;
            }

            const fullPath = resolveArchiveEntryPath(destDir, entry.path);
            if (!fullPath) {
                fail(`Invalid entry path "${entry.path}" in the archive.`);
                entry.autodrain();
                return;
            }
            const isDir = entry.type === "Directory";
            const directory = isDir ? fullPath : path.dirname(fullPath);

            try {
                fs.mkdirSync(directory, { recursive: true });
            } catch (error) {
                fail(`Failed to create directory "${directory}": ${error instanceof Error ? error.message : String(error)}`);
                entry.autodrain();
                return;
            }

            if (isDir) {
                return;
            }
            let writeStream: fs.WriteStream;
            try {
                // Throws synchronously for a path Node rejects, for example one with a NUL byte.
                writeStream = fs.createWriteStream(fullPath);
            } catch (error) {
                fail(`Failed to write file "${fullPath}": ${error instanceof Error ? error.message : String(error)}`);
                entry.autodrain();
                return;
            }
            writes.push(new Promise((done) => {
                openWrites.add(writeStream);
                writeStream.on("error", (error) => {
                    fail(`Failed to write file "${fullPath}": ${error.message}. This may be due to insufficient disk space or permission issues.`);
                    entry.autodrain();
                });
                entry.on("error", (error: Error) => {
                    fail(`Failed to extract entry "${entry.path}": ${error.message}`);
                    writeStream.destroy();
                });
                writeStream.on("close", () => {
                    openWrites.delete(writeStream);
                    done();
                });
                entry.pipe(writeStream);
            }));
        });

        parseStream.on("close", settle);
        readStream.pipe(parseStream);
    });
}

/** Returns whether `name` is a single folder name, with no path separator and not `.` or `..`. */
export function isSampleFolderName(name: string): boolean {
    return /^[^\\/\0]+$/.test(name) && name !== "." && name !== "..";
}

/** Thrown by `extractSampleFolder` when the sample folder already exists, for example from another run. */
export class SampleFolderExistsError extends Error {
    constructor(readonly folder: string) {
        super(`"${folder}" already exists.`);
        this.name = "SampleFolderExistsError";
    }
}

/**
 * Extracts the `name` folder of the zip archive at `zipPath` to `parentDir/name`. It extracts into a new
 * temporary folder in `parentDir` and moves `name` into place only on success, so a failed run leaves no
 * partial folder, and archive entries outside `name` are never written to `parentDir`.
 * Rejects with `SampleFolderExistsError`, and leaves the folder alone, if `parentDir/name` exists by the time
 * of the move.
 */
export async function extractSampleFolder(zipPath: string, parentDir: string, name: string): Promise<void> {
    if (!isSampleFolderName(name)) {
        throw new Error(`Invalid sample name "${name}".`);
    }
    const tempDir = fs.mkdtempSync(path.join(parentDir, `.${name}-`));
    try {
        await extractArchive(zipPath, tempDir);
        const extracted = path.join(tempDir, name);
        const target = path.join(parentDir, name);
        if (!fs.statSync(extracted, { throwIfNoEntry: false })?.isDirectory()) {
            throw new Error(`The sample archive has no "${name}" folder.`);
        }
        if (fs.existsSync(target)) {
            throw new SampleFolderExistsError(target);
        }
        await moveFolder(extracted, target);
    } finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (error) {
            console.error(`Failed to remove "${tempDir}":`, error);
        }
    }
}

const RENAME_ATTEMPTS = 5;
const RETRYABLE_RENAME_ERRORS = ["EPERM", "EACCES", "EBUSY"];

/**
 * Renames `from` to `to`. Rejects with `SampleFolderExistsError` if `to` exists before an attempt or when the
 * rename fails, for example because another run moved its folder into place after the caller checked.
 * On Linux and macOS a rename replaces an empty folder, so the check before each attempt keeps one that
 * appeared during a retry wait. Retries on EPERM, EACCES
 * and EBUSY for about a second, because on Windows antivirus or the search indexer can hold files just written.
 */
async function moveFolder(from: string, to: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
        if (fs.existsSync(to)) {
            throw new SampleFolderExistsError(to);
        }
        try {
            fs.renameSync(from, to);
            return;
        } catch (error) {
            if (fs.existsSync(to)) {
                throw new SampleFolderExistsError(to);
            }
            const code = (error as NodeJS.ErrnoException).code;
            if (attempt >= RENAME_ATTEMPTS || !RETRYABLE_RENAME_ERRORS.includes(code ?? "")) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, attempt * 100));
        }
    }
}

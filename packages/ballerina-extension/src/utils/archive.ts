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
 * Settles only after every file write it started has closed.
 */
export function extractArchive(zipPath: string, destDir: string): Promise<void> {
    return new Promise((resolve, reject) => {
        let failure: Error | undefined;
        let settled = false;
        const writes: Promise<void>[] = [];
        const fail = (message: string) => {
            failure = failure ?? new Error(message);
        };
        const settle = () => {
            if (settled) {
                return;
            }
            settled = true;
            Promise.all(writes).then(() => (failure ? reject(failure) : resolve()));
        };

        const readStream = fs.createReadStream(zipPath);
        const parseStream = unzipper.Parse();

        readStream.on("error", (error) => {
            fail(`Failed to read zip file: ${error.message}`);
            settle();
        });
        parseStream.on("error", (error) => {
            fail(`Failed to parse zip file. The file may be corrupted: ${error.message}`);
            settle();
        });

        parseStream.on("entry", (entry: unzipper.Entry) => {
            if (failure) {
                entry.autodrain();
                return;
            }

            const fullPath = resolveArchiveEntryPath(destDir, entry.path);
            if (!fullPath) {
                fail(`Invalid entry path "${entry.path}" in the sample archive.`);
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
            writes.push(new Promise((done) => {
                const writeStream = fs.createWriteStream(fullPath);
                writeStream.on("error", (error) => {
                    fail(`Failed to write file "${fullPath}": ${error.message}. This may be due to insufficient disk space or permission issues.`);
                    entry.autodrain();
                });
                entry.on("error", (error: Error) => {
                    fail(`Failed to extract entry "${entry.path}": ${error.message}`);
                    writeStream.destroy();
                });
                writeStream.on("close", () => done());
                entry.pipe(writeStream);
            }));
        });

        parseStream.on("close", settle);
        readStream.pipe(parseStream);
    });
}

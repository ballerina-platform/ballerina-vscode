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

const ACRONYMS = new Set([
    "ACL", "AMQP", "API", "CSV", "DNS", "FTP", "FTPS", "GRPC", "HTML", "HTTP", "HTTPS", "ID",
    "IMAP", "IP", "JDBC", "JMS", "JSON", "JWT", "LDAP", "MFA", "MQTT", "ODBC", "OTP", "PDF",
    "POP3", "RPC", "SFTP", "SMS", "SMTP", "SOAP", "SQL", "SSH", "SSO", "TCP", "TLS", "TTL",
    "UDP", "UI", "URI", "URL", "UUID", "WS", "WSS", "XML",
]);

// Words written in a casing of their own, neither all caps nor capitalized.
const CASED_WORDS = new Map([["OAUTH", "OAuth"], ["OAUTH2", "OAuth2"]]);

export interface FormatMethodNameOptions {
    casing?: "title" | "sentence";
}

/**
* Converts a camelCase or snake_case method name into a user-friendly display format.
*
* @param methodName - The raw method name (e.g., "basicAck", "'commit", "onMessage")
* @returns A formatted, human-readable name (e.g., "Basic Ack", "Commit", "On Message")
*
* @example
* formatMethodName("basicAck") // Returns "Basic Ack"
* formatMethodName("'commit") // Returns "Commit"
* formatMethodName("onMessage") // Returns "On Message"
* formatMethodName("HTTPRequest") // Returns "HTTP Request"
* formatMethodName("method2Call") // Returns "Method2 Call"
* formatMethodName("createPresignedUrl", { casing: "sentence" }) // Returns "Create presigned URL"
*/
export function formatMethodName(methodName: string, options?: FormatMethodNameOptions): string {
    // Handle null, undefined, or empty strings
    if (!methodName || typeof methodName !== "string") {
        return "";
    }

    // Remove leading special characters like apostrophes, underscores, etc.
    let cleaned = methodName.trim().replace(/^[^\w]+/, "");

    // Handle edge case where all characters were special
    if (!cleaned) {
        return methodName;
    }

    // Lower-case SCREAMING_SNAKE_CASE first so it doesn't all look like acronyms below.
    if (/^[A-Z0-9_]+$/.test(cleaned)) {
        cleaned = cleaned.toLowerCase();
    }

    // Convert camelCase and snake_case to space-separated words
    // This regex:
    // 1. Inserts space before uppercase letters that follow lowercase letters (camelCase)
    // 2. Inserts space before uppercase letters that are followed by lowercase (e.g., "HTTPRequest" -> "HTTP Request")
    // 3. Handles underscores by replacing them with spaces
    let formatted = cleaned
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2") // Insert space before uppercase after lowercase or digit
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2") // Insert space before last uppercase in sequence
        .replace(/\bO Auth/g, "OAuth") // except in OAuth, one word
        .replace(/_/g, " ") // Replace underscores with spaces
        .replace(/\s+/g, " ") // Normalize multiple spaces to single space
        .trim();

    const sentence = options?.casing === "sentence";

    const words = formatted.split(" ");
    const capitalized = words
        .filter((word) => word.length > 0) // Remove empty strings from split
        .map((word, index) => {
            const upper = word.toUpperCase();
            const cased = CASED_WORDS.get(upper);
            if (cased) {
                return cased;
            }
            if (word === upper || ACRONYMS.has(upper)) {
                return upper;
            }
            return sentence && index > 0
                ? word.toLowerCase()
                : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join(" ");

    return capitalized;
}

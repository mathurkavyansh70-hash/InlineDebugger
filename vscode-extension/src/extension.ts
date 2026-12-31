
import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";

import {
    parseHistory,
    Execution
} from "./historyParser";

const cache = new Map<string, {
    modified: number;
    size: number;
    executions: Execution[];
}>();

function loadHistory(filePath: string): Execution[] {

    const stat = fs.statSync(filePath);

    const cached = cache.get(filePath);

    if (
        cached &&
        cached.modified === stat.mtimeMs &&
        cached.size === stat.size
    ) {
        return cached.executions;
    }

    const executions = parseHistory(filePath);

    cache.set(filePath, {
        modified: stat.mtimeMs,
        size: stat.size,
        executions
    });

    return executions;
}

export function activate(
    context: vscode.ExtensionContext
) {

    console.log("Inline Debugger activated");

    const provider =
        vscode.languages.registerHoverProvider(
            {
                language: "java",
                scheme: "file"
            },
            {
                provideHover(document, position) {

                    if (document.isDirty) {
                        return;
                    }

                    const line = position.line + 1;

                    const className = path.basename(
                        document.fileName,
                        ".java"
                    );

                    const historyPath = path.join(
                        path.dirname(document.fileName),
                        "execution-history.jsonl"
                    );

                    if (!fs.existsSync(historyPath)) {
                        return;
                    }

                    try {

                        const executions =
                            loadHistory(historyPath);

                        const matches = executions.filter(
                            event =>
                                event.className === className &&
                                event.line === line
                        );

                        if (matches.length === 0) {
                            return;
                        }

                        const markdown =
                            new vscode.MarkdownString();

                        markdown.isTrusted = false;

                        markdown.appendMarkdown(
                            "### Inline Debugger\n\n"
                        );

                        markdown.appendText(
                            `Line ${line} | Executions: ${matches.length}`
                        );

                        markdown.appendMarkdown("\n\n");

                        const failed = matches.filter(
                            event => event.exception
                        );

                        if (failed.length > 0) {

                            markdown.appendMarkdown(
                                "**Execution failed**\n\n"
                            );

                            markdown.appendText(
                                failed[failed.length - 1]
                                    .exception!
                            );

                            markdown.appendMarkdown(
                                "\n\n"
                            );
                        }

                        const start = Math.max(
                            0, matches.length - 10
                        );

                        for (
                            let i = start;
                            i < matches.length;
                            i++
                        ) {

                            const event = matches[i];

                            markdown.appendMarkdown(
                                `---\n\n**Execution ${i + 1}**`
                            );

                            if (event.exception) {

                                markdown.appendMarkdown(
                                    " — FAILED"
                                );
                            }

                            markdown.appendMarkdown(
                                "\n\n"
                            );

                            const variables =
                                Object.entries(
                                    event.variables
                                );

                            if (variables.length > 0) {

                                const values = variables.map(
                                    ([name, value]) =>
                                        `${name} = ${value}`
                                );

                                markdown.appendCodeblock(
                                    values.join("\n"),
                                    "java"
                                );
                            }

                            if (event.exception) {

                                markdown.appendText(
                                    event.exception
                                );

                                markdown.appendMarkdown(
                                    "\n\n"
                                );
                            }
                        }

                        if (start > 0) {

                            markdown.appendText(
                                "Showing latest 10 executions."
                            );
                        }

                        return new vscode.Hover(
                            markdown,
                            document.lineAt(
                                position.line
                            ).range
                        );

                    } catch (error) {

                        console.error(
                            "Inline Debugger:", error
                        );

                        return;
                    }
                }
            }
        );

    context.subscriptions.push(provider);
}

export function deactivate() {
    cache.clear();
}


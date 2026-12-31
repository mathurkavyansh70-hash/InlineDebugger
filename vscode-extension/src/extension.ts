
import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";

import {
    parseHistory,
    Execution
} from "./historyParser";

import { runJava } from "./JavaRunner";

import {
    analyzeFailure,
    detectChanges
} from "./failureAnalyzer";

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

function getExecutions(
    document: vscode.TextDocument
): Execution[] {

    if (
        document.languageId !== "java" ||
        document.uri.scheme !== "file" ||
        document.isDirty
    ) {
        return [];
    }

    const className = path.basename(
        document.fileName, ".java"
    );

    const historyPath = path.join(
        path.dirname(document.fileName),
        "execution-history.jsonl"
    );

    if (!fs.existsSync(historyPath)) {
        return [];
    }

    try {

        const sourceStat = fs.statSync(document.fileName);
        const historyStat = fs.statSync(historyPath);

        if (sourceStat.mtimeMs > historyStat.mtimeMs) {
            return [];
        }

        return loadHistory(historyPath).filter(
            event => event.className === className
        );

    } catch {
        return [];
    }
}

export function activate(
    context: vscode.ExtensionContext
) {

    console.log("Inline Debugger activated");

    const output = vscode.window.createOutputChannel(
        "Inline Debugger"
    );

    const failureDecoration =
        vscode.window.createTextEditorDecorationType({

            isWholeLine: true,

            backgroundColor: "rgba(255, 60, 60, 0.10)",

            overviewRulerColor: "#ef4444",

            overviewRulerLane:
                vscode.OverviewRulerLane.Right,

            after: {
                contentText: "  ← Execution failed",
                color: "#ef4444",
                fontStyle: "italic"
            }
        });

    function refreshDecorations() {

        for (const editor of
            vscode.window.visibleTextEditors) {

            const executions = getExecutions(
                editor.document
            );

            const failedLines = new Set(
                executions
                    .filter(event => event.exception)
                    .map(event => event.line)
            );

            const decorations: vscode.DecorationOptions[] = [];

            for (const line of failedLines) {

                if (
                    line < 1 ||
                    line > editor.document.lineCount
                ) {
                    continue;
                }

                decorations.push({
                    range: editor.document.lineAt(
                        line - 1
                    ).range
                });
            }

            editor.setDecorations(
                failureDecoration,
                decorations
            );
        }
    }

    const runCommand =
        vscode.commands.registerCommand(
            "inlineDebugger.run",
            async () => {

                cache.clear();

                for (const editor of
                    vscode.window.visibleTextEditors) {

                    editor.setDecorations(
                        failureDecoration, []
                    );
                }

                await runJava(context, output);

                cache.clear();
                refreshDecorations();
            }
        );

    const provider =
        vscode.languages.registerHoverProvider(
            {
                language: "java",
                scheme: "file"
            },
            {
                provideHover(document, position) {

                    const line = position.line + 1;

                    const matches = getExecutions(
                        document
                    ).filter(
                        event => event.line === line
                    );

                    if (matches.length === 0) {
                        return;
                    }

                    const markdown =
                        new vscode.MarkdownString();

                    markdown.isTrusted = false;

                    const failed = matches.filter(
                        event => event.exception
                    );

                    markdown.appendMarkdown(
                        "### Inline Debugger\n\n"
                    );

                    markdown.appendMarkdown(
                        `**Line ${line}**\n\n`
                    );

                    markdown.appendMarkdown(
                        `Executions: **${matches.length}**  \n`
                        + `Recorded failures: **${failed.length}**\n\n`
                    );

                    if (failed.length > 0) {

                        const failure =
                            failed[failed.length - 1];

                        const failureNumber =
                            matches.indexOf(failure) + 1;

                        const analysis = analyzeFailure(
                            failure,
                            document.lineAt(
                                position.line
                            ).text
                        );

                        markdown.appendMarkdown(
                            "---\n\n"
                            + "### ❌ Execution Failed\n\n"
                            + `Failed execution: **#${failureNumber}**\n\n`
                        );

                        if (analysis) {

                            markdown.appendMarkdown(
                                "**Possible cause:** "
                            );

                            markdown.appendText(
                                analysis.title
                            );

                            markdown.appendMarkdown(
                                "\n\n"
                            );

                            markdown.appendText(
                                analysis.explanation
                            );

                            markdown.appendMarkdown(
                                "\n\n"
                            );

                            if (analysis.evidence.length > 0) {

                                markdown.appendCodeblock(
                                    analysis.evidence.join("\n"),
                                    "java"
                                );
                            }
                        }

                        markdown.appendText(
                            failure.exception!
                        );

                        markdown.appendMarkdown(
                            "\n\n"
                        );

                        markdown.appendMarkdown(
                            "**State before failure**\n\n"
                        );

                        markdown.appendCodeblock(
                            Object.entries(failure.variables)
                                .map(([name, value]) =>
                                    `${name} = ${value}`
                                )
                                .join("\n"),
                            "java"
                        );
                    }

                    markdown.appendMarkdown(
                        "---\n\n"
                        + "### Execution History\n\n"
                    );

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
                            `**Execution #${i + 1}**`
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
                            Object.entries(event.variables);

                        if (variables.length > 0) {

                            markdown.appendCodeblock(
                                variables
                                    .map(([name, value]) =>
                                        `${name} = ${value}`
                                    )
                                    .join("\n"),
                                "java"
                            );
                        }

                        if (i > 0) {

                            const changes = detectChanges(
                                matches[i - 1],
                                event
                            );

                            if (changes.length > 0) {

                                markdown.appendMarkdown(
                                    "**Changes since previous execution**\n\n"
                                );

                                markdown.appendCodeblock(
                                    changes.join("\n")
                                );
                            }
                        }

                        markdown.appendMarkdown(
                            "---\n\n"
                        );
                    }

                    if (start > 0) {

                        markdown.appendText(
                            "Showing latest 10 executions."
                        );
                    }

                    return new vscode.Hover(
                        markdown,
                        document.lineAt(position.line).range
                    );
                }
            }
        );

    context.subscriptions.push(
        output,
        runCommand,
        provider,
        failureDecoration,

        vscode.window.onDidChangeActiveTextEditor(
            refreshDecorations
        ),

        vscode.workspace.onDidSaveTextDocument(
            refreshDecorations
        ),

        vscode.workspace.onDidChangeTextDocument(
            refreshDecorations
        ),

        vscode.window.onDidChangeVisibleTextEditors(
            refreshDecorations
        )
    );

    refreshDecorations();
}

export function deactivate() {
    cache.clear();
}

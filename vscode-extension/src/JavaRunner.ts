
import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { spawn } from "child_process";

let running = false;

function execute(
    command: string,
    args: string[],
    cwd: string,
    output: vscode.OutputChannel
): Promise<number> {

    return new Promise((resolve, reject) => {

        const process = spawn(command, args, {
            cwd,
            shell: false,
            windowsHide: true
        });

        process.stdout.on("data", data => {
            output.append(data.toString());
        });

        process.stderr.on("data", data => {
            output.append(data.toString());
        });

        process.on("error", reject);

        process.on("close", code => {
            resolve(code ?? -1);
        });
    });
}

export async function runJava(
    context: vscode.ExtensionContext,
    output: vscode.OutputChannel
) {

    if (running) {
        vscode.window.showWarningMessage(
            "Inline Debugger is already running."
        );
        return;
    }

    const editor = vscode.window.activeTextEditor;

    if (!editor ||
        editor.document.languageId !== "java") {

        vscode.window.showWarningMessage(
            "Open a Java file first."
        );

        return;
    }

    const document = editor.document;

    if (document.uri.scheme !== "file") {
        vscode.window.showWarningMessage(
            "Save the Java file first."
        );
        return;
    }

    running = true;

    try {

        if (document.isDirty) {

            const saved = await document.save();

            if (!saved) {
                return;
            }
        }

        const filePath = document.fileName;
        const directory = path.dirname(filePath);

        const className = path.basename(
            filePath, ".java"
        );

        const historyPath = path.join(
            directory, "execution-history.jsonl"
        );

        const config = vscode.workspace
            .getConfiguration("inlineDebugger");

        const configuredPath = config.get<string>(
            "agentPath", ""
        );

        const agentPath = configuredPath ||
            path.resolve(
                context.extensionPath,
                "..",
                "debugger-engine",
                "target",
                "debugger-engine-1.0.0.jar"
            );

        if (!fs.existsSync(agentPath)) {

            vscode.window.showErrorMessage(
                "Inline Debugger agent JAR not found: "
                + agentPath
            );

            return;
        }

        output.clear();
        output.show(true);

        output.appendLine(
            "[InlineDebugger] Compiling " + className
        );

        // Remove previous execution history.
        if (fs.existsSync(historyPath)) {
            fs.unlinkSync(historyPath);
        }

        const compileCode = await execute(
            "javac",
            [
                "-g",
                "-Xprefer:source",
                "-sourcepath",
                directory,
                "-cp",
                directory,
                filePath
            ],
            directory,
            output
        );

        if (compileCode !== 0) {

            output.appendLine(
                "\n[InlineDebugger] Compilation failed."
            );

            vscode.window.showErrorMessage(
                "Java compilation failed."
            );

            return;
        }

        output.appendLine(
            "[InlineDebugger] Compilation successful"
        );

        output.appendLine(
            "[InlineDebugger] Starting execution...\n"
        );

        const exitCode = await execute(
            "java",
            [
                `-javaagent:${agentPath}=${className}`,
                "-cp",
                directory,
                className
            ],
            directory,
            output
        );

        output.appendLine(
            "\n[InlineDebugger] Exit code: " + exitCode
        );

        if (!fs.existsSync(historyPath)) {

            vscode.window.showWarningMessage(
                "Execution history was not generated."
            );

            return;
        }

        if (exitCode === 0) {

            vscode.window.showInformationMessage(
                "Execution complete. Hover over any recorded line."
            );

        } else {

            vscode.window.showWarningMessage(
                "Execution failed. Hover over recorded lines to investigate."
            );
        }

    } catch (error) {

        output.appendLine(
            "[InlineDebugger] " + String(error)
        );

        vscode.window.showErrorMessage(
            "Inline Debugger could not execute the program."
        );

    } finally {
        running = false;
    }
}

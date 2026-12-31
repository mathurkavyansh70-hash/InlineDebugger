
import * as fs from "fs";

export interface Execution {
    sequence: number;
    className: string;
    method: string;
    line: number;
    thread: string;
    variables: Record<string, string>;
    exception?: string;
}

export function parseHistory(
    filePath: string
): Execution[] {

    const executions: Execution[] = [];

    const eventMap = new Map<number, Execution>();

    const content = fs.readFileSync(
        filePath, "utf-8"
    );

    for (const rawLine of content.split(/\r?\n/)) {

        if (!rawLine.trim()) {
            continue;
        }

        try {

            const event = JSON.parse(rawLine);

            if (event.type === "LINE") {

                const execution: Execution = {
                    sequence: event.sequence,
                    className: event.class,
                    method: event.method,
                    line: event.line,
                    thread: event.thread,
                    variables: Object.create(null)
                };

                executions.push(execution);

                eventMap.set(
                    event.sequence, execution
                );
            }

            else if (event.type === "VARIABLE") {

                const execution = eventMap.get(
                    event.lineEvent
                );

                if (execution) {
                    execution.variables[event.name] =
                        event.value;
                }
            }

            else if (event.type === "EXCEPTION") {

                for (
                    let i = executions.length - 1;
                    i >= 0;
                    i--
                ) {

                    const execution = executions[i];

                    if (
                        execution.className === event.class &&
                        execution.method === event.method &&
                        execution.line === event.line &&
                        execution.thread === event.thread
                    ) {

                        execution.exception =
                            event.exception + ": "
                            + event.message;

                        break;
                    }
                }
            }

        } catch {
            // Ignore incomplete or invalid events.
        }
    }

    return executions;
}

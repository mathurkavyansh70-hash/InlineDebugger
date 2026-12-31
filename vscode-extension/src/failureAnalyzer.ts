
import { Execution } from "./historyParser";

export interface FailureAnalysis {
    title: string;
    explanation: string;
    evidence: string[];
}

export function analyzeFailure(
    execution: Execution,
    sourceLine: string
): FailureAnalysis | undefined {

    if (!execution.exception) {
        return undefined;
    }

    const exception = execution.exception;
    const variables = execution.variables;

    if (
        exception.includes("ArithmeticException") &&
        exception.includes("/ by zero")
    ) {

        const arrayDivision = sourceLine.match(
            /[/%]\s*(\w+)\s*\[\s*(\w+|\d+)\s*\]/
        );

        if (arrayDivision) {

            const arrayName = arrayDivision[1];
            const indexName = arrayDivision[2];

            const arrayValue = variables[arrayName];

            const indexValue =
                variables[indexName] ?? indexName;

            const index = Number(indexValue);

            if (
                arrayValue &&
                arrayValue.startsWith("[") &&
                arrayValue.endsWith("]") &&
                Number.isInteger(index) &&
                index >= 0
            ) {

                const elements = arrayValue
                    .slice(1, -1)
                    .split(",")
                    .map(value => value.trim());

                const element = elements[index];

                if (
                    element !== undefined &&
                    /^[-+]?0+$/.test(element)
                ) {

                    return {
                        title: "Division or remainder by zero",
                        explanation:
                            `The expression ${arrayName}[${indexName}] `
                            + `evaluates to zero at the recorded line entry.`,
                        evidence: [
                            `${indexName} = ${index}`,
                            `${arrayName}[${index}] = ${element}`
                        ]
                    };
                }
            }
        }

        const variableDivision = sourceLine.match(
            /[/%]\s*(\w+)\s*(?:;|\)|$)/
        );

        if (variableDivision) {

            const name = variableDivision[1];
            const value = variables[name];

            if (
                value !== undefined &&
                /^[-+]?0+$/.test(value)
            ) {

                return {
                    title: "Division or remainder by zero",
                    explanation:
                        `The recorded value of ${name} is zero.`,
                    evidence: [
                        `${name} = ${value}`
                    ]
                };
            }
        }

        return {
            title: "Division or remainder by zero",
            explanation:
                "An integer division or remainder operation "
                + "used zero as its divisor.",
            evidence: []
        };
    }

    if (exception.includes("ArrayIndexOutOfBoundsException")) {

        return {
            title: "Invalid array index",
            explanation:
                "An array was accessed using an index "
                + "outside its valid range.",
            evidence: [exception]
        };
    }

    if (exception.includes("NullPointerException")) {

        const nullVariables = Object.entries(variables)
            .filter(([, value]) => value === "null")
            .map(([name]) => `${name} = null`);

        return {
            title: "Null reference access",
            explanation:
                "The program attempted an operation "
                + "requiring a non-null reference.",
            evidence: nullVariables
        };
    }

    if (exception.includes("NumberFormatException")) {

        return {
            title: "Invalid numeric conversion",
            explanation:
                "A value could not be converted "
                + "into the requested numeric type.",
            evidence: [exception]
        };
    }

    return {
        title: "Runtime exception",
        explanation: exception,
        evidence: []
    };
}

export function detectChanges(
    previous: Execution,
    current: Execution
): string[] {

    const changes: string[] = [];

    for (const [name, value] of Object.entries(
        current.variables
    )) {

        const oldValue = previous.variables[name];

        if (
            oldValue !== undefined &&
            oldValue !== value
        ) {

            changes.push(
                `${name}: ${oldValue} → ${value}`
            );
        }
    }

    return changes;
}

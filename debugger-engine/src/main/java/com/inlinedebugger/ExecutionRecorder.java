
package com.inlinedebugger;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

public class ExecutionRecorder {

    private static BufferedWriter writer;
    private static long sequence = 0;

    public static void initialize() {

        try {
            writer = Files.newBufferedWriter(
                    Path.of("execution-history.jsonl"),
                    StandardCharsets.UTF_8
            );

            Runtime.getRuntime().addShutdownHook(
                    new Thread(ExecutionRecorder::close)
            );

            Thread.UncaughtExceptionHandler previous =
                    Thread.getDefaultUncaughtExceptionHandler();

            Thread.setDefaultUncaughtExceptionHandler(
                    (thread, error) -> {

                        recordException(thread, error);

                        if (previous != null) {
                            previous.uncaughtException(
                                    thread, error
                            );
                        } else {
                            error.printStackTrace();
                        }
                    }
            );

        } catch (IOException e) {
            System.err.println(
                    "[InlineDebugger] Initialization failed: " + e
            );
        }
    }

    public static synchronized void record(
            String className,
            String method,
            int line) {

        write(
                "{\"sequence\":" + (++sequence)
                + ",\"type\":\"LINE\""
                + ",\"class\":\"" + escape(className) + "\""
                + ",\"method\":\"" + escape(method) + "\""
                + ",\"line\":" + line
                + ",\"thread\":\""
                + escape(Thread.currentThread().getName())
                + "\"}"
        );
    }

    private static synchronized void recordException(
            Thread thread, Throwable error) {

        StackTraceElement[] stack = error.getStackTrace();

        StackTraceElement location =
                stack.length > 0 ? stack[0] : null;

        write(
                "{\"sequence\":" + (++sequence)
                + ",\"type\":\"EXCEPTION\""
                + ",\"exception\":\""
                + escape(error.getClass().getName()) + "\""
                + ",\"message\":\""
                + escape(String.valueOf(error.getMessage())) + "\""
                + ",\"class\":\""
                + escape(location == null ? "" :
                    location.getClassName()) + "\""
                + ",\"method\":\""
                + escape(location == null ? "" :
                    location.getMethodName()) + "\""
                + ",\"line\":"
                + (location == null ? -1 :
                    location.getLineNumber())
                + ",\"thread\":\""
                + escape(thread.getName()) + "\"}"
        );
    }

    private static void write(String event) {

        if (writer == null) return;

        try {
            writer.write(event);
            writer.newLine();
            writer.flush();

        } catch (IOException e) {
            System.err.println(
                    "[InlineDebugger] Recording failed"
            );
        }
    }

    private static String escape(String value) {

        StringBuilder result = new StringBuilder();

        for (char c : value.toCharArray()) {
            switch (c) {
                case '\\' -> result.append("\\\\");
                case '"' -> result.append("\\\"");
                case '\n' -> result.append("\\n");
                case '\r' -> result.append("\\r");
                case '\t' -> result.append("\\t");
                default -> {
                    if (c < 32) {
                        result.append(
                                String.format("\\u%04x", (int) c)
                        );
                    } else {
                        result.append(c);
                    }
                }
            }
        }

        return result.toString();
    }

    private static synchronized void close() {

        try {
            if (writer != null) {
                writer.close();
                writer = null;
            }
        } catch (IOException ignored) {
        }
    }
}

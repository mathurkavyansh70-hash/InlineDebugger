
package com.inlinedebugger;

import java.lang.instrument.Instrumentation;

public class DebugAgent {

    public static void premain(
            String agentArgs,
            Instrumentation instrumentation) {

        ExecutionRecorder.initialize();

        instrumentation.addTransformer(
                new ExecutionTransformer(agentArgs)
        );

        System.out.println("[InlineDebugger] Agent started");
    }
}

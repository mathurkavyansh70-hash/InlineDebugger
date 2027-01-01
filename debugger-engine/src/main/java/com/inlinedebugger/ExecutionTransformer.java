
package com.inlinedebugger;

import java.lang.instrument.ClassFileTransformer;
import java.security.ProtectionDomain;
import org.objectweb.asm.*;
import org.objectweb.asm.tree.*;
import org.objectweb.asm.tree.analysis.*;
import org.objectweb.asm.tree.analysis.Frame;

public class ExecutionTransformer
        implements ClassFileTransformer {

    private final String targetClass;

    private static final String RECORDER = "com/inlinedebugger/ExecutionRecorder";

    public ExecutionTransformer(String targetClass) {

        this.targetClass = targetClass == null || targetClass.isBlank()
                ? "Main"
                : targetClass.replace('.', '/');
    }

    @Override
    public byte[] transform(
            ClassLoader loader,
            String className,
            Class<?> classBeingRedefined,
            ProtectionDomain protectionDomain,
            byte[] classfileBuffer) {

        if (!targetClass.equals(className)) {

            if (className == null
                    || className.contains("/")
                    || targetClass.contains("/")
                    || loader != ClassLoader.getSystemClassLoader()
                    || protectionDomain == null
                    || protectionDomain.getCodeSource() == null) {
                return null;
            }

            try {
                var location = protectionDomain
                        .getCodeSource()
                        .getLocation();

                if (location == null
                        || !"file".equals(location.getProtocol())
                        || !java.nio.file.Files.isSameFile(
                                java.nio.file.Path.of(location.toURI()),
                                java.nio.file.Path.of("."))) {
                    return null;
                }

            } catch (Exception ignored) {
                return null;
            }
        }

        try {

            ClassReader reader = new ClassReader(classfileBuffer);

            ClassNode node = new ClassNode();

            reader.accept(node, ClassReader.SKIP_FRAMES);

            for (MethodNode method : node.methods) {

                if (method.name.equals("<init>")
                        || method.name.equals("<clinit>")
                        || method.instructions.size() == 0) {
                    continue;
                }

                instrumentMethod(node.name, method);
            }

            ClassWriter writer = new ClassWriter(
                    ClassWriter.COMPUTE_FRAMES
                            | ClassWriter.COMPUTE_MAXS);

            node.accept(writer);

            return writer.toByteArray();

        } catch (Exception e) {

            System.err.println(
                    "[InlineDebugger] Transformation failed: "
                            + e);

            return null;
        }
    }

    private void instrumentMethod(
            String owner,
            MethodNode method) throws AnalyzerException {

        Analyzer<BasicValue> analyzer = new Analyzer<>(new BasicInterpreter());

        Frame<BasicValue>[] frames = analyzer.analyze(owner, method);

        AbstractInsnNode[] instructions = method.instructions.toArray();

        java.util.Map<AbstractInsnNode, Integer> positions = new java.util.IdentityHashMap<>();

        for (int i = 0; i < instructions.length; i++) {
            positions.put(instructions[i], i);
        }

        for (int i = 0; i < instructions.length; i++) {

            if (!(instructions[i] instanceof LineNumberNode line)) {
                continue;
            }

            Frame<BasicValue> frame = frames[i];

            if (frame == null) {
                continue;
            }

            InsnList code = new InsnList();

            code.add(new LdcInsnNode(
                    owner.replace('/', '.')));

            code.add(new LdcInsnNode(method.name));
            code.add(new LdcInsnNode(line.line));

            code.add(new MethodInsnNode(
                    Opcodes.INVOKESTATIC,
                    RECORDER,
                    "record",
                    "(Ljava/lang/String;Ljava/lang/String;I)V",
                    false));

            if (method.localVariables != null) {

                for (LocalVariableNode local : method.localVariables) {

                    int start = positions.get(local.start);
                    int end = positions.get(local.end);

                    if (i < start || i >= end) {
                        continue;
                    }

                    if (local.name.equals("this")) {
                        continue;
                    }

                    if (local.index >= frame.getLocals()) {
                        continue;
                    }

                    BasicValue value = frame.getLocal(local.index);

                    if (value == null
                            || value == BasicValue.UNINITIALIZED_VALUE) {
                        continue;
                    }

                    Type type = Type.getType(local.desc);

                    if (!isCompatible(type, value)) {
                        continue;
                    }

                    code.add(new LdcInsnNode(local.name));

                    code.add(new VarInsnNode(
                            type.getOpcode(Opcodes.ILOAD),
                            local.index));

                    boxValue(code, type);

                    code.add(new MethodInsnNode(
                            Opcodes.INVOKESTATIC,
                            RECORDER,
                            "recordVariable",
                            "(Ljava/lang/String;Ljava/lang/Object;)V",
                            false));
                }
            }

            method.instructions.insert(line, code);
        }
    }

    private boolean isCompatible(
            Type type, BasicValue value) {

        return switch (type.getSort()) {

            case Type.BOOLEAN, Type.BYTE,
                    Type.CHAR, Type.SHORT, Type.INT ->
                value.equals(BasicValue.INT_VALUE);

            case Type.LONG ->
                value.equals(BasicValue.LONG_VALUE);

            case Type.FLOAT ->
                value.equals(BasicValue.FLOAT_VALUE);

            case Type.DOUBLE ->
                value.equals(BasicValue.DOUBLE_VALUE);

            case Type.ARRAY, Type.OBJECT ->
                value.isReference();

            default -> false;
        };
    }

    private void boxValue(InsnList code, Type type) {

        String wrapper = switch (type.getSort()) {

            case Type.BOOLEAN -> "Boolean";
            case Type.BYTE -> "Byte";
            case Type.CHAR -> "Character";
            case Type.SHORT -> "Short";
            case Type.INT -> "Integer";
            case Type.LONG -> "Long";
            case Type.FLOAT -> "Float";
            case Type.DOUBLE -> "Double";

            default -> null;
        };

        if (wrapper == null) {
            return;
        }

        String owner = "java/lang/" + wrapper;

        code.add(new MethodInsnNode(
                Opcodes.INVOKESTATIC,
                owner,
                "valueOf",
                "(" + type.getDescriptor() + ")L"
                        + owner + ";",
                false));
    }
}

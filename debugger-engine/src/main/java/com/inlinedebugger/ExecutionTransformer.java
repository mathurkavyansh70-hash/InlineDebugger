
package com.inlinedebugger;

import java.lang.instrument.ClassFileTransformer;
import java.security.ProtectionDomain;
import org.objectweb.asm.*;

public class ExecutionTransformer
        implements ClassFileTransformer {

    private final String targetClass;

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
            return null;
        }

        ClassReader reader = new ClassReader(classfileBuffer);

        ClassWriter writer = new ClassWriter(
                reader,
                ClassWriter.COMPUTE_FRAMES | ClassWriter.COMPUTE_MAXS);

        ClassVisitor visitor = new ClassVisitor(
                Opcodes.ASM9, writer) {

            @Override
            public MethodVisitor visitMethod(
                    int access,
                    String name,
                    String descriptor,
                    String signature,
                    String[] exceptions) {

                MethodVisitor mv = super.visitMethod(
                        access, name, descriptor,
                        signature, exceptions);

                return new MethodVisitor(Opcodes.ASM9, mv) {

                    @Override
                    public void visitLineNumber(
                            int line, Label start) {

                        super.visitLineNumber(line, start);

                        mv.visitLdcInsn(
                                className.replace('/', '.'));

                        mv.visitLdcInsn(name);
                        mv.visitLdcInsn(line);

                        mv.visitMethodInsn(
                                Opcodes.INVOKESTATIC,
                                "com/inlinedebugger/ExecutionRecorder",
                                "record",
                                "(Ljava/lang/String;Ljava/lang/String;I)V",
                                false);
                    }
                };
            }
        };

        reader.accept(visitor, ClassReader.SKIP_FRAMES);

        return writer.toByteArray();
    }
}

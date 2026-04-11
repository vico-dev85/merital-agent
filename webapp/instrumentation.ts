export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // @ts-expect-error Next.js Turbopack resolves this correctly at runtime
    await import('./instrumentation.node.ts');
  }
}

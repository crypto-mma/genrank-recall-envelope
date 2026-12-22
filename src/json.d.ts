// The snapshot is several megabytes; its shape is RecallSnapshot, so the compiler need not infer it from the file.
declare module '*.json' {
  const value: unknown;
  export default value;
}

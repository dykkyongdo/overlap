// Vitest (through Vite) can import a file's text with "?raw"; used by tests to read migrations.
declare module "*?raw" {
  const text: string;
  export default text;
}

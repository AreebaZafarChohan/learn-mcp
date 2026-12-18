/**
 * Vite's `?raw` imports return a file's text as a string, which is how the
 * primary-read guard reads source modules inside the Workers test runtime
 * (no filesystem access is assumed there).
 */
declare module "*?raw" {
  const content: string;
  export default content;
}

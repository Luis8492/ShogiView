// The build puts these files into main.js as base64 text. See esbuild.config.mjs.
declare module '*.gz' {
  const base64: string;
  export default base64;
}

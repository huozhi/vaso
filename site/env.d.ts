/// <reference types="node" />

declare module "*.css"

declare module "*.mjs" {
  const source: string
  export default source
}

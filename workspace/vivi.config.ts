import {defineConfig} from "vite"
import {fileURLToPath} from "node:url"
export default defineConfig({
  define:{"process.env.NODE_ENV":JSON.stringify("production")},
  resolve:{alias:{"@":fileURLToPath(new URL("./src",import.meta.url))}},
  build:{lib:{entry:"vivi.tsx",formats:["es"],fileName:()=>"vivi.js",cssFileName:"vivi"},
    rollupOptions:{output:{inlineDynamicImports:true}}}
})

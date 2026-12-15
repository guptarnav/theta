import { build } from 'vite'
await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    ssr: 'scripts/report-cli.ts',
    outDir: 'data-repo/scripts',
    emptyOutDir: false,
    rolldownOptions: { output: { entryFileNames: 'report.mjs', format: 'es' } },
    target: 'node20',
  },
  ssr: { noExternal: true },
})
console.log('built data-repo/scripts/report.mjs')

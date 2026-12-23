import { defineConfig } from 'vite'

// Relative URLs: the same build works locally and under github.io/<repo>/.
export default defineConfig({ base: './', build: { emptyOutDir: true } })

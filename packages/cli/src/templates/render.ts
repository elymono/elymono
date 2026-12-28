// ============================================================
// Template Renderer — copy + placeholder replacement
// ============================================================

import { existsSync, readdirSync, statSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Files/directories to skip during template copy */
const SKIP_PATTERNS = [
  'node_modules',
  '.git',
  'bun.lock',
  'bun.lockb',
  '.DS_Store',
]

/** Only these files get placeholder replacement */
const REPLACE_FILES = new Set(['package.json', 'README.md', 'layout.tsx', 'page.tsx'])

/** Files treated as literal (no placeholder replacement) */
const BINARY_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.zip']

export interface RenderOptions {
  /** Source template directory (absolute) */
  templateDir: string
  /** Target project directory (absolute) */
  targetDir: string
  /** Project name for __PROJECT_NAME__ replacement */
  projectName: string
}

export interface RenderResult {
  filesCopied: number
  filesReplaced: number
}

/**
 * Recursively copy a template directory to the target, replacing
 * __PROJECT_NAME__ in designated files only.
 */
export function renderTemplate(options: RenderOptions): RenderResult {
  const { templateDir, targetDir, projectName } = options

  if (!existsSync(templateDir)) {
    throw new Error(`Template directory not found: ${templateDir}`)
  }

  // Safety: template must not contain file: references
  validateNoFileRefs(templateDir)

  let filesCopied = 0
  let filesReplaced = 0

  function copyRecursive(srcDir: string, destDir: string): void {
    mkdirSync(destDir, { recursive: true })

    const entries = readdirSync(srcDir, { withFileTypes: true })

    for (const entry of entries) {
      const srcPath = join(srcDir, entry.name)
      const destName = entry.name
      const destPath = join(destDir, destName)

      // Skip patterns
      if (SKIP_PATTERNS.includes(entry.name)) continue
      if (entry.name.endsWith('.log')) continue

      if (entry.isDirectory()) {
        copyRecursive(srcPath, destPath)
      } else if (entry.isFile()) {
        const relPath = relative(templateDir, srcPath)

        if (REPLACE_FILES.has(entry.name) && !BINARY_EXTS.some((ext) => entry.name.endsWith(ext))) {
          // Read, replace, write
          let content = readFileSync(srcPath, 'utf-8')
          content = content.replaceAll('__PROJECT_NAME__', projectName)
          writeFileSync(destPath, content)
          filesReplaced++

          // Post-replacement assertion for package.json
          if (entry.name === 'package.json') {
            try {
              JSON.parse(content)
            } catch {
              throw new Error(
                `Internal error: rendered package.json is not valid JSON in template '${relPath}'`,
              )
            }
            if (content.includes('__PROJECT_NAME__')) {
              throw new Error(
                `Internal error: __PROJECT_NAME__ still present after replacement in '${relPath}'`,
              )
            }
          }
        } else {
          // Binary-safe copy without replacement
          const buf = readFileSync(srcPath)
          writeFileSync(destPath, buf)
        }

        filesCopied++
      }
    }
  }

  copyRecursive(templateDir, targetDir)

  return { filesCopied, filesReplaced }
}

/**
 * Validate that no file in the template directory contains `file:` dependency references.
 * This catches accidental local-only paths leaking into published templates.
 */
function validateNoFileRefs(dir: string): void {
  function walk(d: string): void {
    const entries = readdirSync(d, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = join(d, entry.name)
      if (SKIP_PATTERNS.includes(entry.name)) continue
      if (entry.isDirectory()) {
        walk(fullPath)
      } else if (entry.isFile() && entry.name === 'package.json') {
        const content = readFileSync(fullPath, 'utf-8')
        if (content.includes('"file:')) {
          throw new Error(
            `Internal error: template contains "file:" reference in ${fullPath}. ` +
            'Templates must use published versions only.',
          )
        }
      }
    }
  }
  walk(dir)
}

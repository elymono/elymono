// ============================================================
// Banner — branded CLI header
// ============================================================

import { boxen } from '@visulima/boxen'
import { bold, cyan, dim, green, red, yellow } from '@visulima/colorize'

export const BIN_NAME = 'create-elysia-stack'

export function banner(version?: string): string {
  const title = bold(cyan('⚡ Elysia-Stack'))
  const subtitle = dim(`${BIN_NAME}${version ? ` v${version}` : ''}`)
  return boxen(`${title}\n${subtitle}`, {
    padding: { top: 0, bottom: 0, left: 1, right: 1 },
    borderStyle: 'round',
  })
}

export function step(message: string): string {
  return `${cyan('›')} ${message}`
}

export function ok(message: string): string {
  return `${green('✔')} ${message}`
}

export function warn(message: string): string {
  return `${yellow('▲')} ${message}`
}

export function fail(message: string): string {
  return `${red('✖')} ${message}`
}

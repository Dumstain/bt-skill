import type { ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'

const { theme, problems } = makeColors({
  label: 'Titanio y ámbar',
  roles: { accent: '#ff8a1f', success: '#4fd1a1', warning: '#f2c14e', danger: '#e5484d', pro: '#58c4dc' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#e6eaed',
        'surface-1': '#eef1f3',
        'surface-2': '#f7f8f9',
        'text-primary': '#141a1f',
        'text-secondary': '#3c4852',
        'text-muted': '#5a6772',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#0f1418',
        'surface-1': '#151c22',
        'surface-2': '#1b242c',
        'surface-3': '#1e2830',
        'text-primary': '#e9eef2',
        'text-secondary': '#b9c4cc',
        'text-muted': '#93a1ab',
      },
    },
  },
})

// La escena 'bt-panel' la dibuja el hook de Backdrop de register.tsx: el emblema, grande y tenue.
export const LOOK: ThemeSetArgs = { colors: theme, backdrop: { scene: 'bt-panel' } }

export const PROBLEMAS: string[] = problems

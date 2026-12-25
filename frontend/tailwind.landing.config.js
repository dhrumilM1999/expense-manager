import base from './tailwind.config.js'

/** Tailwind for the public home page only (index.html + src/landing), so it ships just its own CSS. */
/** @type {import('tailwindcss').Config} */
export default {
  ...base,
  darkMode: 'class',
  content: ['./index.html', './src/landing/**/*.ts', './vite.config.ts'], // vite.config.ts writes the What's new list
  theme: {
    ...base.theme,
    extend: {
      ...base.theme.extend,
      fontFamily: {
        ...base.theme.extend.fontFamily,
        head: ['var(--font-head)'],
        sans: ['var(--font-body)'],
        mono: ['var(--font-mono)'],
      },
      colors: {
        ...base.theme.extend.colors,
        mint: { 50: '#F0FAF5', 100: '#DDF3E8', 200: '#BBE7D2', 300: '#8FD6B6' },
        sea: { 50: '#EEF8FA', 100: '#D9F0F4', 400: '#4FB3C2' },
        saffron: { 100: '#FFF1D9', 400: '#F2A93B' },
      },
    },
  },
}

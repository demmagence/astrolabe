/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#141210',
        floating: '#1B1815',
        'composer-shell': '#181512',
        'composer-inner': '#231F1B',
        active: '#27221D',
        hairline: '#2B251F',
        'composer-border': '#362F28',
        ink: {
          primary: '#F4EFE4',
          secondary: '#B9B0A4',
          muted: '#7C7368'
        },
        brass: {
          DEFAULT: '#D09B48',
          hover: '#DFB062'
        },
        teal: {
          slate: '#2F5250',
          light: '#6FA6A2'
        },
        danger: '#D07A6B'
      },
      fontFamily: {
        display: ['"Newsreader Variable"', 'Newsreader', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
}

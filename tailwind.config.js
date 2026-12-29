/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          50:  '#f1f6ef',
          100: '#e0ebe0',
          200: '#c1d8c2',
          300: '#a1c5a5',
          400: '#75a67e',
          500: '#245b43',
          600: '#214b36',
          700: '#183f2f',
          800: '#153529',
          900: '#102b21',
        },
        secondary: {
          400: '#91aaa8',
          500: '#587d82',
          600: '#3d626a',
        },
        slate: { 50:'#f5f7f2', 100:'#e9eee8', 200:'#d6e0d6', 300:'#bdcbbf', 400:'#84968a', 500:'#5d7366', 600:'#486154', 700:'#354a3f', 800:'#253a30', 900:'#15271f', 950:'#0d1d16' },
        success: { 50:'#f0f7ee', 100:'#e0efda', 300:'#a9cf99', 400:'#81b76c', 500:'#558947', 600:'#427036', 700:'#355b2b', 900:'#1d341b' },
        warning: { 50:'#fffaeb', 100:'#f9edc9', 400:'#d7b561', 500:'#ba9444', 600:'#967331', 900:'#473719' },
        danger: { 50:'#fff3ee', 100:'#f9e1d7', 300:'#e9b49e', 400:'#d88f75', 500:'#bd6550', 600:'#a64c39', 700:'#853c2e', 900:'#45251f' },
      },
      fontFamily: {
        sans:    ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Manrope', '"DM Sans"', 'ui-sans-serif', 'sans-serif'],
      },
      borderRadius: {
        xl:    '12px',
        '2xl': '16px',
        '3xl': '24px',
      },
      boxShadow: {
        card:      '0 1px 3px 0 rgba(20,40,35,0.02)',
        'card-md': '0 5px 20px 0 rgba(20,40,35,0.06)',
        'card-lg': '0 8px 32px 0 rgba(0,0,0,0.12)',
        glow:      '0 2px 6px rgba(39,78,66,0.12)',
      },
      animation: {
        'fade-in':   'fadeIn 0.3s ease',
        'slide-up':  'slideUp 0.3s ease',
        'bounce-in': 'bounceIn 0.4s cubic-bezier(0.34,1.56,0.64,1)',
      },
      keyframes: {
        fadeIn:   { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp:  { from: { opacity: '0', transform: 'translateY(16px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        bounceIn: { from: { opacity: '0', transform: 'scale(0.8)' }, to: { opacity: '1', transform: 'scale(1)' } },
      },
    },
  },
  plugins: [],
}

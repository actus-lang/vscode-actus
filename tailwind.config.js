/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/ui/**/*.ts', './src/commands/**/*.ts'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {},
  },
  plugins: [],
};

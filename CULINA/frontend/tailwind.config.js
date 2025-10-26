/** @type {import('tailwindcss').Config} */
export default {
  // Scan the Vite entry file plus every component inside src/.
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}

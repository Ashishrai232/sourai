/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        accent: {
          DEFAULT: "rgb(var(--accent-rgb) / <alpha-value>)",
          solid: "var(--accent)",
        },
        surface: {
          950: "#090b10",
          900: "#0f131c",
          850: "#151a26",
          800: "#1b2232",
        },
      },
    },
  },
  plugins: [],
};

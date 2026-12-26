import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    path.join(__dirname, "index.html"),
    path.join(__dirname, "src/**/*.{ts,tsx}"),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      colors: {
        accent: {
          DEFAULT: "rgb(var(--accent-rgb) / <alpha-value>)",
          solid: "var(--accent)",
        },
        surface: {
          950: "rgb(var(--surface-950-rgb) / <alpha-value>)",
          900: "rgb(var(--surface-900-rgb) / <alpha-value>)",
          850: "rgb(var(--surface-850-rgb) / <alpha-value>)",
          800: "rgb(var(--surface-800-rgb) / <alpha-value>)",
        },
      },
      boxShadow: {
        glass:
          "0 1px 2px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.05)",
        "accent-glow": "0 0 28px -6px rgb(var(--accent-rgb) / 0.45)",
      },
    },
  },
  plugins: [],
};

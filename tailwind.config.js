/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        studio: {
          bg: "#0b0d12",
          panel: "rgba(22, 25, 34, 0.72)",
          panelSolid: "#14161f",
          border: "rgba(255, 255, 255, 0.08)",
          accent: "#63b3ed",
          accent2: "#a78bfa",
          text: "#e4e6eb",
          textDim: "#8b8fa3",
          danger: "#f87171",
          warn: "#fbbf24",
          success: "#4ade80",
        },
      },
      backdropBlur: {
        xs: "2px",
      },
      fontFamily: {
        sans: ["Segoe UI", "Inter", "system-ui", "sans-serif"],
        mono: ["Cascadia Code", "Consolas", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glass: "0 8px 32px 0 rgba(0, 0, 0, 0.45)",
        "glass-inset": "inset 0 1px 0 0 rgba(255, 255, 255, 0.06)",
      },
      animation: {
        "fade-in": "fadeIn 150ms ease-out",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0", transform: "translateY(2px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};

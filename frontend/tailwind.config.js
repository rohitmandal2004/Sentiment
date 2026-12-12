/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Edu VIC WA NT Hand"', "cursive", "system-ui", "-apple-system", "sans-serif"],
        serif: ['"Playfair Display"', "Georgia", "serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(28, 25, 23, 0.04), 0 8px 24px -12px rgba(15, 118, 110, 0.10)",
        "card-hover": "0 4px 12px rgba(28, 25, 23, 0.06), 0 16px 32px -12px rgba(15, 118, 110, 0.16)",
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          red: "#E00000",
          redDark: "#B80000",
          ink: "#8A0000",
          peach: "#FFA97B",
          cream: "#FFECCB",
          creamLight: "#FFF6E5",
          lime: "#9FED72",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        serif: ['"Playfair Display"', "Georgia", "serif"],
        hand: ['"Edu VIC WA NT Hand"', "cursive", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(28, 25, 23, 0.05), 0 10px 26px -12px rgba(224, 0, 0, 0.14)",
        "card-hover": "0 6px 16px rgba(28, 25, 23, 0.07), 0 18px 34px -12px rgba(224, 0, 0, 0.22)",
      },
    },
  },
  plugins: [],
};

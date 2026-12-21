/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "Noto Sans Malayalam",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        malayalam: ["Noto Sans Malayalam", "Inter", "sans-serif"],
      },
      colors: {
        studio: {
          bg: "#131417",      // Smoked charcoal canvas
          chrome: "#18191E",  // Sidebar & top header
          card: "#1F2127",    // Elevated panel surface
          inset: "#16181D",   // Inputs & recessed areas
          raised: "#262930",  // Hover & secondary surfaces
        },
      },
    },
  },
  plugins: [],
};

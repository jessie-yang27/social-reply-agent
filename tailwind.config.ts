import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          50: "#f7f7f8",
          100: "#eeeef0",
          200: "#d9d9de",
          300: "#b6b6c0",
          400: "#8d8d9c",
          500: "#6b6b7b",
          600: "#535361",
          700: "#42424d",
          800: "#2c2c34",
          900: "#1a1a1f",
          950: "#101013",
        },
      },
    },
  },
  plugins: [],
};

export default config;

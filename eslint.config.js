import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", ".wrangler/**", ".npm-cache/**"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["tests/*.mjs"],
    languageOptions: {
      globals: {
        process: "readonly",
        URL: "readonly",
        fetch: "readonly",
        performance: "readonly",
        console: "readonly",
      },
    },
  },
);

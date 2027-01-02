import securityRules from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: [
      "dist/**/*",
      "node_modules/**/*",
      "remotion-studio/**/*",
      "src/**/*",
      "server/**/*",
      "server.ts",
      "worker/**/*",
      "*.ts",
      "*.tsx",
    ],
  },
  securityRules.configs["flat/recommended"],
];

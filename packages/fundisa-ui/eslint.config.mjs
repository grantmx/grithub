import custom from "eslint-config-custom";

const config = [
  // Copied from the shadcn / AI Elements registries and kept close to
  // upstream (LMS changes are marked "LMS change"); not linted.
  { ignores: ["src/components/**", "dist/**"] },
  ...custom,
];

export default config;

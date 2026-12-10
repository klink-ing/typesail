// ESLint 9.0 ships without types. Its RuleTester takes the same config and cases as the
// current one, so the floor borrows the current types.
declare module "eslint-floor" {
  export * from "eslint";
}

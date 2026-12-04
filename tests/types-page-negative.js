// Lines that must not compile under tsconfig.page.json (VB-2124). Each is marked @ts-expect-error, so tests/types-page.js fails if one
// ever compiles: a misspelt Sim function and a misspelt name of the page's own script. Never run, never in the page; checked only by tsc.
function typesPageNegative() {
  // @ts-expect-error Sim has `advance`, not `advanse`
  Sim.advanse(null, 1);
  // @ts-expect-error the page's escape is `esc` (page/words), not `escp`
  return escp('x');
}

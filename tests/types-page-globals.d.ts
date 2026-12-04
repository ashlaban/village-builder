// The page's globals that come from outside its own script (VB-2124), for tsconfig.page.json: PixiJS from its script tag, the module
// table VB that src/load.js builds (read loosely: any module, any name), Culture as src/culture.ts sets it (its exports).
// Sim and ArchGen declare themselves (src/sim.ts, src/gen.ts: declare global). The page's own names need nothing here: its files are scripts sharing one scope.
import type * as Pixi from 'pixi.js';
import type * as CultureAPI from '../src/culture.ts';
declare global {
  var PIXI: typeof Pixi;
  var VB: Record<string, any>;
  var Culture: typeof CultureAPI;
}
export {};

// @sys page/kindicons: the icons of the acts and the job kinds (VB-341, VB-1589): the action bar's groups and rows and a kind's tool, in line and in stencil
// A sprout: the seed, what grows, the spring; the act of sowing is its own (ACT_PATHS.sow).
const SPROUT = '<path d="M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2.5-5 6.5-5 0 3.5-2.5 5-6.5 5z"/>';
// The action bar (VB-341), 24 by 24 as drawn for the mock-up (docs/mockups/action-menu.html): its groups, its rows, and a job kind's tool.
const ACT_PATHS = {
  me: '<circle cx="12" cy="6" r="3"/><path d="M6 21c0-5 2.5-9 6-9s6 4 6 9z"/>',
  home: '<path d="M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5"/>',
  village: '<path d="M7.5 10.5V7L12 3l4.5 4v3.5zM1.5 21v-5.5l4-3.5 4 3.5V21zM14.5 21v-5.5l4-3.5 4 3.5V21z"/>',
  // the editor's scenario generator (page/editplace, Kim 20 Dec 2026): a few houses laid at once, a hamlet
  scenario: '<path d="M2 14l4.5-4 4.5 4M3.5 13v7h6v-7M13 10.5l4.5-4.5 4.5 4.5M14.5 9.5v10.5h6V9.5M10 4.5h4M12 2.5v4"/>',
  queue: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  // the Projects plan mode (page/ui2proj): the year's long work as bars staggered over the seasons
  projects:
    '<path d="M3 3v18h18"/><rect x="6" y="5" width="8" height="3" rx=".6"/><rect x="10" y="10.5" width="9" height="3" rx=".6"/>' +
    '<rect x="7" y="16" width="6" height="2.5" rx=".6"/>',
  // the build mode's queue toggle (Kim, 1 Dec): a new task to the front of the queue, or to its back
  enlarge: '<path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/>',
  reduce: '<path d="M14 4v6h6M10 20v-6H4M20 4l-6 6M4 20l6-6"/>',
  qfront: '<path d="M10 11h10M10 16h10M10 21h10M5 10V3M2 6l3-3 3 3"/>',
  qback: '<path d="M10 3h10M10 8h10M10 13h10M5 14v7M2 18l3 3 3-3"/>',
  // a traveller in mid-stride with a staff: going somewhere on foot
  walk: '<circle cx="12" cy="4" r="2.2"/><path d="M11.5 9l-1 5.5 3 3 1 4M10.5 14.5l-.8 3.5-3.7 3.5M11.5 9l-3.7 2.2-.8 3.3M11.5 9l2.8 3 4.2-.5M18.5 7v14.5"/>',
  idle: '<path d="M19 14.5A8 8 0 1 1 9.5 5a6.5 6.5 0 0 0 9.5 9.5z"/>',
  round: '<path d="M3 11l7-6 7 6M5 10v9h7M15 14h6M18 11l3 3-3 3"/>',
  offer: '<path d="M4 5h16v10H10l-4 4v-4H4z"/>',
  // the cull (Kim, 30 Dec 2026: not the joint of meat): the herd's cow and a minus, fewer animals in the herd
  cull:
    '<g transform="translate(-1.6 4.6) scale(.86)" stroke-width="2.05">' +
    '<path d="M2.5 10L4 8l2.5.5L8 9h10q2.5 0 2.5 2.5V14q0 1.5-1.5 1.5H9.5Q7 15.5 7 12.5H5L3.5 12z"/>' +
    '<path d="M4.3 8.2q-1.4-.4-1.3-2.2M6.4 8.4q1.3-.3 1.6-2M20.5 11.5l1 4M10 15.5V20M18.5 15.5V20M14 15.5v1.5"/>' +
    '</g><path d="M14.5 4.5h7"/>',
  // what a pawn thinks: its attitudes; the horn that calls to a duty (Kim, 24 Dec 2026)
  mind:
    '<path d="M7.5 15.5a4 4 0 0 1-1-7.8 5 5 0 0 1 9-1.7 4.3 4.3 0 0 1 3.5 7.8c-1 1.2-2.7 1.9-4.5 1.2-1.8 1.5-5 1.7-7 .5z"/>' +
    '<circle cx="7.5" cy="18.8" r="1.2"/><path d="M4 21.5h.01"/>',
  cause:
    '<path d="M2.5 7.5C3 15 9.5 19.5 17.5 16.5M4.5 6C6 10 10 11 14.8 8M2.5 7.5L4.5 6"/>' +
    '<ellipse cx="16.2" cy="12.2" rx="2.3" ry="4.5" transform="rotate(-18 16.2 12.2)"/><path d="M7.5 10.2l-1.7 3.8M20 7l1.5-1.7M21.3 11h1.2"/>',
  gift: '<path d="M4 10h16v10H4zM12 10v10M3 7h18v3H3zM12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0"/>',
  // the field and farm tools, each its own outline at 20 pixels (Kim, 23 Dec 2026): an axe's flared head; the hoe's blade in the soil;
  // seed falling on the furrows (the sprout is fertility's and the seed's, SPROUT); the scythe; the sickle; a haystack on its
  // pole; a mallet; a dung fork and a spade upright; a thistle for ground growing over; a stump for land cleared
  chop: '<path d="M4.5 21.5L14 2.5"/><path d="M12.8 5C16 6.2 19 6.2 21.6 5c.6 3.9-1.1 7.7-4.2 10.2-.6-2.8-3-5-6.5-6.2"/>',
  hoe: '<path d="M21 2.5L6.5 11.5"/><path d="M6.5 11.5l-3 2 1.5 6.5 6.5-1.5-1.8-6.5z"/><path d="M14.5 21h7"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
  fence: '<path d="M5 21V8l2-2.5L9 8v13M15 21V8l2-2.5L19 8v13M3 12h18M3 17h18"/>',
  sow:
    '<path d="M2.5 20.5c1.6-3.3 4.7-3.3 6.3 0 1.6-3.3 4.8-3.3 6.4 0 1.6-3.3 4.7-3.3 6.3 0"/><path d="M6 3.5c1.7 1.5 1.7 3.5 0 5-1.7-1.5-1.7-3.5' +
    ' 0-5zM12 8.5c1.7 1.5 1.7 3.5 0 5-1.7-1.5-1.7-3.5 0-5zM18 3.5c1.7 1.5 1.7 3.5 0 5-1.7-1.5-1.7-3.5 0-5z"/>',
  mow: '<path d="M8.5 21.5L16 3.8M12.6 13l3.6 1.5"/><path d="M16 3.8C10.5 2 4.8 4 2.5 10.2 6.2 6.9 10.2 6 14.7 7"/>',
  sickle:
    '<path d="M9.5 15.5L5 21.5"/><path d="M9.5 15.5c5.5 1.2 10.3-2 10.3-6.7C19.8 4.5 15.5 2 10.5 3c4.3 1 6 3.2 5.6 6-.4 2.9-3 4.5-6.6 4.5z"/>',
  stump:
    '<ellipse cx="12" cy="8" rx="5.5" ry="2.5"/>' +
    '<path d="M12 8h.01M6.5 8v6.5c0 2.5-1.5 4-4 5M17.5 8v6.5c0 2.5 1.5 4 4 5M10 14c.3 2.5-.3 4.5-2 6M14.5 13.5c-.2 2.7.3 4.7 1.5 6.5"/>',
  hay:
    '<path d="M12 2.5V6"/><path d="M3.5 20.5C4 13 7 7 12 6c5 1 8 7 8.5 14.5z"/>' +
    '<path d="M8.3 20.5c0-3 .6-5.8 2-8M15.7 17.5c-.2-2-.7-3.7-1.5-5.2M12.3 20.5v-4"/>',
  sack: '<path d="M9 4h6l-1.5 3c3.5 1.5 5.5 5 5.5 8 0 3-2 5-7 5s-7-2-7-5c0-3 2-6.5 5.5-8zM9.5 7h5"/>',
  build: '<path d="M12.9 11.1L4 20.5"/><path d="M9.3 7.5L12.8 4l7.2 7.2-3.5 3.5z"/>',
  fish: '<path d="M3 12c3-4 8-5 12-2l5-3v10l-5-3c-4 3-9 2-12-2z"/><circle cx="8" cy="11.5" r=".6"/>',
  // a bow and its arrow: hunting (Kim, 11 Dec 2026)
  hunt: '<path d="M7 3c6 3.5 6 14.5 0 18M7 3v18"/><path d="M4 12h16M17 9l3 3-3 3"/>',
  water: '<path d="M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z"/>',
  pot: '<path d="M4 10h16M6 10v6a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4v-6M9 7c0-1 1-2 0-3M14 7c0-1 1-2 0-3"/>',
  pail: '<path d="M6 9h12l-1.5 11h-9zM6 9c0-3.5 3-6 6-6s6 2.5 6 6"/>',
  back: '<path d="M14 6l-6 6 6 6"/>',
  next: '<path d="M10 6l6 6-6 6"/>',
  no: '<path d="M6 6l12 12M18 6L6 18"/>',
  snip: '<circle cx="6" cy="6.5" r="2.7"/><circle cx="6" cy="17.5" r="2.7"/><path d="M8.3 8.2L20.5 18M8.3 15.8L20.5 6"/>',
  link:
    '<path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.2 1.2"/>' +
    '<path d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.2-1.2"/>',
  emptyfarm: '<path d="M4 11l8-7 8 7M6 10v9h12v-9"/>', // a house with no door: no one lives there
  ruin: '<path d="M3 20h18M6 20v-9l3 2.5V9l3 3M18 20v-5l-3-2v7"/>', // broken walls
  green:
    '<path d="M3 8.5L12 2.5l9 6zM5.5 8.5V15M18.5 8.5V15M12 8.5v2M10 10.5h4l-.5 3h-3z"/><path d="M4 15h16l-1 6.5H5z"/>',
  road: '<path d="M8 21l2-18M16 21L14 3M12 5v2.5M12 10.5v3M12 16.5v3"/>', // a way running off: its two edges and a broken middle line
  rake: '<path d="M12 8.5V21M4 5h16M6 5v3.5M9.3 5v3.5M12 5v3.5M14.7 5v3.5M18 5v3.5"/>', // a hay rake: its head and tines
  quern:
    '<ellipse cx="12" cy="15" rx="8" ry="3.5"/><path d="M4 15v3c0 2 3.5 3.5 8 3.5s8-1.5 8-3.5v-3M6 11.5' +
    'c0-2 2.7-3.5 6-3.5s6 1.5 6 3.5M15 9V4"/>', // two stones and the handle
  fork: '<path d="M12 2.5v19M8.5 2.5h7"/><path d="M6.5 21.5v-6c0-2 1-3 3-3h5c2 0 3 1 3 3v6"/>',
  spade: '<path d="M12 3v9.5M8.5 3h7"/><path d="M7 12.5h10V16c0 2.8-2.2 4.7-5 5.8-2.8-1.1-5-3-5-5.8z"/>',
  weed:
    '<circle cx="12" cy="10" r="3"/><path d="M10 7.5L7.5 2.5l3 1.5L12 2.5l1.5 1.5 3-1.5L14 7.5M12 13v8M4 21h16"/>' +
    '<path d="M12 19.5L8.8 18l-.8-2.5-3-1.5M12 19.5l3.2-1.5.8-2.5 3-1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  ale: '<path d="M6 7h10v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM16 10h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M6 7c0-2 2-3 4-2 1-1.5 4-1.5 5 .5"/>', // a tankard
  // a task against its deadline (page/ui2plan's card, ui2 lane-v2): its verdict a ring with a mark (in time, tight, late), the work a
  // stopwatch, a wait an hourglass
  vok: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12.5l2.8 2.8L16.5 9"/>',
  vtight: '<circle cx="12" cy="12" r="8.5"/><path fill="currentColor" d="M12 12V6.5A5.5 5.5 0 0 0 7.2 9.3z"/>',
  vlate: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>',
  // a board on two posts, a notice pinned to it (page/ui2notice)
  notice: '<path d="M5 3v18.5M19 3v18.5M3 5.5h18v9.5H3z"/><path d="M8 8.5h8M8 12h5"/>',
  clock: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.8 2M10 2.8h4M12 2.8V6"/>',
  // a game day, the unit of the status line's count (Kim, 29 Nov: units are icons): the sun on the horizon
  day: '<path d="M6.5 16.5a5.5 5.5 0 0 1 11 0M2.5 16.5h19M12 5v3M5.3 8.3l2 2M18.7 8.3l-2 2M7 20h10"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>', // keep
  wait: '<path d="M6 3h12M6 21h12M7.5 3c0 5 9 4.5 9 9s-9 4-9 9M16.5 3c0 5-9 4.5-9 9s9 4 9 9"/>',
  // the yard's buildings and parts (VB-1908): the house's sizes, the outbuildings, a stage's walls and roof, a lock
  shelter: '<path d="M3 20L12 5l9 15zM12 20l-2.5-6"/>',
  bighouse: '<path d="M2 12l5.5-5.5 5 4.5 5-4.5L22 12M4 11v9h16v-9M8.5 20v-4M15.5 20v-4"/>',
  storehouse: '<path d="M4 7l8-4 8 4v8.5H4zM6.5 16v5M17.5 16v5M4.5 9.5h15"/>',
  barn: '<path d="M3 20.5V10l9-6.5 9 6.5v10.5zM8.5 20.5v-7h7v7M8.5 13.5l7 7M15.5 13.5l-7 7"/>',
  byre:
    '<path d="M2 11L12 3l10 8"/>' +
    '<path d="M8.5 13.5h7l-1 5.5c-.3 1.4-1.3 2.2-2.5 2.2s-2.2-.8-2.5-2.2zM8.5 13.5c-2 0-3-1-3-2.7M15.5 13.5c2 0 3-1 3-2.7"/>' +
    '<path d="M10.7 16h.01M13.3 16h.01"/>',
  wall:
    '<rect x="2" y="3" width="20" height="4" rx="2"/><rect x="2" y="10" width="20" height="4" rx="2"/>' +
    '<rect x="2" y="17" width="20" height="4" rx="2"/><path d="M5 7v3M8.5 7v3M15.5 7v3M19 7v3M5 14v3M8.5 14v3M15.5 14v3M19 14v3"/>',
  roof:
    '<path d="M6.5 4.5h11L22 14.5H2zM4.7 8h14.6M3.3 11.2h17.4"/>' +
    '<path d="M12 4.5V8M9 8v3.2M15 8v3.2M7 11.2v3.3M12 11.2v3.3M17 11.2v3.3M5 14.5V20M19 14.5V20"/>',
  // a horse's collar: the harness mended (Kim, 24 Dec 2026)
  harness:
    '<path d="M12 3.5c-4 0-6.5 3.8-6.5 8.8S8 21.5 12 21.5s6.5-4.2 6.5-9.2S16 3.5 12 3.5z"/>' +
    '<path d="M12 7.5c-2 0-3 2.3-3 4.8s1 5.2 3 5.2 3-2.7 3-5.2-1-4.8-3-4.8zM9 4.2L8 1.8M15 4.2l1-2.4M5.5 13H2M18.5 13H22"/>',
  lock: '<path d="M5.5 10.5h13V21h-13zM8.5 10.5v-3a3.5 3.5 0 0 1 7 0v3"/>',
  // the icon review (12 Dec 2026): fire, forge, sweep, shear, buy, the fair's booth, a well, a mill; and the places, tools and crafts of
  // the systems planned (mine, smith, merchant, skipper, church, towns, estate), drawn ahead (tools/icons-page.js marks them planned)
  flame:
    '<path d="' +
    'M12 18c-3 0-5-2-5-4.5 0-2.7 2-4 2.7-7 1.2 1.2 2 2.3 2 3.8.8-.8 1.2-1.9 1.2-3 2.3 1.5 4.1 3.8 4.1 6.2 0 2.5-2 4.5-5 4.5z"/>' +
    '<path d="M4 21.5l16-3M4 18.5l16 3"/>',
  anvil:
    '<path d="M2.5 7.5h15.5V11c-2 0-3.5 1-3.5 2.5H9.5C9.5 10.5 6.5 8.8 2.5 7.5z"/><path d="M10 13.5l-1 4h6l-1-4M6.5 20.5h11v-3h-11z"/>',
  broom:
    '<path d="M18 3l-6.5 10.5"/><path d="M8.5 12l5.5 3-2 6.5c-3.2-.4-6-2-8.5-4.5z"/><path d="M7.5 19l2-4M10.3 20.6l1.8-4.2"/>',
  shears: '<path d="M9 13V7a3 3 0 0 1 6 0v6"/><path d="M9 13l-2 8.5 3.5-8.5M15 13l2 8.5-3.5-8.5"/>',
  purse:
    '<path d="M6 8h6l-1 2c2.5 1.2 4 3.5 4 6 0 2.2-2 3.5-6 3.5S3 18.2 3 16c0-2.5 1.5-4.8 4-6z"/><path d="M5 5.5l4 2 4-2"/>' +
    '<circle cx="17.5" cy="10" r="3.5"/><path d="M17.5 8.5v3"/>',
  booth: '<path d="M3 10l9-5 9 5z"/><path d="M5 10v10M19 10v10M5 15h14"/><path d="M12 5V2l3 1-3 1"/>',
  well: '<ellipse cx="7.5" cy="16.5" rx="4.5" ry="1.6"/><path d="M3 16.5V21h9v-4.5M16 21V9.5M3 4.5l18 7.5M5.5 5.5v9"/>',
  mill:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/>' +
    '<path d="M12 4v6M12 14v6M4 12h6M14 12h6M6.3 6.3l4.3 4.3M13.4 13.4l4.3 4.3M17.7 6.3l-4.3 4.3M10.6 13.4l-4.3 4.3"/>',
  bridge: '<path d="M2 11c6-5 14-5 20 0M2 15c6-5 14-5 20 0M5.5 9v4.2M12 7.3v4M18.5 9v4.2M6 14v6M18 14v6"/>',
  chapel: '<path d="M7 21v-7.5L12 8l5 5.5V21zM5 15.5L12 8l7 7.5M12 8V2.5M10 4.5h4M10.8 21v-3.5h2.4V21"/>',
  churchsmall: '<path d="M3 21v-7l5-6 5 6v7M8 8V3M6.3 4.8h3.4M8 8h8l5 6v7H3M13 14h8M6.8 21v-3.5h2.4V21"/>',
  church: '<path d="M4 21V9l3-6 3 6v12M10 21h11v-7l-5.5-4.5L10 13M4 9h6M7 14v3M14.5 21v-3.5h2V21"/>',
  manor: '<path d="M2.5 21V11.5h19V21M1.5 11.5L6 6h12l4.5 5.5M6.5 21v-5.5H9V21M12 15h2M17 15h2M12 18.3h2M17 18.3h2"/>',
  townhouses:
    '<path d="M2 21V9l3.5-4L9 9v12M9 21V7l3-3.5L15 7v14M15 21V11l3.5-4 3.5 4v10M2 21h20M5.5 14v2M12 11v2M18.5 15v2"/>',
  marketcross: '<path d="M12 3v12M8.5 6.5h7M7 15h10v3H7zM4 18h16v3H4z"/>',
  guild: '<path d="M3 3v18M3 5h13M8 5v3M14 5v3"/><path d="M7 8h8v7l-4 3-4-3z"/><path d="M11 10.5v4M9 12.5h4"/>',
  jetty: '<path d="M2 8h14v2.5H2zM5 10.5v10M9.5 10.5v10M14 10.5v10M2 16c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/>',
  furnace:
    '<path d="M6 21L8 6h8l2 15zM9.5 21v-4a2.5 2.5 0 0 1 5 0v4M7.3 11h9.4"/><path d="M12 5c-1.5-1.5-1-3 0-4 1 1 1.5 2.5 0 4z"/>',
  charcoal: '<path d="M2.5 20c1-6 5-9 9.5-9s8.5 3 9.5 9zM12 11V8.5M12.5 6.5c-1.2-1-.3-2.2 1-2.8M8 16.5h8"/>',
  flag: '<path d="M6 2.5V21.5M6 4c4-2 8 2 13 0v9c-5 2-9-2-13 0"/>',
  pick: '<path d="M13 8L6.5 21"/><path d="M3.5 8.5C7 4.5 15 3 20.5 6 15 5.5 8.5 6.5 3.5 8.5z"/>',
  tongs: '<path d="M4 21L14 7l1-4M10 21L12 9l5-5"/><circle cx="12.7" cy="9" r="1"/>',
  scales:
    '<path d="M12 3v17M7 20h10M4 6h16M4 6l-2.5 6M4 6l2.5 6M20 6l-2.5 6M20 6l2.5 6M1.5 12h5a2.5 2 0 0 1-5 0zM17.5 12h5a2.5 2 0 0 1-5 0z"/>',
  sled: '<path d="M3 17.5h15c2 0 3-1 3-3M5.5 17.5v-3M14.5 17.5v-3M5 8.5h11V14H5zM5 11.2h11"/>',
  net: '<path d="M4 4h16l-3 16H7zM9 4l1.2 16M15 4l-1.2 16M4.8 9h14.4M5.6 14.5h12.8"/>',
  anchor:
    '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 10h8M4.5 14c0 4 3.5 7 7.5 7s7.5-3 7.5-7M2.5 16l2-2.5 2 2.5M17.5 16l2-2.5 2 2.5"/>',
  spindle:
    '<path d="M12 2v20M7.5 16h9l-1.3 3H8.8zM9 5h6c.5 2.5.5 6 0 8.5H9c-.5-2.5-.5-6 0-8.5zM9.3 8h5.4M9.3 11h5.4"/>',
  loom:
    '<path d="M4 21.5L6 3M20 21.5L18 3M4.5 4h15v2.5h-15zM9 6.5v9M12 6.5v9M15 6.5v9"/><circle cx="9" cy="17.5" r="1.2"/>' +
    '<circle cx="12" cy="17.5" r="1.2"/><circle cx="15" cy="17.5" r="1.2"/>',
};
// The same acts as stencils (VB-1162), by ACT_PATHS' keys.
const HOUSE_STEN = 'M2.5 11.5l9.5-8.5 9.5 8.5h-2.8V21H5.3v-9.5z';
const LEAVES_STEN =
  '<path d="M12 12.5c0-4.5-3-6.5-7.5-6.5 0 4.5 3 6.5 7.5 6.5z"/><path d="M12 14.5c0-3.5 2.5-5.5 7-5.5 0 4-2.5 5.5-7 5.5z"/>';
// the seed's sprout (SPROUT) as a stencil
const SPROUT_STEN = `<path class="l" d="M12 21.5v-9"/>${LEAVES_STEN}`;
const ACT_STEN = {
  cull:
    '<g transform="translate(-1.6 4.6) scale(.86)">' +
    '<path d="M2.5 10L4 8l2.5.5L8 9h10q2.5 0 2.5 2.5V14q0 1.5-1.5 1.5H9.5Q7 15.5 7 12.5H5L3.5 12z"/>' +
    '<path class="l" d="M4.3 8.2q-1.4-.4-1.3-2.2M6.4 8.4q1.3-.3 1.6-2M20.5 11.5l1 4M10 15V20M18.5 15V20M14 15v1.8"/>' +
    '</g><path class="l" d="M14.5 4.5h7"/>',
  scenario:
    '<path d="M1.5 14.5L6.5 10l5 4.5H10v6H3v-6z"/><path d="M12.5 11l5-5 5 5H21v9.5h-7V11z"/><path class="l" d="M10 4.5h4M12 2.5v4"/>',
  projects:
    '<rect x="6" y="5" width="8" height="3"/><rect x="10" y="10.5" width="9" height="3"/><rect x="7" y="16" width="6" height="2.5"/>',
  me: '<path d="M5.5 21.5c0-5.5 2.8-9 6.5-9s6.5 3.5 6.5 9z"/><circle cx="12" cy="7.5" r="3.6"/>',
  home: `<path d="${HOUSE_STEN}"/><path class="c" d="M12 21v-5.5"/>`,
  village:
    '<path d="M1.8 21v-5.2l3.7-3.3 3.7 3.3V21z"/><path d="M14.8 21v-5.2l3.7-3.3 3.7 3.3V21z"/><path d="M8 12V7l4-3.6L16 7v5z"/>',
  queue:
    '<circle cx="4.8" cy="6.2" r="1.8"/><rect x="8.5" y="4.6" width="12.5" height="3.2" rx=".6"/>' +
    '<circle cx="4.8" cy="12" r="1.8"/><rect x="8.5" y="10.4" width="12.5" height="3.2" rx=".6"/>' +
    '<circle cx="4.8" cy="17.8" r="1.8"/><rect x="8.5" y="16.2" width="12.5" height="3.2" rx=".6"/>',
  walk:
    '<path class="l" d="M11.5 9l-1 5.5 3 3 1 4M10.5 14.5l-.8 3.5-3.7 3.5M11.5 9l-3.7 2.2-.8 3.3M11.5 9l2.8 3 4.2-.5M18.5 7v14.5"/>' +
    '<circle cx="12" cy="4.2" r="2.6"/>',
  idle: '<path d="M19.5 14.8A8.5 8.5 0 1 1 9.2 4.5a7 7 0 0 0 10.3 10.3z"/>',
  round: '<path d="M2 11.5l6.5-6 6.5 6h-2v8H4v-8z"/><path class="l" d="M16.5 15H22M19.5 12l3 3-3 3"/>',
  offer: '<path d="M3.5 4.5h17v11H11l-4.5 4.5v-4.5h-3z"/>',
  mind:
    '<path d="M7.5 15.8a4.4 4.4 0 0 1-1.2-8.4 5.3 5.3 0 0 1 9.4-1.7 4.6 4.6 0 0 1 3.6 8.4c-1 1.2-2.7 2-4.7 1.3-1.8 1.5-5 1.7-7.1.4z"/>' +
    '<circle cx="7.5" cy="18.8" r="1.7"/><circle cx="4" cy="21.5" r=".9"/>',
  cause:
    '<path d="M2.5 7.5L4.5 6C6 10 10 11 14.8 8l3 8.3C9.5 19.5 3 15 2.5 7.5z"/>' +
    '<ellipse cx="16.2" cy="12.2" rx="2.7" ry="4.8" transform="rotate(-18 16.2 12.2)"/>' +
    '<ellipse class="c" cx="16.2" cy="12.2" rx="1" ry="2.8" transform="rotate(-18 16.2 12.2)"/><path class="l" d="M20 7l1.5-1.7M21.3 11h1.2"/>',
  gift:
    '<rect x="4" y="11" width="16" height="9.5"/><rect x="2.8" y="6.8" width="18.4" height="3.6"/><path class="c" d="M12 6.8v13.7"/>' +
    '<path class="l" d="M12 6.3c-1.5-3.5-5-3-4.5-.5M12 6.3c1.5-3.5 5-3 4.5-.5"/>',
  chop: '<path class="l" d="M4.5 21.5L14 2.5"/><path d="M12.8 4.6C16 6 19 6 21.8 4.6c.8 4.2-1 8.2-4.4 10.8-.6-3-3-5.2-6.7-6.4z"/>',
  target:
    '<circle cx="12" cy="12" r="2.6"/><path class="l" d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/><circle class="l" cx="12" cy="12" r="7"/>',
  fence:
    '<path class="l" d="M3 12.5h18M3 17.5h18"/><path d="M4.5 21.5v-13l2.5-3 2.5 3v13zM14.5 21.5v-13l2.5-3 2.5 3v13z"/>',
  hoe: '<path class="l" d="M21 2.5L6.5 11.5M14.5 21h7"/><path d="M6.8 10.8l-3.8 2.5 1.7 7.2 7.3-1.7-2-7.3z"/>',
  sow:
    '<path class="l" d="M2.5 20.5c1.6-3.3 4.7-3.3 6.3 0 1.6-3.3 4.8-3.3 6.4 0 1.6-3.3 4.7-3.3 6.3 0"/><path d="M6 3c2.2 1.8 2.2 4.2' +
    ' 0 6-2.2-1.8-2.2-4.2 0-6zM12 8c2.2 1.8 2.2 4.2 0 6-2.2-1.8-2.2-4.2 0-6zM18 3c2.2 1.8 2.2 4.2 0 6-2.2-1.8-2.2-4.2 0-6z"/>',
  mow: '<path class="l" d="M8.5 21.5L16 3.8M12.6 13l3.6 1.5"/><path d="M16.5 3.3C10.5 1.5 4.5 3.5 2 10.7 6.2 7.3 10.2 6.5 15 7.5z"/>',
  sickle:
    '<path class="l" d="M9.5 15.5L5 21.5"/>' +
    '<path d="M9.5 15.5c5.5 1.2 10.3-2 10.3-6.7C19.8 4.5 15.5 2 10.5 3c4.3 1 6 3.2 5.6 6-.4 2.9-3 4.5-6.6 4.5z"/>',
  stump:
    '<path d="M6 8c0-1.7 2.7-2.9 6-2.9S18 6.3 18 8v6.5c0 2.5 1.5 4 4 5l-5.5 1.5-1.5-3-1.5 3h-3L9 18l-1.5 3L2 19.5c2.5-1 4-2.5 4-5z"/>' +
    '<ellipse class="c" cx="12" cy="8.2" rx="3.4" ry="1.3"/>',
  hay:
    '<path class="l" d="M12 2.5V6"/><path d="M3.5 20.5C4 13 7 7 12 6c5 1 8 7 8.5 14.5z"/>' +
    '<path class="c" d="M8.3 20.5c0-3 .6-5.8 2-8M15.7 17.5c-.2-2-.7-3.7-1.5-5.2M12.3 20.5v-4"/>',
  sack:
    '<path d="M9 3.5h6l-1.5 3.2c3.7 1.6 5.8 5.2 5.8 8.3 0 3.3-2.2 5.5-7.3 5.5s-7.3-2.2-7.3-5.5c0-3.1 2.1-6.7 5.8-8.3z"/>' +
    '<path class="c" d="M9.3 7.2h5.4"/>',
  build: '<path class="l" d="M12.9 11.1L4 20.5"/><path d="M9 7.5L12.8 3.7l7.5 7.5-3.8 3.8z"/>',
  hunt: '<path class="l" d="M7 3c6 3.5 6 14.5 0 18M7 3v18M4 12h16"/><path d="M16.5 8.5l4 3.5-4 3.5z"/>',
  fish: '<path d="M2.5 12c3.2-4.5 8.5-5.5 12.8-2.2l5.2-3.3v11l-5.2-3.3C11 17.5 5.7 16.5 2.5 12z"/><circle class="c" cx="7.5" cy="11.3" r=".9"/>',
  water:
    '<path d="M12 2.5c3.2 5.3 6.5 8.5 6.5 11.8a6.5 6.5 0 0 1-13 0c0-3.3 3.3-6.5 6.5-11.8z"/><path class="c" d="M9 15c.3 1.5 1.3 2.5 2.8 2.8"/>',
  pot:
    '<path d="M5.5 10.5h13V16a4.5 4.5 0 0 1-4.5 4.5h-4A4.5 4.5 0 0 1 5.5 16z"/><rect x="3" y="8" width="18" height="2.2" rx=".6"/>' +
    '<path class="l" d="M9.5 6c0-1 1-1.8 0-3M14.5 6c0-1 1-1.8 0-3"/>',
  pail: '<path d="M5.5 9.5h13L17 20.5H7z"/><path class="l" d="M6.5 8.5C6.5 5.2 9 3 12 3s5.5 2.2 5.5 5.5"/><path class="c" d="M6.3 13.5h11.4"/>',
  back: '<path class="l" d="M14.5 5.5L8 12l6.5 6.5"/>',
  next: '<path class="l" d="M9.5 5.5L16 12l-6.5 6.5"/>',
  no: '<path class="l" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  snip:
    '<circle class="l" cx="6" cy="6.5" r="2.7"/><circle class="l" cx="6" cy="17.5" r="2.7"/>' +
    '<path class="l" d="M8.3 8.2L20.5 18M8.3 15.8L20.5 6"/>',
  link:
    '<path class="l" d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.2 1.2"/>' +
    '<path class="l" d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.2-1.2"/>',
  // a roof over open walls: no one lives there
  emptyfarm: '<path d="M2.5 12L12 3.5l9.5 8.5h-3.8L12 7l-5.7 5z"/><path class="l" d="M6 13.5v7h12v-7"/>',
  ruin: '<path class="l" d="M3 20.5h18"/><path d="M5 19.5v-9l3.5 2.8V9l3.5 3.5v7z"/><path d="M14.5 19.5V12l4.5 2.8v4.7z"/>',
  green:
    '<path d="M2.5 8.5L12 2l9.5 6.5z"/><path class="l" d="M5.5 9V15M18.5 9V15"/><path d="M9.5 10h5l-.7 3.7h-3.6zM4 15h16l-1 6.5H5z"/>',
  road: '<path d="M7 21.5l3-19h4l3 19z"/><path class="c" d="M12 5v2.5M12 10.5v3M12 16.5v3.5"/>',
  rake: '<path class="l" d="M12 8.5v13M6 5v4M9.3 5v4M12 5v4M14.7 5v4M18 5v4"/><rect x="3.5" y="3.5" width="17" height="2.6" rx=".6"/>',
  quern:
    '<path d="M4 13.5h16V17c0 2.2-3.6 3.8-8 3.8S4 19.2 4 17z"/><ellipse cx="12" cy="9.3" rx="7.2" ry="3.6"/>' +
    '<path class="l" d="M14.5 8.5l3-5"/>',
  fork: '<path class="l" d="M12 2.5v19M8.5 2.5h7M6.5 21.5v-6c0-2 1-3 3-3h5c2 0 3 1 3 3v6"/>',
  spade: '<path class="l" d="M12 3v9M8.5 3h7"/><path d="M6.8 12h10.4v4c0 3-2.3 5-5.2 6-2.9-1-5.2-3-5.2-6z"/>',
  weed:
    '<circle cx="12" cy="10.3" r="3.3"/><path d="M10.2 7L7.2 2.3l3.2 1.5L12 2.3l1.6 1.5 3.2-1.5L13.8 7z"/>' +
    '<path class="l" d="M12 13v8M4 21h16M12 19.5L8.8 18l-.8-2.5-3-1.5M12 19.5l3.2-1.5.8-2.5 3-1.5"/>',
  plus: '<path class="l" d="M12 5v14M5 12h14"/>',
  minus: '<path class="l" d="M5 12h14"/>',
  ale: '<path d="M5.5 6h10v14.5h-10z"/><path d="M5 3.5h11v2.2H5z"/><path class="l" d="M16 9.5h2c1.8 0 1.8 6 0 6h-2"/>',
  vok: '<circle cx="12" cy="12" r="9.2"/><path class="c" d="M7.8 12.5l3 3L16.5 9"/>',
  vtight: '<circle cx="12" cy="12" r="9.2"/><path class="c" d="M12 5.5V12L6.4 8.8"/>',
  vlate: '<circle cx="12" cy="12" r="9.2"/><path class="c" d="M8.7 8.7l6.6 6.6M15.3 8.7l-6.6 6.6"/>',
  notice:
    '<path d="M4 2.5h2.4v2.5h11.2V2.5H20V5h1.5v10.5H20v6h-2.4v-6H6.4v6H4v-6H2.5V5H4z"/><path class="c" d="M7.5 8.5h9M7.5 12h5.5"/>',
  clock: '<circle cx="12" cy="13.5" r="8"/><path class="c" d="M12 9.5v4l2.8 2"/><path class="l" d="M10 2.5h4"/>',
  day: '<path d="M6.5 16.5a5.5 5.5 0 0 1 11 0z"/><path class="l" d="M2.5 16.5h19M7 20h10"/><path class="c" d="M12 5v3M5.3 8.3l2 2M18.7 8.3l-2 2"/>',
  pin: '<path d="M12 21.8s-7-6.5-7-11.6a7 7 0 0 1 14 0c0 5.1-7 11.6-7 11.6z"/><circle class="c" cx="12" cy="10" r="2.3"/>',
  wait:
    '<path d="M5.5 2.5h13v2.2c0 3.6-4.3 5.3-4.3 7.3s4.3 3.7 4.3 7.3v2.2h-13v-2.2c0-3.6 4.3-5.3 4.3-7.3S5.5 8.3 5.5 4.7z"/>' +
    '<path class="c" d="M8.5 19.5h7"/>',
  shelter: '<path d="M3 20.5L12 5l9 15.5z"/><path class="c" d="M12 20.5l-2.5-6"/>',
  bighouse: '<path d="M1.5 12.5L7 7l5 4.5L17 7l5.5 5.5h-2v8h-17v-8z"/><path class="c" d="M8 20.5V16M16 20.5V16"/>',
  storehouse:
    '<path d="M4 7l8-4 8 4v8.5H4z"/><path class="l" d="M6.5 16v5M17.5 16v5"/><path class="c" d="M12 15.5V11M4.5 9.5h15"/>',
  barn: '<path d="M3 20.5V10l9-6.5 9 6.5v10.5z"/><path class="c" d="M8.5 20.5v-7h7v7M8.5 13.5l7 7M15.5 13.5l-7 7"/>',
  byre:
    '<path d="M1.5 11L12 2.5 22.5 11l-1.5 1.5L12 5.5l-9 7z"/><path d="M8.3 13.5h7.4l-1 5.7c-.3 1.5-1.4 2.3-2.7 2.3s-2.4-.8-2.7-2.3z"/>' +
    '<path class="l" d="M8.5 13.5c-2 0-3-.5-3-1.7M15.5 13.5c2 0 3-.5 3-1.7"/><path class="c" d="M10.7 16h.01M13.3 16h.01"/>',
  wall:
    '<path d="M4 3h16a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4zM4 10h16a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4zM4 17h16a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4z"/>' +
    '<path class="l" d="M6.5 7.5v2M17.5 7.5v2M6.5 14.5v2M17.5 14.5v2"/>',
  roof:
    '<path d="M6.5 4h11L22 14.5H2z"/><path class="c" d="M4.5 8h15M3 11.2h18M12 4V8M9 8v3.2M15 8v3.2M7 11.2v3.3M12 11.2v3.3M17 11.2v3.3"/>' +
    '<path class="l" d="M5 15.5V20.5M19 15.5V20.5"/>',
  harness:
    '<path fill-rule="evenodd" d="M12 3.5c-4 0-6.5 3.8-6.5 8.8S8 21.5 12 21.5s6.5-4.2 6.5-9.2S16 3.5 12 3.5zM12 7.5c2 0 3 2.3 3 4.8s-1 5.2-3' +
    ' 5.2-3-2.7-3-5.2 1-4.8 3-4.8z"/><path class="l" d="M9 4L8 1.8M15 4l1-2.2M5 13H2M19 13H22"/>',
  lock: '<path d="M5.5 10.5h13V21h-13z"/><path class="l" d="M8.5 10.5v-3a3.5 3.5 0 0 1 7 0v3"/>',
  // the icon review's (12 Dec 2026), as ACT_PATHS
  flame:
    '<path d="' +
    'M12 18c-3 0-5-2-5-4.5 0-2.7 2-4 2.7-7 1.2 1.2 2 2.3 2 3.8.8-.8 1.2-1.9 1.2-3 2.3 1.5 4.1 3.8 4.1 6.2 0 2.5-2 4.5-5 4.5z"/>' +
    '<path class="l" d="M4 21.5l16-3M4 18.5l16 3"/>',
  anvil:
    '<path d="M2.5 7h16v4.2c-2 0-3.3 1-3.3 2.6H9.2C9.2 10.6 6.3 8.6 2.5 7z"/><path d="M9.8 13.8h4.4l1 3.4H8.8z"/>' +
    '<rect x="6" y="17.6" width="12" height="3.4" rx=".5"/>',
  broom:
    '<path class="l" d="M18 3l-6.5 10.5"/><path d="M8.5 12l5.5 3-2 6.5c-3.2-.4-6-2-8.5-4.5z"/><path class="c" d="M7.5 19l2-4M10.3 20.6l1.8-4.2"/>',
  shears:
    '<path class="l" d="M9 13V7a3 3 0 0 1 6 0v6"/><path d="M8.5 12.5H11L7 21.5z"/><path d="M13 12.5h2.5l1.5 9z"/>',
  purse:
    '<path d="M6 8h6l-1 2c2.5 1.2 4 3.5 4 6 0 2.2-2 3.5-6 3.5S3 18.2 3 16c0-2.5 1.5-4.8 4-6z"/><path class="l" d="' +
    'M5 5.5l4 2 4-2"/><circle cx="17.5" cy="10" r="3.8"/><path class="c" d="M17.5 8.3v3.4"/>',
  booth:
    '<path d="M3 10l9-5 9 5z"/><path class="l" d="M5 10.5v10M19 10.5v10"/>' +
    '<rect x="4.5" y="14" width="15" height="2.8"/><path d="M12 5V1.8l3.2 1.2L12 4.2z"/>',
  well: '<path d="M2.8 16.5c0-1 2.1-1.8 4.7-1.8s4.7.8 4.7 1.8V21.5H2.8z"/><path class="l" d="M16 21V9.5M3 4.5l18 7.5M5.5 5.5v8"/>',
  mill:
    '<circle class="l" cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.8"/>' +
    '<path class="l" d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7"/>',
  bridge: '<path d="M1.5 11.5c6-5.5 15-5.5 21 0V16c-6-5.5-15-5.5-21 0z"/><path class="l" d="M6 13v8M18 13v8"/>',
  chapel:
    '<path class="l" d="M12 8V2M10 4h4"/><path d="M5 15l7-7.5 7 7.5-1.5 1V21h-11v-5z"/><path class="c" d="M10.8 21v-3.5h2.4V21"/>',
  churchsmall:
    '<path class="l" d="M8 8V2.5M6.2 4.5h3.6"/><path d="M8 7.5h8l5.5 6.5v7H14v-7z"/><path d="M2.5 14L8 7.5l5.4 6.5v7H2.5z"/>' +
    '<path class="c" d="M6.8 21v-3.5h2.4V21"/>',
  church:
    '<path d="M4 21V9l3-6.5L10 9v12z"/><path d="M10.6 21v-7.8l5-4.2 5.4 4.4V21z"/><path class="c" d="M7 14v3M14.5 21v-3.5H17V21"/>',
  manor:
    '<path d="M1.5 11.5L6 6h12l4.5 5.5z"/><path d="M2.5 12.2h19V21h-19z"/>' +
    '<path class="c" d="M6.5 21v-5.5H9V21M12 15h2M17 15h2M12 18.3h2M17 18.3h2"/>',
  townhouses:
    '<path d="M2 21V9l3.5-4.2L8.6 9v12z"/><path d="M9.2 21V7L12 3.5 14.8 7v14z"/><path d="M15.4 21V11l3.3-4 3.3 4v10z"/>' +
    '<path class="c" d="M5.5 14v2.2M12 11v2.2M18.7 15v2.2"/>',
  marketcross:
    '<path class="l" d="M12 3v12.5M8.5 6.5h7"/><rect x="7" y="15" width="10" height="3"/><rect x="4" y="18.4" width="16" height="2.8"/>',
  guild:
    '<path class="l" d="M3 3v18M3 5h13M8 5v3M14 5v3"/><path d="M6.5 8h9v7.3L11 18.5l-4.5-3.2z"/><path class="c" d="M11 10.3v4.4M8.8 12.5h4.4"/>',
  jetty:
    '<rect x="2" y="7.5" width="14" height="3" rx=".5"/>' +
    '<path class="l" d="M5 10.5v10M9.5 10.5v10M14 10.5v10M2 16c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/>',
  furnace:
    '<path d="M5.8 21L8 6h8l2.2 15z"/><path class="c" d="M9.5 21v-4a2.5 2.5 0 0 1 5 0v4M7.4 11h9.2"/>' +
    '<path d="M12 5c-1.6-1.5-1.2-3 0-4 1.2 1 1.6 2.5 0 4z"/>',
  charcoal:
    '<path d="M2.5 20c1-6 5-9 9.5-9s8.5 3 9.5 9z"/><path class="l" d="M12 10.5V8.5M12.5 6.5c-1.2-1-.3-2.2 1-2.8"/><path class="c" d="M8 16.5h8"/>',
  flag: '<path class="l" d="M6 2.5V21.5"/><path d="M6 4c4-2 8 2 13 0v9c-5 2-9-2-13 0z"/>',
  pick: '<path class="l" d="M13 8L6.5 21"/><path d="M3 9C6.5 4.5 15 2.6 21 6 15 5.6 8.5 6.6 3 9z"/>',
  tongs: '<path class="l" d="M4 21L14 7l1-4M10 21L12 9l5-5"/><circle cx="12.7" cy="9" r="1.6"/>',
  scales:
    '<path class="l" d="M12 3v17M7 20.5h10M4 6h16M4 6l-2.5 6M4 6l2.5 6M20 6l-2.5 6M20 6l2.5 6"/><path d="' +
    'M1 12h6a3 2.5 0 0 1-6 0z"/><path d="M17 12h6a3 2.5 0 0 1-6 0z"/>',
  sled: '<path class="l" d="M3 17.5h15c2 0 3-1 3-3M5.5 17.5v-3M14.5 17.5v-3"/><path d="M5 8h11v6H5z"/><path class="c" d="M5 11h11"/>',
  net: '<path class="l" d="M4 4h16l-3 16H7zM9 4l1.2 16M15 4l-1.2 16M4.8 9h14.4M5.6 14.5h12.8"/>',
  anchor:
    '<circle class="l" cx="12" cy="5" r="2"/><path class="l" d="M12 7v14M8 10h8M4.5 14c0 4 3.5 7 7.5 7s7.5-3 7.5-7"/><path d="' +
    'M2 16.5l2.5-3.5 2.5 3.5zM17 16.5l2.5-3.5 2.5 3.5z"/>',
  spindle:
    '<path class="l" d="M12 2v20"/><path d="M7.5 16h9l-1.3 3H8.8z"/><path d="M9 5h6c.5 2.5.5 6 0 8.5H9c-.5-2.5-.5-6 0-8.5z"/>' +
    '<path class="c" d="M9.3 8h5.4M9.3 11h5.4"/>',
  loom:
    '<path class="l" d="M4 21.5L6 3M20 21.5L18 3"/><rect x="4.5" y="3.8" width="15" height="2.8"/>' +
    '<path class="l" d="M9 6.5v9M15 6.5v9"/><circle cx="9" cy="17.8" r="1.6"/><circle cx="15" cy="17.8" r="1.6"/>' +
    '<path class="l" d="M12 6.5v9"/><circle cx="12" cy="17.8" r="1.6"/>',
  enlarge: '<path class="l" d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/>',
  reduce: '<path class="l" d="M14 4v6h6M10 20v-6H4M20 4l-6 6M4 20l6-6"/>',
  qfront: '<path class="l" d="M10.5 11h9.5M10.5 16h9.5M10.5 21h9.5M5 10V3.5M2 6.5l3-3 3 3"/>',
  qback: '<path class="l" d="M10.5 3h9.5M10.5 8h9.5M10.5 13h9.5M5 14v6.5M2 17.5l3 3 3-3"/>',
};
// an act's icon; a name the acts do not draw but the goods do is the good's (a job shows what it gives: timber, the cart, a boat),
// and any other takes the hoe
const actIcon = (k) =>
  ACT_PATHS[k]
    ? drawings(svgIcon(24, 24, ACT_PATHS[k], ICON_STROKE), { stencil: ACT_STEN[k] })
    : GOOD_PATHS[k]
      ? goodIcon(k)
      : drawings(svgIcon(24, 24, ACT_PATHS.hoe, ICON_STROKE), { stencil: ACT_STEN.hoe });
// a job kind's icon (sim/kinds); a kind not named here takes the hoe
const KIND_ICON = {
  rite: 'church',
  evening: 'church',
  wedding: 'married',
  hired: 'people',
  sell: 'walk',
  smith: 'walk',
  salttrip: 'salt',
  visit: 'walk',
  errand: 'walk',
  party: 'walk',
  sow: 'sow',
  gather: 'gathered',
  reap: 'sickle',
  mow: 'mow',
  rake: 'rake',
  haul: 'hay',
  hay: 'hay',
  wood: 'chop',
  fell: 'chop',
  grub: 'stump',
  timber: 'chop',
  pick: 'stone',
  quarry: 'pick',
  raise: 'build',
  wallstone: 'build',
  raisestage: 'build',
  mendfacility: 'build',
  enlargechurch: 'build',
  givewalls: 'mill',
  wallchurch: 'wall',
  churchstone: 'stone',
  brew: 'ale',
  salt: 'salt',
  slaughter: 'cull',
  restore: 'build',
  foundation: 'build',
  walls: 'wall',
  roof: 'roof',
  mend: 'fence',
  smelt: 'furnace',
  smeltcopper: 'furnace',
  kettle: 'kettle',
  ironpot: 'cookpot/iron',
  ironware: 'ironware',
  ironload: 'ironware',
  mendtools: 'anvil',
  melt: 'furnace',
  poles: 'chop',
  cobble: 'shoes',
  harness: 'harness',
  spin: 'spindle',
  weave: 'loom',
  stitch: 'hanging',
  loom: 'loom',
  workfence: 'fence',
  plow: 'hoe',
  repair: 'build',
  fish: 'fish',
  grind: 'quern',
  manure: 'fork',
  weed: 'weed',
  clear: 'stump',
  break: 'spade',
  reclaim: 'weed',
  meadow: 'stump',
  // the icon review (12 Dec 2026): every kind its own icon, an act's or a good's (actIcon), none left on the hoe but those of the hoe
  hunt: 'hunt',
  shear: 'shears',
  buy: 'purse',
  sweep: 'well', // the well's sweep, its long lifting pole
  fire: 'flame',
  fireware: 'crockery',
  kilnfire: 'flame',
  tilefire: 'flame',
  carve: 'crockery',
  blaze: 'chop', // a trail blazed: marks cut in the trees
  forge: 'anvil',
  booth: 'booth',
  shelter: 'shelter',
  clearsite: 'stump',
  green: 'green',
  well: 'well',
  wellstone: 'well',
  housewell: 'well',
  barnbase: 'barn',
  barnwalls: 'barn',
  barnroof: 'barn',
  byrewalls: 'byre',
  byreroof: 'byre',
  storewalls: 'storehouse',
  storeroof: 'storehouse',
  hearth: 'flame', // a cottage's hearth and door (VB-2164)
  rebuildwalls: 'wall',
  rebuildroof: 'roof',
  timberroof: 'roof',
  laytiles: 'rooftile',
  newroof: 'roof',
  timberframe: 'timber',
  hallcellar: 'stone',
  hallframe: 'timber',
  hallroof: 'roof',
  halldecor: 'chop', // cut in the wood of the house, as a blaze is
  turngate: 'fence',
  firewood: 'wood',
  cutpile: 'wood',
  leftTimber: 'timber',
  leftGrain: 'grain',
  leftGoods: 'sack',
  leftHay: 'hay',
  leftCart: 'cart',
  cart: 'cart',
  mendcart: 'cart',
  boat: 'boat',
  tarboat: 'boat',
  tarpit: 'tar',
  burntar: 'tar',
  burncharcoal: 'charcoal',
  tarhouse: 'tar',
  boilsalt: 'salt',
  boilaway: 'salt',
  dry: 'driedfish',
  rackfish: 'driedfish',
  dig: 'spade',
  ditch: 'spade',
  workclear: 'stump',
  herd: 'beast',
  lead: 'beast',
  drove: 'beast',
  cutWhet: 'whetstone',
  hewGrind: 'grindstone',
  hewQuern: 'quern',
  hewMillstones: 'millstones',
  dressStones: 'millstones',
  wallMill: 'mill',
  millstuff: 'mill',
  millgrain: 'mill',
  grindAtMill: 'mill',
  raiseStone: 'memorial',
};
// An icon by its name in the tables of this page: a good's (goodIcon), or an act's after a "!".
const iconOf = (k) => (k[0] === '!' ? actIcon(k.slice(1)) : goodIcon(k));
// The things the kinds need and give (sim/kinds THINGS), where the thing's key is not already its icon's name. The one table for the
// guide and for every recipe (page/ui2land, page/ui2place); tests/icons.js fails when a thing draws the blank tile, or another icon
// than the good it is.
const THING_ICON = {
  firewood: 'wood',
  iron: 'metal',
  copper: 'metal',
  'copper ore': 'ore',
  tools: 'tool/axe',
  pots: 'pot',
  manure: '!fork',
  harness: '!harness',
  'wild food': 'gathered',
  fleece: 'wool',
  loom: '!loom',
  bloomery: '!furnace',
  'copper furnace': '!furnace',
  house: '!home',
  barn: '!barn',
  byre: '!byre',
  storehouse: '!storehouse',
  booth: '!booth',
  green: '!green',
  well: '!well',
  trail: '!road',
  'tar pit': 'tar',
  facility: '!mill',
};
const thingIcon = (t) => iconOf(THING_ICON[t] || t);

// @sys page/goodicons: the icons of goods and measures in the panels (VB-664, VB-1589), one icon a kind wherever it is shown, in line and in stencil
// Goods and measures in the panels (VB-664): one icon a kind, wherever it is shown; 24 by 24, the action bar's stroke.
const GOOD_PATHS = {
  grain:
    '<path d="M12 21V8M12 8c-2-1-2.5-3 0-5 2.5 2 2 4 0 5zM12 12c-3 0-4-2-4-4 2.5 0 4 1.5 4 4zM12 12' +
    'c3 0 4-2 4-4-2.5 0-4 1.5-4 4zM12 16.5c-3 0-4-2-4-4 2.5 0 4 1.5 4 4zM12 16.5c3 0 4-2 4-4-2.5 0-4 1.5-4 4z"/>',
  seed: SPROUT,
  // a crop each (VB-355): rye's ear is slim and awned beside barley's (the grain icon); a pod of peas; fallow, the resting ground
  wheat: '<path d="M12 21V5m0 3q-5 0-4-5 4 1 4 5Zm0 4q5-1 4-6-4 2-4 6Zm0 3q-6 0-5-6 5 2 5 6Zm0 3q6-1 5-6-5 2-5 6Z"/>',
  oats:
    '<path d="M12 21.5V3M12 4.5c4 0 6.5 1.5 7.5 4.5M12 4.5c-4 0-6.5 1.5-7.5 4.5M12 10.5c2.5 0 4 1.2 4.5 3.5M12 10.5c-2.5 0-4 1.2-4.5 3.5"/>' +
    '<ellipse fill="currentColor" cx="19.7" cy="11.5" rx="1" ry="2"/><ellipse fill="currentColor" cx="4.3" cy="11.5" rx="1" ry="2"/>' +
    '<ellipse fill="currentColor" cx="16.7" cy="16.5" rx="1" ry="2"/><ellipse fill="currentColor" cx="7.3" cy="16.5" rx="1" ry="2"/>',
  rye: '<path d="M12 21V7M12 7l-1.3-4M12 7l1.3-4M12 10.5l-3-3.5M12 10.5l3-3.5M12 14l-3-3.5M12 14l3-3.5M12 17.5l-3-3.5M12 17.5l3-3.5"/>',
  peas:
    '<path d="M4 16c1-7 8-11 16-10-1 8-6 13-13 13-1.5 0-2.5-1.5-3-3z"/><circle cx="9.3" cy="14.2" r="1.5"/>' +
    '<circle cx="12.8" cy="11.5" r="1.5"/><circle cx="16" cy="8.8" r="1.3"/>',
  // gathered food (VB-118): berries on a stalk
  gathered:
    '<path d="M12 3c0 3-1 5-3 7M12 3c1 3 3 4 5 5"/><circle cx="8" cy="14" r="3"/><circle cx="14.5" cy="12.5" r="3"/>' +
    '<circle cx="11.5" cy="18.5" r="3"/>',
  fallow: '<path d="M3 15c3-2 6-2 9 0s6 2 9 0M3 19c3-2 6-2 9 0s6 2 9 0M7 11l1-3M8 11l1.5-2M16 11l-1-3M15 11l-1.5-2"/>',
  // the larder (Kim, 24 Dec 2026): the rations' loaf, the clay pot on its feet and the iron one on its hook, each its own beside the
  // cook's steaming pot (ACT_PATHS.pot); flour in an open sack, the tied sack being whatever is in store
  flour:
    '<ellipse cx="12" cy="9" rx="6.5" ry="2"/>' +
    '<path d="M5.5 9C4 13 3.7 17.5 5 21.5h14c1.3-4 1-8.5-.5-12.5M7.5 7.5C8.5 4.5 10 3 12 3s3.5 1.5 4.5 4.5"/>' +
    '<path d="M12 19v-4.5M12 17l-2-2M12 17l2-2"/>',
  meals:
    '<path d="M4.5 18.5c-2.3-1.5-2.5-5 0-7C7 9.2 9.5 8 12 8s5 1.2 7.5 3.5c2.5 2 2.3 5.5 0 7z"/>' +
    '<path d="M7.5 15l1.5-3.5M11.5 15l1.5-3.5M15.5 15l1.5-3.5"/>',
  // the farm's tools (VB-2243), each as the work it is for
  'tool/ploughshare': ACT_PATHS.hoe,
  'tool/spade': ACT_PATHS.spade,
  'tool/sickle': ACT_PATHS.sickle,
  'tool/scythe': ACT_PATHS.mow,
  'tool/axe': ACT_PATHS.chop,
  mending: ACT_PATHS.anvil, // a smith's mending of tools, in the Wanted lens (page/ui2want)
  ironware:
    '<path d="M3 4.5h7v15H3zM14 4.5h7v15h-7zM10 7h4M10 12h4M10 17h4"/><path d="M6.5 8v.1M6.5 16v.1M17.5 8v.1M17.5 16v.1"/>', // a hinge
  'cookpot/iron':
    '<path d="M12 1.5v3M5 10.5c0-4 3-6 7-6s7 2 7 6M3 10.5h18"/><path fill="currentColor" d="M5 10.5h14c0 5.5-2 9-7 9s-7-3.5-7-9z"/>' +
    '<path d="M7.5 18l-1 3.5M16.5 18l1 3.5"/>',
  cookpot:
    '<path d="M5 7.5h11M6.5 7.5c-2.2 1.8-3.2 4-3.2 6.3 0 3.5 3 5.7 7.2 5.7s7.2-2.2 7.2-5.7c0-2.3-1-4.5-3.2-6.3"/>' +
    '<path d="M17.3 11.5l4.7-3M6.3 18.5l-1 3M14.7 18.5l1 3"/>',
  crockery:
    '<path d="M2.5 11h13c0 5-2.5 8-6.5 8s-6.5-3-6.5-8zM6.5 21.5h5"/><ellipse cx="19.5" cy="6" rx="2" ry="3"/><path d="M19.5 9v12.5"/>',
  // roof tiles: three flat tiles hung in two courses, the lower over the joint of the upper
  rooftile:
    '<path d="M3.5 3h8.5v7a4.25 4.25 0 0 1-8.5 0zM12 3h8.5v7a4.25 4.25 0 0 1-8.5 0z"/>' +
    '<path d="M7.75 14.2V17a4.25 4.25 0 0 0 8.5 0v-2.8"/>',
  sheaves: '<path d="M8 21l2-9M16 21l-2-9M12 21v-9M7 12h10M10 12L7 4M12 12V3M14 12l3-8M9 12L4 7M15 12l5-5"/>',
  hay: ACT_PATHS.hay,
  wood: '<circle cx="7" cy="16" r="3.5"/><circle cx="17" cy="16" r="3.5"/><circle cx="12" cy="8.5" r="3.5"/><path d="M7 16h.01M17 16h.01M12 8.5h.01"/>',
  tree: '<path d="M12 21v-5M12 3l-5 7h2.5L5.5 16h13L14.5 10H17z"/>',
  // timber (Kim, 27 Nov: a job shows what it gives): two felled logs, their cut ends showing
  timber:
    '<path d="M5 5.5h13a2.5 2.5 0 0 1 0 5H5M5 13.5h13a2.5 2.5 0 0 1 0 5H5"/><ellipse cx="5" cy="8" rx="2" ry="2.5"/><ellipse cx="5" cy="16" rx="2" ry="2.5"/>',
  stone: '<path d="M4 18l2-7 5-4 6 1 3 6-2 4zM11 7l1 5 6 2M12 12l-6 1"/>',
  clay:
    '<path d="M8 13C5.8 10.5 6 7.5 7.2 5h9.6c1.2 2.5 1.4 5.5-.8 8"/><ellipse cx="12" cy="5" rx="4.8" ry="1.7"/><path d="M6.5 9.5h11"/>' +
    '<rect x="2.5" y="13" width="19" height="2.7" rx="1"/><path d="M12 15.7V21M8 21h8"/>',
  ore: '<path d="M5 19l-1-6 4-6 6-2 5 4 1 7-4 3zM8 7l3 5-2 6M11 12l6-1"/><path d="M14.5 15h.01M7 14h.01"/>',
  peat: '<path d="M3 15h8v5H3zM13 15h8v5h-8zM8 9h8v5H8zM6 17.5h2M16 17.5h2M11 11.5h2"/>',
  wool:
    '<path d="M7 19.5a4.6 4.6 0 0 1-2.2-8.6A4.6 4.6 0 0 1 9 5.5a4.5 4.5 0 0 1 7 .4 4.6 4.6 0 0 1 3.6 5.6 4.2 4.2 0 0 1-2.6 8z"/>' +
    '<path d="M8 14a2 2 0 1 1 2 2M13.5 11a1.8 1.8 0 1 1 1.8 1.8"/>',
  fish: ACT_PATHS.fish,
  rackFish: ACT_PATHS.fish, // the catch waiting by the drying rack
  salt: '<path d="M4 13h16l-1.5 8h-13zM4.8 17h14.4M6 13c1.5-3.8 3.5-6 6-6s4.5 2.2 6 6"/><path d="M12 3h.01M7.5 5h.01M16.5 5h.01"/>',
  hide: '<path d="M7 4c3 1.5 7 1.5 10 0l1.5 4-2 2.5.8 8.5c-3.5 1.2-7.1 1.2-10.6 0l.8-8.5-2-2.5z"/>', // a stretched hide
  charcoal: ACT_PATHS.charcoal,
  tar:
    '<path d="M7 4h10c1.5 3 1.5 13 0 16H7C5.5 17 5.5 7 7 4zM6.2 7.5h11.6M6.2 16.5h11.6"/>' +
    '<path fill="currentColor" d="M12 9.5c1.2 1.5 1.7 2.2 1.7 3a1.7 1.7 0 0 1-3.4 0c0-.8.5-1.5 1.7-3z"/>',
  water: ACT_PATHS.water,
  cart: '<path d="M3 5v5.5h14V5M17 10.5l5.5-2M3 7.7h14"/><circle cx="10" cy="16" r="5"/><path d="M10 11v10M5 16h10"/>',
  boat: '<path d="M3 14h18l-3 5H6zM12 14V4l6 7h-6"/>',
  quern: ACT_PATHS.quern,
  meat:
    '<path d="M9.3 14.7C5.8 11 7.3 5.3 12 3.6c4.7-1.6 9 2 8.5 6.6-.6 4.8-6.5 7.9-11.2 4.5z"/>' +
    '<path d="M8.3 13.3l-3 3a1.9 1.9 0 1 0-1.7 3.1 1.9 1.9 0 1 0 3.1 1.7l4-4.8M16.3 7c1 .6 1.3 1.6 1.2 2.8"/>',
  butter: '<path d="M8 21h8l1-11H7zM7.5 14h9M12 10V3M10 3h4"/>',
  milk: ACT_PATHS.pail,
  field: '<path d="M3 19l4-13h10l4 13zM10 6l-2 13M14 6l2 13M5.2 12h13.6"/>',
  meadow:
    '<path d="M3 20h18M6 20c0-4-1-6-2-8M8 20c0-5 1-8 2-10M12 20c0-4-.5-6-1.5-8M15 20c0-5 1-8 2.5-10M18 20c0-3 1-5 2-6"/>',
  beast: '<path d="M4 9l2-3 1 2h8l3-2 2 2-1 3v3l-1 5h-2l-.5-4H9.5L9 19H7l-1-5c-1.5-1-2-3-2-5z"/>',
  // the herd by kind (Kim, 12 Dec 2026: the Cull act): a cow, horned and in milk; a calf; a ewe in her wool; a lamb
  cow:
    '<path d="M2.5 10L4 8l2.5.5L8 9h10q2.5 0 2.5 2.5V14q0 1.5-1.5 1.5H9.5Q7 15.5 7 12.5H5L3.5 12z"/>' +
    '<path d="M4.3 8.2q-1.4-.4-1.3-2.2M6.4 8.4q1.3-.3 1.6-2M20.5 11.5l1 4M10 15.5V20M18.5 15.5V20M14 15.5v1.5"/>',
  calf:
    '<path d="M4 12l1.6-1.8 2 .3 1.6.7h6.3q2 0 2 2v1.6q0 1.2-1.2 1.2H10.2q-2 0-2-2.5H6.6L5 13.2z"/>' +
    '<path d="M5.6 10.2l-.7-1.3M17.5 12.5l.8 3M10.6 15.8v4.7M16 15.8v4.7"/>',
  sheep:
    '<path d="M8 9.5a2.2 2.2 0 0 1 3.6-1 2.2 2.2 0 0 1 3.8 0 2.2 2.2 0 0 1 3.6 1.8 2.2 2.2 0 0 1 0 3.9' +
    ' 2.2 2.2 0 0 1-3.4 2 2.2 2.2 0 0 1-3.6 0 2.2 2.2 0 0 1-3.6-1.2"/>' +
    '<path d="M8.4 10.2L5 9.8q-2 .3-1.5 2.4L6 14l2.3-.6zM5.5 10l-1-1.6M10 16.3V20M17 16.3V20"/>',
  lamb:
    '<path d="M9.2 12.2a1.7 1.7 0 0 1 2.8-.8 1.7 1.7 0 0 1 2.9 0 1.7 1.7 0 0 1 2.8 1.4 1.7 1.7 0 0 1 0 3' +
    ' 1.7 1.7 0 0 1-2.6 1.5 1.7 1.7 0 0 1-2.8 0 1.7 1.7 0 0 1-2.8-.9"/>' +
    '<path d="M9.5 12.8L6.6 12.3q-1.7.2-1.3 2l2 1.5 1.9-.5zM7 12.4l-.9-1.4M11 17.2V21M16.3 17.2V21"/>',
  health: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  hunger:
    '<g transform="rotate(14 12 12)"><ellipse cx="12" cy="8.5" rx="9.5" ry="4.2"/><path d="M2.5 8.5c0 6.5 4 11 9.5 11s9.5-4.5 9.5-11"/>' +
    '</g><path d="M10.5 8.7h.01M14 9.7h.01"/>',
  legacy: '<path d="M4.5 3.5h15M6.5 3.5v16.5l5.5-4 5.5 4V3.5"/>',
  renown: '<path d="M12 2.8l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.4l-5.8 3.2 1.3-6.5L2.7 9.6l6.5-.8z"/>',
  standing: '<path d="M4 18h16M5 15l-1-8 5 4 3-6 3 6 5-4-1 8z"/>',
  people: `<g transform="scale(1.2)" stroke-width="1.42">${PEOPLE}</g>`, // the bars' (ICON.people), on the 24 box
  fence: ACT_PATHS.fence, // one fence, the act's and the good's (the icon review, 12 Dec 2026)
  // what wears a body down beside hunger and illness (Kim, 24 Dec 2026): a cold night, the snowflake being winter's; bad water; lost sleep
  chill:
    '<circle cx="12" cy="6" r="3"/><path d="M7.5 21v-5c0-3 1.7-4.7 4.5-4.7s4.5 1.7 4.5 4.7v5zM9.5 16h5"/>' +
    '<path d="M4 8l-1.5 2.5L4 13l-1.5 2.5L4 18M20 8l1.5 2.5L20 13l1.5 2.5L20 18"/>',
  foul:
    '<path d="M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z"/>' +
    '<path fill="currentColor" d="M10 12.5h.01M13.8 11.8h.01M12 15.3h.01M9.3 16h.01M14.7 15.5h.01M12 18h.01" stroke-width="2"/>',
  tired: ACT_PATHS.idle,
  // worn out: bent, leaning on a staff; a rest: seated on a bench (Kim, 2 Jan 2027)
  worn: '<circle cx="15" cy="6" r="2.6"/><path d="M12.8 8.8C8.5 9 6 11.5 6.5 15.5l4 2V21M6.5 15.5L4.5 21M11.5 10.5l2.5 4h5M19 9v12"/>',
  rest: '<circle cx="9" cy="5.5" r="2.7"/><path d="M9 9.5v6.5h6.5V21M3 16h6M4.5 16v5M9 11.5l5 1.5"/>',
  cold: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
  soil:
    '<path d="M3 8.5h18v12.5H3z"/><path d="M3 13.5c3-1.5 6 1.5 9 0s6-1.5 9 0M7 17.5h.01M12 17.2h.01M16.5 17.8h.01"/>' +
    '<path d="M6.5 8.5L5 4.5M9.5 8.5V5.5M14.5 8.5V5.5M17.5 8.5l1.5-4"/>',
  heir: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14.5 8.5l2 2"/>',
  // two hearts, the one behind the other: a pair that courts (VB-036)
  courting:
    '<path d="M9.5 18c-3.8-2.6-6-4.9-6-7.5a3.1 3.1 0 0 1 6-1.3 3.1 3.1 0 0 1 6 1.3c0 2.6-2.2 4.9-6 7.5z"/>' +
    '<path d="M15.2 6.6a3 3 0 0 1 5.3 1.9c0 2.6-2.2 4.9-6 7.5"/>',
  holder: ACT_PATHS.home,
  // a pawn's mood and its modifiers for an event (VB-062): a face; two rings; a swaddled child; a falling tear
  mood: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c2 2 5 2 7 0M9 9.5h.01M15 9.5h.01"/>',
  married: '<circle cx="9" cy="13" r="5"/><circle cx="15" cy="13" r="5"/><path d="M10.5 6l1.5-2.5L13.5 6"/>',
  child:
    '<circle cx="12" cy="6.5" r="3"/><path d="M8 11c0-1 1.5-1.5 4-1.5s4 .5 4 1.5v6c0 2.5-1.5 3.5-4 3.5s-4-1-4-3.5zM8 14h8"/>',
  grieving:
    '<circle cx="12" cy="10" r="7"/><path d="M8.5 13c2-1.5 5-1.5 7 0M9 8.5h.01M15 8.5h.01M16.5 12c1 2 1.5 3 1.5 4a1.5 1.5 0 0 1-3 0c0-1 .5-2 1.5-4z"/>',
  friend:
    '<circle cx="7.5" cy="8" r="2.7"/><circle cx="16.5" cy="8" r="2.7"/>' +
    '<path d="M2.5 20c0-4 2-6.5 5-6.5 2 0 3.5 1 4.5 3 1-2 2.5-3 4.5-3 3 0 5 2.5 5 6.5"/>',
  tile: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>',
  // ale (VB-698's made good): a tankard; the household's plan (VB-256): a list of what is to be done, ticked
  ale: ACT_PATHS.ale,
  plan: '<path d="M6 3h12v18H6zM9 8l1.2 1.2L12.5 7M14 8.5h2M9 13l1.2 1.2 2.3-2.2M14 13.5h2M9 18h7"/>',
  // the icon review (12 Dec 2026): the goods that showed a blank tile (yarn, cloth, the potter's pot, the stones, iron, bog ore, poles,
  // the memorial), the larder's kept fish, the pawn panel's own marks (a story, an illness, rags), and the goods, beasts, weather and
  // Decisions of the systems planned, drawn ahead (tools/icons-page.js marks them planned)
  yarn: '<circle cx="11" cy="11" r="7"/><path d="M5 8.5c4 0 9 3 11 7.5M4.5 12.5c3 0 6 2 7.5 5.5M8 4.6c3 1.5 6 5 7 9M16 17c2 2 3.5 2.5 5.5 2.5"/>',
  cloth:
    '<ellipse cx="5.5" cy="7" rx="2.5" ry="3.5"/>' +
    '<path d="M5.5 3.5h13c1.5 0 2.5 1.5 2.5 3.5s-1 3.5-2.5 3.5h-13M9 10.5v10c1.7-1.2 3.3-1.2 5 0s3.3 1.2 5 0v-10"/>',
  pot: '<path d="M8.5 3.5h7v3C19 8 20 11 20 14c0 4.3-3.5 7.5-8 7.5S4 18.3 4 14c0-3 1-6 4.5-7.5zM5.5 12h13"/>',
  whetstone: '<path d="M7.8 2.5h5.4l2 17.5c0 1.2-1.2 1.8-4.2 1.8S7 21.2 7 20z"/><circle cx="10.5" cy="5.5" r="1"/>',
  grindstone:
    '<circle cx="12" cy="10" r="6.5"/><circle cx="12" cy="10" r="1.2"/><path d="M12 10h7.5v3M5 21.5l3-5.5M19 21.5l-3-5.5"/>',
  // a pair of millstones, side on: the runner over the bed stone, the runner's eye on top
  millstones:
    '<ellipse cx="12" cy="7" rx="9" ry="3"/><ellipse cx="12" cy="7" rx="2" ry=".8"/>' +
    '<path d="M3 7v3.5c0 1.7 4 3 9 3s9-1.3 9-3V7M3 14.5V18c0 1.7 4 3 9 3s9-1.3 9-3v-3.5"/>',
  metal: '<path d="M2 18.5l2.2-6.5h9.6l2.2 6.5zM4.2 12l4-4.5h9.3L13.8 12M17.5 7.5l4.5 6-6 5"/>',
  // a copper kettle (VB-739): a round belly on a flat foot, its bail over the top
  kettle: '<path d="M5 11h14c0 5-3 9-7 9s-7-4-7-9zM8 20.5h8M5 11c0-4 3-7 7-7s7 3 7 7"/>',
  'ore/bog':
    '<path d="M5.5 14.5l2.3-4.6 4.2-1.6 4.2 1.6 2.3 4.6zM9 10.5l2 3.5M14 10l1 4M3 17.5c3-1.5 6-1.5 9 0s6 1.5 9 0M3 21c3-1.5 6-1.5 9 0s6 1.5 9 0"/>',
  poles: '<path d="M5 3l2 18.5M9.5 3l.8 18.5M14.5 3l-.8 18.5M19 3l-2 18.5M4.5 8h15M5 15.5h14"/>',
  memorial: '<path d="M7 21V8c0-3.2 2.2-5.3 5-5.3s5 2.1 5 5.3v13M4.5 21.5h15M10 8c0 3 4 3 4 6s-4 3-4 5"/>',
  herring:
    '<path d="M7 3h10c1.5 3 2 6 2 9s-.5 6-2 9H7c-1.5-3-2-6-2-9s.5-6 2-9z"/><path d="M8 12c1.5-2 4-2.5 6-1l2.5-1.5v5L14 13c-2 1.5-4.5 1-6-1z"/>',
  driedfish:
    '<path d="M3 4h18M7 4v2M17 4v2M7 6c-2 3-2 9 0 12l-1.5 3h3L7 18c2-3 2-9 0-12zM17 6c-2 3-2 9 0 12l-1.5 3h3L17 18c2-3 2-9 0-12z"/>',
  story: '<path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  ill:
    '<path d="M2.5 7.5V21M2.5 17.5h19M21.5 21v-5.5c0-2-1.3-3.5-3.5-3.5h-7.5v5.5"/><circle cx="6.5" cy="13" r="2"/>' +
    '<path d="M7 8.5c-1.3-1.3 1.3-2.5 0-4M11.5 8.5c-1.3-1.3 1.3-2.5 0-4M16 8.5c-1.3-1.3 1.3-2.5 0-4"/>',
  dress: '<path d="M8 3l-5 4 3 3 2-1v12h8V9l2 1 3-3-5-4c-1 2-2 3-4 3S9 5 8 3z"/>',
  // a pair of turnshoes (VB-1620, sim/leather): a low leather shoe laced at the ankle
  shoes:
    '<path d="M3 18v-3.5c0-1 .8-1.5 1.5-1.5H8l1.5-5h3l.5 3.5c3 1 6 1.8 7 3.5.5.8.5 1.7.5 2.5zM3 21h18M10 11h2.5"/>',
  horseshoe:
    '<path d="M5 20.5V11a7 7 0 0 1 14 0v9.5h-3.5V11a3.5 3.5 0 0 0-7 0v9.5zM7 13v.5M17 13v.5M7.8 8.3v.5M16.2 8.3v.5"/>',
  // salmon rapids (world/landmarks): a fish leaping over broken water
  rapids:
    '<path d="M4 13c1-6 7-9.5 13-7.5-1 5-6 8-10.5 7.5zM4 13l-1.5-2.5M4 13l-1 3M14 7.5h.01"/>' +
    '<path d="M2.5 20c2-2 4-2 6 0s4 2 6 0 4-2 6.5 0"/>',
  seal:
    '<path d="M21 17c-2 1.5-5 2-8 2-4 0-7-1-8.5-3C3 14 3 11 5 9.5 6.5 8.3 8.5 8.5 9 10c.5 1.5 1 3 3 4 2.5 1.2 6 1 9 3zM15 18.8l1 2.7M18 18.3l2 2.2"/>' +
    '<path d="M6 11h.01"/>',
  oil: '<path d="M3.5 14h13c0 3-2.9 5.5-6.5 5.5S3.5 17 3.5 14zM16.5 14l4-2M10 14v-3M10 9c-1.2-1-1.2-2.5 0-3.5 1.2 1 1.2 2.5 0 3.5z"/>',
  tithe: '<path d="M7 21l2-8M13 21l-2-8M10 21v-8M6 13h8M9 13L6 6M10 13V5M11 13l3-7M18 3v8M15.5 5.5h5"/>',
  rent: '<path d="M5 21l1.5-7M11 21l-1.5-7M8 21v-7M4 14h8M7 14L4.5 7M8 14V6M9 14l2.5-7M14 13h7M18 10l3 3-3 3"/>',
  lease: '<path d="M5 3h12v13H5zM8 7h6M8 10h6"/><circle cx="12" cy="18.5" r="2.5"/>',
  torp: '<path d="M3 12l6-5.5 6 5.5M4.5 11v9h9v-9"/><circle cx="18.5" cy="8.5" r="2.3"/><path d="M18.5 11v9.5M18.5 15.5h2.3M18.5 18.3h2.3"/>',
  wedmove:
    '<circle cx="7" cy="13.5" r="4"/><circle cx="12.5" cy="13.5" r="4"/><path d="M15.5 6H21M18.2 3.3L21 6l-2.8 2.7"/>',
  endow: '<path d="M3 10h18v10H3zM3 10c0-3 2-5 4-5h10c2 0 4 2 4 5M3 13.5h18M11 12.3h2v3h-2z"/>',
  refuse: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  pig:
    '<path d="' +
    'M4 12c0-3 3-5 7-5h4c3 0 5 2 5.5 4.5l1.5.5v3l-2 .5c-.5 1.5-1.5 2.5-3 3l-.5 2.5h-2l-.3-2h-4.4l-.3 2h-2L7 18c-2-1-3-3-3-6z' +
    'M4 12c-1 0-1.8-1-1.3-2M17 10h.01"/>',
  goat: '<path d="M5 9.5h10l2.5-2 .5-4 1.5 3.5L19 9l1.5 2.5-1 1-2-.8-1 1.8v6.5h-1.5l-.5-4.5H8.5L8 20h-1.5L6 15c-1.5-1-2-3-1-5.5zM18.5 12.5l-.3 3"/>',
  horse:
    '<path d="M4 11c1-2 3-3 6-3h5l2-4 1.5 1 2.5 3.5-1 1.5-2-.5-1.5 2v8h-1.5l-.7-5H9l-.8 5H6.5l-.5-6c-1 0-1.5 1-2.5 3 0-2 0-3.5.5-5.5z"/>',
  ox: '<path d="M3 6c1 2 3 3 5 3M21 6c-1 2-3 3-5 3M8 9h8v4c0 3-1.5 6-4 6s-4-3-4-6zM10.5 16h.01M13.5 16h.01M2 11.5h20"/>',
  hen:
    '<path d="M8 8c0-2 1.5-3.5 3-3.5S14 6 14 8l1 6 5-4c1 6-2 9-7 9-4 0-7-2.5-7-6 0-2 1-4 2-5zM11 4.5l.5-2 1.5 1.5' +
    'M7.5 8.5L5.5 9l2 1M10 19l-1 2.5M13 19l1 2.5"/>',
  rain: '<path d="M7 14a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5 1.5A3.3 3.3 0 0 1 17 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
  storm:
    '<path d="M7 14a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5 1.5A3.3 3.3 0 0 1 17 14z"/><path d="M12.5 14l-2.5 4h3.5L11 22"/>',
  ice: '<path d="M2 14l4-4h16l-4 4zM2 14v3h16v-3M18 17l4-4v-3M9.5 10L8 12l1.5 2M15.5 10l-2 2 .8 2"/>',
  skuta: '<path d="M2.5 15h19l-2.5 4.5H5zM2.5 15l-1-3M21.5 15l1-3M12 15V3M7 5h10l-1 8H8z"/>',
  rowboat: '<path d="M2.5 12h19l-3 5H5.5zM5.5 8L9 21M18.5 8L15 21"/>',
  // the ground's rock (Kim, 15 Dec: a tile's bedrock under a mountain, its field stones by their kind): the mountain, and a stone of
  // each bedrock (world/geology ROCKS): granite speckled, limestone in blocks, sandstone in layers, slate in thin slabs, marble veined,
  // soapstone a smooth worked pebble
  mountain: '<path d="M2 20l7-13 4 7 3-4 6 10zM6.5 11.5l2.5 1.5 2-1.5"/>',
  granite: '<path d="M4 18l2-7 5-4 6 1 3 6-2 4z"/><path d="M9 12h.01M13 10.5h.01M15.5 14h.01M10 15.5h.01M13 15h.01"/>',
  limestone: '<path d="M4 18V9l3-3h10l3 3v9zM4 12h16M4 15h16M9 12v3M15 9v3M12 15v3"/>',
  sandstone: '<path d="M3 18c0-5 4-9 9-9s9 4 9 9zM5 15c2-1 4 1 7 0s5-1 7 0M8 12c1.5-.7 3 .7 4.5 0s3-.7 4 0"/>',
  slate: '<path d="M3 19h13l5-3H8zM4 14.5h13l4-3H8zM5 10h12l3-3H8z"/>',
  marble: '<path d="M4 18l2-7 5-4 6 1 3 6-2 4z"/><path d="M7 15c2 0 3-3 5-3s3 2 5 1M11 9c0 2-1 3 1 3"/>',
  soapstone: '<path d="M4 15c0-4 4-7 8-7s8 3 8 7-4 5-8 5-8-1-8-5z"/><path d="M8.5 13c1.5 2 5.5 2 7 0"/>',
};
// The same goods and measures as stencils (VB-1163), by GOOD_PATHS' keys.
const HEART_STEN =
  'M12 20.5C5 15.5 3 12 3 8.8 3 6 5 4.2 7.3 4.2c1.9 0 3.6 1.1 4.7 3 1.1-1.9 2.8-3 4.7-3C19 4.2 21 6 21 8.8c0 3.2-2 6.7-9 11.7z';
const CHILD_STEN =
  '<circle cx="12" cy="6.3" r="3.2"/><path d="M8 11.5c0-1.2 1.5-1.8 4-1.8s4 .6 4 1.8v6c0 2.7-1.5 3.8-4 3.8s-4-1.1-4-3.8z"/>' +
  '<path class="c" d="M8 14.5h8"/>';
const RINGS_STEN =
  '<circle class="l" cx="9" cy="13.5" r="4.8"/><circle class="l" cx="15" cy="13.5" r="4.8"/><path d="M10.5 6.5l1.5-3 1.5 3z"/>';
const COLD_STEN =
  '<path class="l" d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>';
const GOOD_STEN = {
  grain:
    '<path class="l" d="M12 22V8"/><path d="M12 2.8c1.7 1.5 1.7 3.6 0 5.1-1.7-1.5-1.7-3.6 0-5.1z"/>' +
    '<path d="M11.2 9.4c-2.3.2-3.8-1.1-4.1-3.2 2.3-.2 3.8 1.1 4.1 3.2z"/>' +
    '<path d="M12.8 9.4c2.3.2 3.8-1.1 4.1-3.2-2.3-.2-3.8 1.1-4.1 3.2z"/>' +
    '<path d="M11.2 13.6c-2.3.2-3.8-1.1-4.1-3.2 2.3-.2 3.8 1.1 4.1 3.2z"/><path d="M12.8 13.6c2.3.2 3.8-1.1 4.1-3.2-2.3-.2-3.8 1.1-4.1 3.2z"/>' +
    '<path d="M11.2 17.8c-2.3.2-3.8-1.1-4.1-3.2 2.3-.2 3.8 1.1 4.1 3.2z"/><path d="M12.8 17.8c2.3.2 3.8-1.1 4.1-3.2-2.3-.2-3.8 1.1-4.1 3.2z"/>',
  seed: SPROUT_STEN,
  flour:
    '<path d="M5.5 10.5c-1.5 3.5-1.8 7.5-.5 11h14c1.3-3.5 1-7.5-.5-11z"/><path d="M7 7.5C8 4.3 9.8 2.8 12 2.8s4 1.5 5 4.7z"/>' +
    '<path class="l" d="M5.8 9h12.4"/><path class="c" d="M12 19v-4.5M12 17l-2-2M12 17l2-2"/>',
  meals:
    '<path d="M4.3 19c-2.5-1.7-2.8-5.4 0-7.8C7 8.8 9.5 7.5 12 7.5s5 1.3 7.7 3.7c2.8 2.4 2.5 6.1 0 7.8z"/>' +
    '<path class="c" d="M7.5 15l1.5-3.5M11.5 15l1.5-3.5M15.5 15l1.5-3.5"/>',
  'tool/ploughshare': ACT_STEN.hoe,
  'tool/spade': ACT_STEN.spade,
  'tool/sickle': ACT_STEN.sickle,
  'tool/scythe': ACT_STEN.mow,
  'tool/axe': ACT_STEN.chop,
  mending: ACT_STEN.anvil,
  ironware:
    '<path d="M2.5 4h7.5v16H2.5zM14 4h7.5v16H14zM10.8 5h2.4v3.6h-2.4zM10.8 10.2h2.4v3.6h-2.4zM10.8 15.4h2.4V19h-2.4z"/>',
  'cookpot/iron':
    '<path d="M5 11.5h14c0 5.2-2 8.3-7 8.3s-7-3.1-7-8.3z"/>' +
    '<path class="l" d="M12 1.5v3M5 9.5c0-3.3 3-5 7-5s7 1.7 7 5M3 10h18M7.5 19l-.8 2.5M16.5 19l.8 2.5"/>',
  cookpot:
    '<path d="M6.5 9c-2.2 1.5-3.5 3-3.5 5 0 3.5 3.2 5.7 7.5 5.7s7.5-2.2 7.5-5.7c0-2-1.3-3.5-3.5-5z"/>' +
    '<rect x="4.5" y="6" width="12" height="2.3" rx=".6"/><path class="l" d="M18 11.5l4-2.5M6 19l-.8 2.5M15 19l.8 2.5"/>',
  crockery:
    '<path d="M2.5 11h13c0 5-2.5 8-6.5 8s-6.5-3-6.5-8z"/><path class="l" d="M6.5 21.5h5M19.5 9v12.5"/><ellipse cx="19.5" cy="6" rx="2" ry="3"/>',
  rooftile:
    '<path d="M3 3h8.6v7.2a4.3 4.3 0 0 1-8.6 0zM12.4 3H21v7.2a4.3 4.3 0 0 1-8.6 0z"/>' +
    '<path d="M7.7 15.6c1.9-.2 3.4-1 4.3-2.4.9 1.4 2.4 2.2 4.3 2.4v1.6a4.3 4.3 0 0 1-8.6 0z"/>',
  sheaves:
    '<path d="M12 12.5C8 10 6.5 6.5 6.5 3 9.5 4 11.5 6 12 9c.5-3 2.5-5 5.5-6 0 3.5-1.5 7-5.5 9.5z"/>' +
    '<path d="M10.5 12.5h3l4.5 9H6z"/><path class="c" d="M9 15.5h6"/>',
  hay: ACT_STEN.hay,
  wood:
    '<circle cx="7.5" cy="16.5" r="4.2"/><circle cx="16.5" cy="16.5" r="4.2"/><circle cx="12" cy="8.7" r="4.2"/>' +
    '<circle class="c" cx="7.5" cy="16.5" r="1.5"/><circle class="c" cx="16.5" cy="16.5" r="1.5"/><circle class="c" cx="12" cy="8.7" r="1.5"/>',
  tree: '<path class="l" d="M12 21v-5"/><path d="M12 2.8l-5.5 7.7h3L5 16.5h14l-4.5-6h3z"/>',
  timber:
    '<path d="M5 5.5h13a2.5 2.5 0 0 1 0 5H5zM5 13.5h13a2.5 2.5 0 0 1 0 5H5z"/>' +
    '<ellipse class="c" cx="5" cy="8" rx="2" ry="2.5"/><ellipse class="c" cx="5" cy="16" rx="2" ry="2.5"/>',
  stone: '<path d="M4 18l2-7 5-4 6 1 3 6-2 4z"/><path class="c" d="M11 7l1 5 6 2M12 12l-6 1"/>',
  clay:
    '<path d="M8 13C5.8 10.5 6 7.5 7.2 4.5h9.6c1.2 3 1.4 6-.8 8.5z"/><rect x="2.5" y="13" width="19" height="2.7" rx="1"/>' +
    '<path class="l" d="M12 16V21M8 21h8"/><path class="c" d="M6.5 9.5h11"/>',
  ore: '<path d="M5 19l-1-6 4-6 6-2 5 4 1 7-4 3z"/><path class="c" d="M8 7l3 5-2 6M11 12l6-1"/>',
  peat: '<rect x="3" y="15" width="8" height="5.5"/><rect x="13" y="15" width="8" height="5.5"/><rect x="8" y="8.5" width="8" height="5.5"/>',
  wool:
    '<path d="M7 19.5a4.6 4.6 0 0 1-2.2-8.6A4.6 4.6 0 0 1 9 5.5a4.5 4.5 0 0 1 7 .4 4.6 4.6 0 0 1 3.6 5.6 4.2 4.2 0 0 1-2.6 8z"/>' +
    '<path class="c" d="M8 14a2 2 0 1 1 2 2M13.5 11a1.8 1.8 0 1 1 1.8 1.8"/>',
  fish: ACT_STEN.fish,
  rackFish: ACT_STEN.fish, // the catch waiting by the drying rack
  salt:
    '<path d="M4 13.2h16l-1.5 7.8h-13z"/><path d="M6 12.5c1.5-3.8 3.5-6 6-6s4.5 2.2 6 6z"/><path class="c" d="M4.8 17h14.4"/>' +
    '<circle cx="12" cy="3" r="1"/><circle cx="7.5" cy="5" r="1"/><circle cx="16.5" cy="5" r="1"/>',
  hide: '<path d="M7 4c3 1.5 7 1.5 10 0l1.5 4-2 2.5.8 8.5c-3.5 1.2-7.1 1.2-10.6 0l.8-8.5-2-2.5z"/>',
  charcoal: ACT_STEN.charcoal,
  tar:
    '<path d="M7 3.5h10c1.7 3.2 1.7 13.8 0 17H7c-1.7-3.2-1.7-13.8 0-17z"/>' +
    '<path class="c" d="M6.2 7.5h11.6M6.2 16.5h11.6M12 9.5c1.2 1.5 1.7 2.2 1.7 3a1.7 1.7 0 0 1-3.4 0c0-.8.5-1.5 1.7-3z"/>',
  water: ACT_STEN.water,
  cart:
    '<path d="M2.5 5h15v5.5h-15z"/><path class="l" d="M17.5 10.5l5-2"/><circle cx="10" cy="16.3" r="5.2"/>' +
    '<path class="c" d="M10 11.5v9.6M5.2 16.3h9.6"/>',
  boat: '<path d="M2.5 14.5h19l-3.2 5.5H5.7z"/><path d="M12.8 13V3.5l6.2 9.5z"/><path class="l" d="M10.8 13.5V4"/>',
  quern: ACT_STEN.quern,
  meat:
    '<path d="M9.3 14.7C5.8 11 7.3 5.3 12 3.6c4.7-1.6 9 2 8.5 6.6-.6 4.8-6.5 7.9-11.2 4.5z"/>' +
    '<path d="M8 13.6l-2.7 2.7a1.9 1.9 0 1 0-1.7 3.1 1.9 1.9 0 1 0 3.1 1.7l3.6-4.2z"/><path class="c" d="M16.3 7c1 .6 1.3 1.6 1.2 2.8"/>',
  butter: '<path d="M7 10h10l-1 11H8z"/><path class="c" d="M7.5 14.5h9"/><path class="l" d="M12 9V3M9.5 3h5"/>',
  milk: ACT_STEN.pail,
  field: '<path d="M2.5 19.5l4.2-14h10.6l4.2 14z"/><path class="c" d="M10 5.5l-2 14M14 5.5l2 14M5 12.5h14"/>',
  meadow:
    '<path class="l" d="M3 20.5h18M6 19.5c0-3.5-1-5.5-2-7.5M9 19.5c0-5 1-8 2-10M13 19.5c0-4 .5-6.5 2.5-9.5M17.5 19.5c0-3 1-5 2.5-6.5"/>',
  beast: '<path d="M4 9l2-3 1 2h8l3-2 2 2-1 3v3l-1 5h-2l-.5-4H9.5L9 19H7l-1-5c-1.5-1-2-3-2-5z"/>',
  cow:
    '<path d="M2.5 10L4 8l2.5.5L8 9h10q2.5 0 2.5 2.5V14q0 1.5-1.5 1.5H9.5Q7 15.5 7 12.5H5L3.5 12z"/>' +
    '<path class="l" d="M4.3 8.2q-1.4-.4-1.3-2.2M6.4 8.4q1.3-.3 1.6-2M20.5 11.5l1 4M10 15V20M18.5 15V20M14 15v1.8"/>' +
    '<path class="c" d="M4.8 9.8h.01"/>',
  calf:
    '<path d="M4 12l1.6-1.8 2 .3 1.6.7h6.3q2 0 2 2v1.6q0 1.2-1.2 1.2H10.2q-2 0-2-2.5H6.6L5 13.2z"/>' +
    '<path class="l" d="M5.6 10.2l-.7-1.3M17.5 12.5l.8 3M10.6 15.5v5M16 15.5v5"/>' +
    '<path class="c" d="M5.9 11.5h.01"/>',
  sheep:
    '<path d="M8 9.5a2.2 2.2 0 0 1 3.6-1 2.2 2.2 0 0 1 3.8 0 2.2 2.2 0 0 1 3.6 1.8 2.2 2.2 0 0 1 0 3.9' +
    ' 2.2 2.2 0 0 1-3.4 2 2.2 2.2 0 0 1-3.6 0 2.2 2.2 0 0 1-3.6-1.2z"/>' +
    '<path d="M8.4 10.2L5 9.8q-2 .3-1.5 2.4L6 14l2.3-.6z"/>' +
    '<path class="l" d="M5.5 10l-1-1.6M10 16.3V20M17 16.3V20"/>',
  lamb:
    '<path d="M9.2 12.2a1.7 1.7 0 0 1 2.8-.8 1.7 1.7 0 0 1 2.9 0 1.7 1.7 0 0 1 2.8 1.4 1.7 1.7 0 0 1 0 3' +
    ' 1.7 1.7 0 0 1-2.6 1.5 1.7 1.7 0 0 1-2.8 0 1.7 1.7 0 0 1-2.8-.9z"/>' +
    '<path d="M9.5 12.8L6.6 12.3q-1.7.2-1.3 2l2 1.5 1.9-.5z"/>' +
    '<path class="l" d="M7 12.4l-.9-1.4M11 17.2V21M16.3 17.2V21"/>',
  health: `<path d="${HEART_STEN}"/>`,
  hunger:
    '<g transform="rotate(14 12 12)"><path d="M2 8.5c0 7 4.2 11.5 10 11.5s10-4.5 10-11.5z"/><ellipse cx="12" cy="8.5" rx="10" ry="4.7"/>' +
    '<ellipse class="c" cx="12" cy="8.5" rx="7.5" ry="2.7"/></g>',
  legacy: '<path d="M6 3.5v17l6-4.4 6 4.4v-17z"/><path class="l" d="M4 3.5h16"/>',
  renown: '<path d="M12 2.8l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.4l-5.8 3.2 1.3-6.5L2.7 9.6l6.5-.8z"/>',
  standing: '<path d="M3.5 19L2.3 8l5.2 4.2L12 5l4.5 7.2L21.7 8l-1.2 11z"/><path class="c" d="M4.5 16h15"/>',
  people: PEOPLE_STEN,
  fence: ACT_STEN.fence,
  chill:
    '<circle cx="12" cy="6" r="3.4"/><path d="M7 21.5V16c0-3.3 1.9-5.2 5-5.2s5 1.9 5 5.2v5.5z"/><path class="c" d="M9.5 16h5"/>' +
    '<path class="l" d="M4 8l-1.5 2.5L4 13l-1.5 2.5L4 18M20 8l1.5 2.5L20 13l1.5 2.5L20 18"/>',
  foul:
    '<path d="M12 2.5c3.3 5 6.5 8.2 6.5 11.5a6.5 6.5 0 0 1-13 0c0-3.3 3.2-6.5 6.5-11.5z"/>' +
    '<path class="c" d="M10 11.5h.01M13.8 11h.01M12 14.5h.01M9 15.5h.01M15 15h.01M12 18h.01"/>',
  tired: ACT_STEN.idle,
  worn:
    '<circle cx="15" cy="5.8" r="3"/><path class="l" d="M12.8 9C8.5 9 6 11.5 6.5 15.5l4 2V21.5M6.5 15.5L4.5 21.5" stroke-width="2.6"/>' +
    '<path class="l" d="M11.5 10.5l2.5 4h5M19 8.5v13" stroke-width="2.6"/>',
  rest: '<circle cx="9" cy="5.2" r="3"/><path class="l" d="M9 9.5v6.5h6.5v5.5M3 16h6M4.5 16v5.5M9 11.5l5 1.5" stroke-width="2.6"/>',
  cold: COLD_STEN,
  soil:
    '<path d="M2.5 8.5h19V21.5h-19z"/><path class="c" d="M3 13.5c3-1.5 6 1.5 9 0s6-1.5 9 0M7 17.5h.01M12 17.2h.01M16.5 17.8h.01"/>' +
    '<path class="l" d="M6.5 8.5L5 4.5M9.5 8.5V5.5M14.5 8.5V5.5M17.5 8.5l1.5-4"/>',
  heir: '<path class="l" d="M11.5 12L20 3.5M17 6.5L19.5 9M14.5 9l2 2"/><circle cx="8" cy="15.5" r="4.5"/><circle class="c" cx="8" cy="15.5" r="1.5"/>',
  holder: ACT_STEN.home,
  mood: '<circle cx="12" cy="12" r="8.7"/><path class="c" d="M8.3 14.2c2 2.2 5.4 2.2 7.4 0M9 9.4v1.2M15 9.4v1.2"/>',
  married: RINGS_STEN,
  child: CHILD_STEN,
  grieving:
    '<circle cx="12" cy="10.5" r="7.5"/><path class="c" d="M8.5 13.5c2-1.5 5-1.5 7 0M9 8.3v1.2M15 8.3v1.2"/>' +
    '<path d="M17.5 14c1.2 2.2 1.8 3.3 1.8 4.5a1.8 1.8 0 0 1-3.6 0c0-1.2.6-2.3 1.8-4.5z"/>',
  friend:
    '<path d="M2.5 20.5c0-4.5 2-7 5-7 2 0 3.5 1 4.5 3 1-2 2.5-3 4.5-3 3 0 5 2.5 5 7z"/><circle cx="7.5" cy="8" r="3"/>' +
    '<circle cx="16.5" cy="8" r="3"/>',
  tile: '<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/>',
  ale: ACT_STEN.ale,
  plan:
    '<path d="M5.5 2.5h13v19h-13z"/>' +
    '<path class="c" d="M8.5 8l1.3 1.3L12.3 7M14 8.5h2.5M8.5 13.5l1.3 1.3 2.5-2.3M14 14h2.5M8.5 18.5h8"/>',
  // the icon review's (12 Dec 2026), as GOOD_PATHS, and the stencils it found missing (the crops, fallow, courting)
  yarn:
    '<circle cx="11" cy="11" r="7.5"/><path class="c" d="M5 8.5c4 0 9 3 11 7.5M4.5 12.5c3 0 6 2 7.5 5.5M8 4.6c3 1.5 6 5 7 9"/>' +
    '<path class="l" d="M16.5 17.5c2 2 3.5 2.5 5 2.5"/>',
  cloth:
    '<path d="M9 11v9.5c1.7-1.2 3.3-1.2 5 0s3.3 1.2 5 0V11z"/>' +
    '<path d="M5.5 3.5h13c1.5 0 2.5 1.5 2.5 3.5s-1 3.5-2.5 3.5h-13C4 10.5 3 9 3 7s1-3.5 2.5-3.5z"/>' +
    '<ellipse class="c" cx="5.8" cy="7" rx="1.5" ry="2.2"/>',
  pot: '<path d="M8.5 3h7v3.3C19.2 8 20.5 11 20.5 14c0 4.5-3.7 7.8-8.5 7.8S3.5 18.5 3.5 14c0-3 1.3-6 5-7.7z"/><path class="c" d="M5.5 12h13"/>',
  whetstone:
    '<path d="M7.8 2.5h5.4l2 17.5c0 1.2-1.2 1.8-4.2 1.8S7 21.2 7 20z"/><circle class="c" cx="10.5" cy="5.5" r="1"/>',
  grindstone:
    '<path class="l" d="M12 10h7.5v3M5 21.5l3-5.5M19 21.5l-3-5.5"/><circle cx="12" cy="10" r="7"/><circle class="c" cx="12" cy="10" r="1.4"/>',
  millstones:
    '<path d="M3 7c0-1.7 4-3 9-3s9 1.3 9 3v3.5c0 1.7-4 3-9 3s-9-1.3-9-3z"/>' +
    '<path d="M3 14.5c1.5 1.3 5 2 9 2s7.5-.7 9-2V18c0 1.7-4 3-9 3s-9-1.3-9-3z"/><ellipse class="c" cx="12" cy="7" rx="2" ry=".8"/>',
  metal: '<path d="M2 18.5l2.2-6.5h9.6l2.2 6.5zM4.8 11.2l3.7-4h8.6l-3.5 4zM17.8 7.8l4.2 5.7-5.2 4.5-2.2-6.5z"/>',
  kettle: '<path d="M5 11h14c0 5-3 9-7 9s-7-4-7-9z"/><path class="l" d="M8 20.5h8M5 11c0-4 3-7 7-7s7 3 7 7"/>',
  'ore/bog':
    '<path d="M5.5 14.5l2.3-4.6 4.2-1.6 4.2 1.6 2.3 4.6z"/><path class="c" d="M9 10.5l2 3.5M14 10l1 4"/><path class="l" d="' +
    'M3 17.5c3-1.5 6-1.5 9 0s6 1.5 9 0M3 21c3-1.5 6-1.5 9 0s6 1.5 9 0"/>',
  poles:
    '<path class="l" d="M5 3l2 18.5M9.5 3l.8 18.5M14.5 3l-.8 18.5M19 3l-2 18.5"/><path d="M4.5 7.5h15v2.4h-15zM5 15h14v2.4H5z"/>',
  memorial:
    '<path d="M7 21V8c0-3.2 2.2-5.3 5-5.3s5 2.1 5 5.3v13z"/><path class="c" d="M10 8c0 3 4 3 4 6s-4 3-4 5"/><path class="l" d="M4.5 21.5h15"/>',
  herring:
    '<path d="M7 3h10c1.5 3 2 6 2 9s-.5 6-2 9H7c-1.5-3-2-6-2-9s.5-6 2-9z"/><path class="c" d="M8 12c1.5-2 4-2.5 6-1l2.5-1.5v5L14 13c-2 1.5-4.5 1-6-1z"/>',
  driedfish:
    '<path class="l" d="M3 4h18M7 4v2M17 4v2"/><path d="M7 6c-2.2 3-2.2 9 0 12l-1.8 3.5h3.6L7 18c2.2-3 2.2-9 0-12z' +
    'M17 6c-2.2 3-2.2 9 0 12l-1.8 3.5h3.6L17 18c2.2-3 2.2-9 0-12z"/>',
  story: '<path d="M3.5 4.5h17v11H9.2l-5.7 4.5z"/><path class="c" d="M8 9h8M8 12h5"/>',
  ill:
    '<path d="M1.8 7.5h2v9h6.2v-5h8c2.5 0 4.2 1.7 4.2 4.2V21h-2v-2.5H3.8V21h-2z"/><circle cx="6.8" cy="13" r="2.3"/>' +
    '<path class="l" d="M7 8.5c-1.3-1.3 1.3-2.5 0-4M11.5 8.5c-1.3-1.3 1.3-2.5 0-4M16 8.5c-1.3-1.3 1.3-2.5 0-4"/>',
  dress: '<path d="M8 3l-5 4 3 3 2-1v12h8V9l2 1 3-3-5-4c-1 2-2 3-4 3S9 5 8 3z"/>',
  // a pair of turnshoes (VB-1620, sim/leather): a low leather shoe laced at the ankle
  shoes:
    '<path d="M3 18v-3.5c0-1 .8-1.5 1.5-1.5H8l1.5-5h3l.5 3.5c3 1 6 1.8 7 3.5.5.8.5 1.7.5 2.5zM3 21h18M10 11h2.5"/>',
  horseshoe:
    '<path d="M5 20.5V11a7 7 0 0 1 14 0v9.5h-3.5V11a3.5 3.5 0 0 0-7 0v9.5z"/><path class="c" d="M7 13v.5M17 13v.5M7.8 8.3v.5M16.2 8.3v.5"/>',
  // salmon rapids (world/landmarks): a fish leaping over broken water
  rapids:
    '<path d="M5.5 12.5C6.5 7 12 3.5 18 5.5c-1 5-6 8.5-11 8l-3.5 3 .3-3.5-1.800-2.5z"/><circle class="c" cx="14.5" cy="7.5" r=".6"/>' +
    '<path class="l" d="M2.5 20c2-2 4-2 6 0s4 2 6 0 4-2 6.5 0"/>',
  seal:
    '<path d="M21 17c-2 1.5-5 2-8 2-4 0-7-1-8.5-3C3 14 3 11 5 9.5 6.5 8.3 8.5 8.5 9 10c.5 1.5 1 3 3 4 2.5 1.2 6 1 9 3z"/>' +
    '<path class="l" d="M15 18.8l1 2.7M18 18.3l2 2.2"/><circle class="c" cx="6" cy="11" r=".5"/>',
  oil:
    '<path d="M3.5 13.5h13c0 3.3-2.9 6-6.5 6s-6.5-2.7-6.5-6z"/><path class="l" d="M16.5 14l4-2"/>' +
    '<path d="M10 10c-1.4-1.2-1.4-3 0-4.5 1.4 1.5 1.4 3.3 0 4.5z"/>',
  tithe:
    '<path d="M10 12.5C7 10.5 6 7.5 6 5c2 .8 3.5 2.3 4 4.5.5-2.2 2-3.7 4-4.5 0 2.5-1 5.5-4 7.5z"/><path d="M9 12.5h2l3 9H6z"/>' +
    '<path class="l" d="M18 3v8M15.5 5.5h5"/>',
  rent:
    '<path d="M8 12.5C5 10.5 4 7.5 4 5c2 .8 3.5 2.3 4 4.5.5-2.2 2-3.7 4-4.5 0 2.5-1 5.5-4 7.5z"/><path d="M7 12.5h2l3 9H4z"/>' +
    '<path class="l" d="M14.5 13H21M18.2 10.2L21 13l-2.8 2.8"/>',
  lease: '<path d="M5 2.5h12.5V16H5z"/><path class="c" d="M8 6.5h6.5M8 9.5h6.5"/><circle cx="12" cy="18.5" r="3"/>',
  torp:
    '<path d="M2.5 12.3L9 6.3l6.5 6h-2v8.2h-9v-8.2z"/><circle class="l" cx="18.5" cy="8.5" r="2.3"/>' +
    '<path class="l" d="M18.5 11v9.5M18.5 15.5h2.3M18.5 18.3h2.3"/>',
  wedmove:
    '<circle class="l" cx="7" cy="13.5" r="4"/><circle class="l" cx="12.5" cy="13.5" r="4"/><path class="l" d="M15.5 6H21M18.2 3.3L21 6l-2.8 2.7"/>',
  endow:
    '<path d="M3 9.8c0-3 2-5 4-5h10c2 0 4 2 4 5z"/><path d="M3 10.6h18V20H3z"/><path class="c" d="M3 13.5h18M11 12.3h2v3h-2z"/>',
  refuse: '<circle class="l" cx="12" cy="12" r="8.5"/><path class="l" d="M6 6l12 12"/>',
  pig:
    '<path d="M4 12c0-3 3-5 7-5h4c3 0 5 2 5.5 4.5l1.5.5v3l-2 .5c-.5 1.5-1.5 2.5-3 3l-.5 2.5h-2l-.3-2h-4.4l-.3 2h-2L7 18c-2-1-3-3-3-6z"/>' +
    '<path class="l" d="M4 12c-1 0-1.8-1-1.3-2"/><circle class="c" cx="17" cy="10" r=".5"/>',
  goat:
    '<path d="M5 9.5h10l2.5-2 .5-4 1.5 3.5L19 9l1.5 2.5-1 1-2-.8-1 1.8v6.5h-1.5l-.5-4.5H8.5L8 20h-1.5L6 15c-1.5-1-2-3-1-5.5z"/>' +
    '<path class="l" d="M18.5 12.5l-.3 3"/>',
  horse:
    '<path d="M4 11c1-2 3-3 6-3h5l2-4 1.5 1 2.5 3.5-1 1.5-2-.5-1.5 2v8h-1.5l-.7-5H9l-.8 5H6.5l-.5-6c-1 0-1.5 1-2.5 3 0-2 0-3.5.5-5.5z"/>',
  ox:
    '<path class="l" d="M3 6c1 2 3 3 5 3M21 6c-1 2-3 3-5 3M2 11.5h20"/><path d="M8 9h8v4c0 3-1.5 6-4 6s-4-3-4-6z"/>' +
    '<path class="c" d="M10.5 16v.5M13.5 16v.5"/>',
  hen:
    '<path d="M8 8c0-2 1.5-3.5 3-3.5S14 6 14 8l1 6 5-4c1 6-2 9-7 9-4 0-7-2.5-7-6 0-2 1-4 2-5z"/>' +
    '<path class="l" d="M11 4.5l.5-2 1.5 1.5M10 19l-1 2.5M13 19l1 2.5"/><path d="M7.5 8.5L5 9l2.5 1.2z"/>',
  rain: '<path d="M7 14a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5 1.5A3.3 3.3 0 0 1 17 14z"/><path class="l" d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
  storm:
    '<path d="M7 14a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5 1.5A3.3 3.3 0 0 1 17 14z"/><path d="M12.5 13.5L9.5 18.5h3.5L11 22.5l4.5-6h-3.3l1.8-3z"/>',
  ice:
    '<path d="M2 13.5l4-4h16l-4 4z"/><path d="M2 14.2h16V17H2zM18.6 13.7l3.4-3.4V13l-3.4 3.6z"/>' +
    '<path class="c" d="M9.5 9.8L8 12l1.5 1.7M15.5 9.8l-2 2 .8 1.8"/>',
  skuta: '<path d="M2 14.5h20l-2.8 5.5H4.8z"/><path class="l" d="M12 14V3"/><path d="M6.5 4.5h11l-1.2 8.3H7.7z"/>',
  rowboat: '<path d="M2.5 12h19l-3 5.5H5.5z"/><path class="l" d="M5.5 8L9 21M18.5 8L15 21"/>',
  wheat:
    '<path class="l" d="M12 21.5V5"/><path d="M12 8q-5 0-4-5 4 1 4 5ZM12 12q5-1 4-6-4 2-4 6ZM12 15q-6 0-5-6 5 2 5 6ZM12 18q6-1 5-6-5 2-5 6Z"/>',
  oats:
    '<path class="l" d="M12 21.5V3M12 4.5c4 0 6.5 1.5 7.5 4.5M12 4.5c-4 0-6.5 1.5-7.5 4.5M12 10.5c2.5 0 4 1.2 4.5 3.5M12 10.5c-2.5 0-4 1.2-4.5' +
    ' 3.5"/><ellipse cx="19.7" cy="11.5" rx="1.4" ry="2.6"/><ellipse cx="4.3" cy="11.5" rx="1.4" ry="2.6"/>' +
    '<ellipse cx="16.7" cy="16.5" rx="1.4" ry="2.6"/><ellipse cx="7.3" cy="16.5" rx="1.4" ry="2.6"/>',
  rye: '<path class="l" d="M12 21V7M12 7l-1.3-4M12 7l1.3-4M12 10.5l-3-3.5M12 10.5l3-3.5M12 14l-3-3.5M12 14l3-3.5M12 17.5l-3-3.5M12 17.5l3-3.5"/>',
  gathered:
    '<path class="l" d="M12 3c0 3-1 5-3 7M12 3c1 3 3 4 5 5"/><circle cx="8" cy="14" r="3"/><circle cx="14.5" cy="12.5" r="3"/>' +
    '<circle cx="11.5" cy="18.5" r="3"/>',
  peas:
    '<path d="M4 16c1-7 8-11 16-10-1 8-6 13-13 13-1.5 0-2.5-1.5-3-3z"/><circle class="c" cx="9.3" cy="14.2" r="1.5"/>' +
    '<circle class="c" cx="12.8" cy="11.5" r="1.5"/><circle class="c" cx="16" cy="8.8" r="1.3"/>',
  fallow:
    '<path class="l" d="M3 15c3-2 6-2 9 0s6 2 9 0M3 19.5c3-2 6-2 9 0s6 2 9 0M7 11l1-3M8.5 11.5L10 9M16 11l-1-3M15 11.5L13.5 9"/>',
  courting:
    '<path class="l" d="M15.2 6.6a3 3 0 0 1 5.3 1.9c0 2.6-2.2 4.9-6 7.5"/><path d="' +
    'M9.5 18.5c-4-2.7-6.3-5.1-6.3-7.9a3.2 3.2 0 0 1 6.3-1.4 3.2 3.2 0 0 1 6.3 1.4c0 2.8-2.3 5.2-6.3 7.9z"/>',
  mountain: '<path d="M2 20l7-13 4 7 3-4 6 10z"/><path class="c" d="M6.5 11.5l2.5 1.5 2-1.5"/>',
  granite:
    '<path d="M4 18l2-7 5-4 6 1 3 6-2 4z"/><path class="c" d="M9 12h.01M13 10.5h.01M15.5 14h.01M10 15.5h.01M13 15h.01"/>',
  limestone: '<path d="M4 18V9l3-3h10l3 3v9z"/><path class="c" d="M4 12h16M4 15h16M9 12v3M15 9v3M12 15v3"/>',
  sandstone:
    '<path d="M3 18c0-5 4-9 9-9s9 4 9 9z"/><path class="c" d="M5 15c2-1 4 1 7 0s5-1 7 0M8 12c1.5-.7 3 .7 4.5 0s3-.7 4 0"/>',
  slate: '<path d="M3 19h13l5-3H8zM4 14.5h13l4-3H8zM5 10h12l3-3H8z"/>',
  marble: '<path d="M4 18l2-7 5-4 6 1 3 6-2 4z"/><path class="c" d="M7 15c2 0 3-3 5-3s3 2 5 1M11 9c0 2-1 3 1 3"/>',
  soapstone: '<path d="M4 15c0-4 4-7 8-7s8 3 8 7-4 5-8 5-8-1-8-5z"/><path class="c" d="M8.5 13c1.5 2 5.5 2 7 0"/>',
};
// The embroidered hangings (VB-2280): a cloth with its fringe on a rod, and what each grade shows (sim/hangings MOTIFS): a crooked border,
// knots, a tree and birds, a ship, a whole saga in three bands
const HANGING_ART = [
  'M7 15.5l1.5-1.5 1 1.5 2.5-2 1 2.3 2-1.6 2 1',
  'M7 13.5c1.7-3 3.3 3 5 0s3.3 3 5 0M7 13.5c1.7 3 3.3-3 5 0s3.3-3 5 0',
  'M12 16V7M12 9.5l-3-2.5M12 9.5l3-2.5M12 13l-3-2.5M12 13l3-2.5M6.8 15.5c1-1.5 2-1.5 2.7 0M14.5 15.5c1-1.5 2-1.5 2.7 0',
  'M7 13.5c1 2.5 9 2.5 10 0zM12 13.5V6.5M12 7c3 .5 3.5 3.5 3 5h-3',
  'M5 8.5h14M5 13.5h14M7 7.5v-2M9.5 7.5v-2M12 7.5v-2M14.5 7.5v-2M17 7.5v-2' +
    'M7.5 11.8c1 1.2 3 1.2 4 0zM9.5 11.8v-2M14 12.5v-2h3v2M7 16.8l1.5-2 1.5 2 1.5-2 1.5 2 1.5-2 1.5 2',
];
const HANGING_ROD = 'M3 3.5h18M7 18.5v2.5M10.3 18.5v2.5M13.7 18.5v2.5M17 18.5v2.5';
HANGING_ART.forEach((art, grade) => {
  GOOD_PATHS['hanging/' + grade] = `<path d="${HANGING_ROD}M5 3.5v15h14v-15"/><path d="${art}"/>`;
  GOOD_STEN['hanging/' + grade] =
    `<path d="M5 3.5h14v15H5z"/><path class="l" d="${HANGING_ROD}"/><path class="c" d="${art}"/>`;
});
GOOD_PATHS.hanging = GOOD_PATHS['hanging/1'];
GOOD_STEN.hanging = GOOD_STEN['hanging/1'];
// A good of the simulation by its own name (sim/goods): a kind named with its subtype draws the kind ('whetstone/slate'), and these
// draw another good's icon until they have their own (the herd's beasts, the larder's meats)
const GOOD_ALIAS = {
  cattle: 'beast',
  sheep: 'beast',
  'salt meat': 'meat',
  'smoked meat': 'meat',
  'dried fish': 'driedfish',
  'salt herring': 'herring',
  pulses: 'peas', // peas in the pot
};
const goodKey = (k) => {
  if (GOOD_PATHS[k]) return k;
  const base = String(k).split('/')[0];
  return GOOD_PATHS[base] ? base : GOOD_ALIAS[k] || GOOD_ALIAS[base] || 'tile';
};
const goodIcon = (k) => {
  const g = goodKey(k);
  return drawings(svgIcon(24, 24, GOOD_PATHS[g], ICON_STROKE), { stencil: GOOD_STEN[g] });
};
// The Woodland, Grazing and Wild food lenses' icons are the tree's, the meadow's and the berries' (Kim, 12 and 24 Dec 2026: one drawing
// each), drawn on the lenses' 20 box
const lensIcon = (g) =>
  drawings(svgIcon(20, 20, `<g transform="scale(0.8333)" stroke-width="2.04">${GOOD_PATHS[g]}</g>`, ICON_STROKE), {
    stencil: GOOD_STEN[g],
  });
ICON.woodland = lensIcon('tree');
ICON.grazing = lensIcon('meadow');
ICON.wildfood = lensIcon('gathered');
// The Ground lens and the editor's deposits show the ore's rock, the editor's Settlement the village's three houses (Kim, 24 Dec 2026)
ICON.ground = lensIcon('ore');
ICON.edsettle = drawings(svgIcon(24, 24, ACT_PATHS.village, ICON_STROKE), { stencil: ACT_STEN.village });

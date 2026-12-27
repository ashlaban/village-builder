// @sys page/cardicons: the icons the cards show of time and of people (VB-1589): the seasons, the traits, the bonds, the states and the occasions
// The four seasons (sim/weather SEASONS, spring first), one icon each, on a 14 box (VB-667: the supply component's header and its chips): a
// sprout, a sun, a leaf, a snowflake.
const SEASON_PATHS = [
  '<path d="M7 13V6M7 8C5 8 3.5 6.5 3.5 4.5 5.5 4.5 7 6 7 8zM7 6.5c0-2 1.5-3.5 3.5-3.5 0 2-1.5 3.5-3.5 3.5z"/>',
  '<circle cx="7" cy="7" r="2.6"/><path d="M7 1v1.5M7 11.5V13M1 7h1.5M11.5 7H13M2.8 2.8l1 1M10.2 10.2l1 1M11.2 2.8l-1 1M3.8 10.2l-1 1"/>',
  '<path d="M3 11c0-5 3-8 8-8 0 5-3 8-8 8zM3 11l5-5M2 12l1-1"/>',
  '<path d="M7 1v12M1.8 4l10.4 6M12.2 4L1.8 10M5.5 2L7 3.5 8.5 2M5.5 12L7 10.5 8.5 12"/>',
];
// The seasons as stencils (VB-1163), drawn on the 24 box as the others are.
const SEASON_STEN = [
  SPROUT_STEN,
  '<circle cx="12" cy="12" r="4.8"/>' +
    '<path class="l" d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.8 1.8M17.2 17.2L19 19M19 5l-1.8 1.8M6.8 17.2L5 19"/>',
  '<path class="l" d="M3.5 20.5L5 19"/><path d="M5 19C5 10.5 10 5.5 19 5.5 19 14 14 19 5 19z"/><path class="c" d="M5.5 18.5L14 10"/>',
  COLD_STEN,
];
const seasonIcon = (k) =>
  drawings(
    svgIcon(
      14,
      14,
      SEASON_PATHS[((k % 4) + 4) % 4],
      ' fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"',
    ),
    { stencil: SEASON_STEN[((k % 4) + 4) % 4] },
  );
// The twelve traits (sim/traits, TRAITS.names), one icon each: traits are not hidden (Kim, 16 Nov), and are shown as icons.
const TRAIT_PATHS = {
  generosity:
    '<path d="M3 15c3-2 5-2 7-1l4 1c1.5.5 1 2.5-.5 2.5H10M14.5 16l5-2.5c1.5-.5 2.5 1.5 1 2.5L14 20H8l-5-1M12 10' +
    'c-3-2-4.5-3.5-4.5-5.5a2.3 2.3 0 0 1 4.5-.8 2.3 2.3 0 0 1 4.5.8C16.5 6.5 15 8 12 10z"/>',
  piety: '<path d="M12 3v18M7 8h10"/>',
  ambition:
    '<path d="M2.5 21h4.5v-4h4.5v-4H16V9h5.5"/><path d="M6.5 3l1.1 2.3 2.4.3-1.8 1.7.5 2.5-2.2-1.2-2.2 1.2.5-2.5L3 5.6l2.4-.3z"/>',
  honour: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4"/>',
  sociability: '<path d="M3 5h11v7H8l-3 3v-3H3zM16 9h5v7h-2v3l-3-3h-4v-2"/>',
  temper:
    '<path d="M12 21c-4 0-6.5-2.5-6.5-6 0-3 2-4.5 3-7 1 1 1.5 2 1.5 3.5C11 9 12 6 11.5 3' +
    'c3.5 2 7 6 7 11.5 0 4-2.5 6.5-6.5 6.5zM12 21c-1.5 0-2.5-1-2.5-2.5S11 16 12 14.5' +
    'c1 1.5 2.5 2.5 2.5 4S13.5 21 12 21z"/>',
  diligence:
    '<path d="M6.5 14.5c0-3 2.3-5 5.5-5s5.5 2 5.5 5-2.3 6.5-5.5 6.5-5.5-3.5-5.5-6.5zM6.7 13.3h10.6M7.3 17h9.4"/>' +
    '<path d="M11 9.5C6 9.5 3 8 3.5 5.5S8.5 4 11 9.5zM13 9.5c5 0 8-1.5 7.5-4S15.5 4 13 9.5z"/>',
  openness: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  body:
    '<path d="M5.5 3.5l4-.8 1.8 2.5-1 2.8-2.3.5c-.6 1.8-.8 3.5-.7 5 1.7-2.2 4.2-3 6.7-2.5 4 .6 7.5 3 7.5 6.5 0 2.5-2.5 4-6.5' +
    ' 4H4.5c-1.5-5.5-1.2-11.5 1-18z"/><path d="M14.5 16.5c-2.2.6-4.5 0-6-1.5"/>',
  hands:
    '<path d="M7 13V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0' +
    'V12v-3a1.5 1.5 0 0 1 3 0v6c0 4-2.5 6-6 6h-1c-2.5 0-4-1-5.5-3.5L4 14c-.8-1.5 1-2.8 2-1.5z"/>',
  husbandry: GOOD_PATHS.beast,
  wits:
    '<path d="M5 3.5c1.5 1.5 3.5 2 7 2s5.5-.5 7-2V14c0 4.5-3 7.5-7 7.5S5 18.5 5 14z"/><circle cx="8.7" cy="10" r="2.2"/>' +
    '<circle cx="15.3" cy="10" r="2.2"/><path d="M11 13.5l1 1.8 1-1.8M8.7 10h.01M15.3 10h.01"/>',
};
// The same traits as stencils (VB-1163).
const TRAIT_STEN = {
  generosity:
    '<path d="M12 10.5c-3.3-2.2-5-3.8-5-6a2.5 2.5 0 0 1 5-.9 2.5 2.5 0 0 1 5 .9c0 2.2-1.7 3.8-5 6z"/>' +
    '<path d="M2.5 14.5c3-1.8 5.5-1.8 7.5-.8l4 1c1.3.4 1.3 2.3 0 2.5l4.5-2.2c1.7-.6 2.8 1.5 1.2 2.7L14 21.5H8l-5.5-1.2z"/>',
  piety: '<path d="M10.3 3h3.4v5h5v3.4h-5V21h-3.4v-9.6h-5V8h5z"/>',
  ambition:
    '<path d="M2.5 21.5v-2.5h4.5v-4h4.5v-4H16V8h5.5v13.5z"/><path d="M6.5 3l1.1 2.3 2.4.3-1.8 1.7.5 2.5-2.2-1.2-2.2 1.2.5-2.5L3 5.6l2.4-.3z"/>',
  honour:
    '<path d="M12 2.8l8 2.7v6c0 5-3.5 8.3-8 10-4.5-1.7-8-5-8-10v-6z"/><path class="c" d="M8.5 12l2.5 2.5 4.5-4.8"/>',
  sociability: '<path d="M2.5 4h12v8.5H8l-3 3v-3H2.5z"/><path d="M16 9h5.5v7.5h-2v3l-3-3h-5V14H16z"/>',
  temper:
    '<path d="M12 21.5c-4 0-6.5-2.7-6.5-6 0-3.5 3-5 3.5-9 .5 1.5 1.5 2.5 2 3.5.5-2.5 1.5-5 1-7.5 3.5 2.5 6.5 7 6.5 12.5 0 3.8-2.5 6.5-6.5 6.5z"/>',
  diligence:
    '<path d="M6.5 14.5c0-3 2.3-5 5.5-5s5.5 2 5.5 5-2.3 6.5-5.5 6.5-5.5-3.5-5.5-6.5z"/>' +
    '<path d="M11 9C6 9 3 7.7 3.5 5.3S8.5 3.7 11 9zM13 9c5 0 8-1.3 7.5-3.7S15.5 3.7 13 9z"/><path class="c" d="M6.7 13.3h10.6M7.3 17h9.4"/>',
  openness: '<circle cx="12" cy="12" r="9"/><path class="c" d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  body:
    '<path d="M5.5 3.5l4-.8 1.8 2.5-1 2.8-2.3.5c-.6 1.8-.8 3.5-.7 5 1.7-2.2 4.2-3 6.7-2.5 4 .6 7.5 3 7.5 6.5 0 2.5-2.5 4-6.5' +
    ' 4H4.5c-1.5-5.5-1.2-11.5 1-18z"/><path class="c" d="M14.5 16.5c-2.2.6-4.5 0-6-1.5"/>',
  hands: '<path d="M7 21c-2-2.5-3.5-5-3.5-8l2-1L7 14.5V5h2.5v6h1V3.5H13V11h1V5h2.5v6.5h1V8H20v6c0 3-1 5-2.5 7z"/>',
  husbandry: GOOD_STEN.beast,
  wits:
    '<path d="M5 3.5c1.5 1.5 3.5 2 7 2s5.5-.5 7-2V14c0 4.5-3 7.5-7 7.5S5 18.5 5 14z"/><circle class="c" cx="8.7" cy="10" r="2.2"/>' +
    '<circle class="c" cx="15.3" cy="10" r="2.2"/><path class="c" d="M11 13.5l1 1.8 1-1.8"/>',
};
// The bonds (VB-1026): what one person is to another, one icon each. The five kin bonds the simulation names (sim/relations, bond):
// two rings; an elder with a staff; a swaddled child; two of one branch; two under one roof. The four opinion bands (opinionWord): two
// people, a heart over them for close friends; a frown; an angry face (Kim, 24 Dec 2026: the heart is health's, and no blades).
const BOND_PATHS = {
  spouse: GOOD_PATHS.married,
  parent: '<circle cx="10" cy="6.5" r="3.2"/><path d="M4 21c0-5 2.5-9 6-9s6 4 6 9M19.5 9v12M17.5 9.5c0-2 4-2 4 0"/>',
  child: GOOD_PATHS.child,
  sibling:
    '<path d="M7 9V5h10v4M12 5V2.5"/><circle cx="7" cy="12" r="2.6"/><circle cx="17" cy="12" r="2.6"/>' +
    '<path d="M3 21c0-3 1.7-4.5 4-4.5s4 1.5 4 4.5M13 21c0-3 1.7-4.5 4-4.5s4 1.5 4 4.5"/>',
  housemate:
    '<path d="M3 11l9-7.5 9 7.5M5.5 9.5V20h13V9.5"/><circle cx="9.5" cy="15" r="1.6"/><circle cx="14.5" cy="15" r="1.6"/>',
  friend: GOOD_PATHS.friend,
  'close friend':
    '<circle cx="6.5" cy="11.5" r="2.5"/><circle cx="17.5" cy="11.5" r="2.5"/>' +
    '<path d="M2 21.5c0-3.5 1.7-5.5 4.5-5.5 2.3 0 4.3 1.2 5.5 3 1.2-1.8 3.2-3 5.5-3 2.8 0 4.5 2 4.5 5.5"/>' +
    '<path fill="currentColor" d="M12 9C9.5 7.3 8.5 6 8.5 4.5A1.8 1.8 0 0 1 12 3.8a1.8 1.8 0 0 1 3.5.7C15.5 6 14.5 7.3 12 9z"/>',
  dislikes: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 16c2-2 5-2 7 0M9 9.8h.01M15 9.8h.01"/>',
  enemy:
    '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 16.5c2-2 5-2 7 0M7.5 8l3 1.7M16.5 8l-3 1.7M9.3 11.7h.01M14.7 11.7h.01"/>',
};
// The same bonds as stencils (VB-1163).
const BOND_STEN = {
  spouse: RINGS_STEN,
  parent:
    '<path d="M3.5 21.5c0-5.5 2.7-9.5 6.5-9.5s6.5 4 6.5 9.5z"/><circle cx="10" cy="6.5" r="3.3"/>' +
    '<path class="l" d="M19.5 9v12.5M17.5 9.5c0-2 4-2 4 0"/>',
  child: CHILD_STEN,
  sibling:
    '<path class="l" d="M7 8.5V5h10v3.5M12 5V2.5"/><circle cx="7" cy="12.3" r="2.7"/><circle cx="17" cy="12.3" r="2.7"/>' +
    '<path d="M2.8 21.5c0-3.3 1.8-5 4.2-5s4.2 1.7 4.2 5z"/><path d="M12.8 21.5c0-3.3 1.8-5 4.2-5s4.2 1.7 4.2 5z"/>',
  housemate:
    '<path d="M2.5 12L12 3.5l9.5 8.5h-3.8L12 7l-5.7 5z"/><path class="l" d="M6 13.5v7h12v-7"/>' +
    '<circle cx="9.5" cy="16" r="1.8"/><circle cx="14.5" cy="16" r="1.8"/>',
  friend: GOOD_STEN.friend,
  'close friend':
    '<path d="M2 21.5c0-3.8 1.7-6 4.5-6 2.3 0 4.3 1.2 5.5 3 1.2-1.8 3.2-3 5.5-3 2.8 0 4.5 2.2 4.5 6z"/><circle cx="6.5" cy="11.5" r="2.7"/>' +
    '<circle cx="17.5" cy="11.5" r="2.7"/><path d="M12 9.2C9.3 7.4 8.3 6 8.3 4.5A1.9 1.9 0 0 1 12 3.7a1.9 1.9 0 0 1 3.7.8c0 1.5-1 2.9-3.7 4.7z"/>',
  dislikes: '<circle cx="12" cy="12" r="9"/><path class="c" d="M8.5 16c2-2 5-2 7 0M9 9v1.2M15 9v1.2"/>',
  enemy:
    '<circle cx="12" cy="12" r="9"/><path class="c" d="M8.5 16.5c2-2 5-2 7 0M7.5 8l3 1.7M16.5 8l-3 1.7M9.3 11.7h.01M14.7 11.7h.01"/>',
};
// a trait's icon, on the cards and the pawn's panel alike (the icon review, 12 Dec 2026: one drawing a trait)
const traitIcon = (k) => drawings(svgIcon(24, 24, TRAIT_PATHS[k], ICON_STROKE), { stencil: TRAIT_STEN[k] });
const bondIcon = (k) => drawings(svgIcon(24, 24, BOND_PATHS[k], ICON_STROKE), { stencil: BOND_STEN[k] });
// A person's state in its family (VB-1035), where no other person's chip can say it: a ring not yet there; a ring with a tear;
// a figure great with child; a mother with a swaddled child.
const STATE_PATHS = {
  unmarried: '<circle cx="12" cy="13" r="6.5" stroke-dasharray="2.6 2.8"/>',
  widowed:
    '<circle cx="12" cy="13" r="7.5"/><path d="M10 3.5L12 1.5l2 2"/>' +
    '<path fill="currentColor" d="M12 9.5c1.6 2.2 2.4 3.2 2.4 4.5a2.4 2.4 0 0 1-4.8 0c0-1.3.8-2.3 2.4-4.5z"/>',
  expecting: '<circle cx="10.5" cy="5.5" r="2.8"/><path d="M9 10.5c-1.2 3.5-1.2 7 0 10.5h4.5v-3c4.2-.6 5-6-.5-7.5z"/>',
  nursing:
    '<circle cx="9" cy="6" r="2.8"/><path d="M4.5 21c0-5 1.5-9 4.5-9 1.8 0 3.2 1 4.2 2.8"/><circle cx="16.5" cy="13" r="1.9"/>' +
    '<path d="M12.2 18.2c1.2-2.2 6.4-2.2 7.8-.2 0 2-1.8 3-3.9 3s-3.9-1-3.9-2.8z"/>',
};
// The same states as stencils (VB-1163).
const STATE_STEN = {
  unmarried: '<circle class="l" cx="12" cy="13" r="6.5" stroke-dasharray="2.2 3.2"/>',
  widowed:
    '<circle class="l" cx="12" cy="13" r="7.5"/>' +
    '<path d="M10 4L12 1.5 14 4zM12 9c1.7 2.3 2.6 3.4 2.6 4.8a2.6 2.6 0 0 1-5.2 0c0-1.4.9-2.5 2.6-4.8z"/>',
  expecting: '<circle cx="10.5" cy="5.5" r="3"/><path d="M9 10.5c-1.2 3.5-1.2 7 0 10.5h4.5v-3c4.2-.6 5-6-.5-7.5z"/>',
  nursing:
    '<circle cx="9" cy="6" r="3"/><path d="M4 21.5c0-5.5 1.8-9.5 5-9.5 2 0 3.5 1.2 4.5 3l-2 6.5z"/><circle cx="16.5" cy="13" r="2"/>' +
    '<path d="M12.2 18.2c1.2-2.2 6.4-2.2 7.8-.2 0 2-1.8 3.2-3.9 3.2s-3.9-1-3.9-3z"/>',
};
const stateIcon = (k) => drawings(svgIcon(24, 24, STATE_PATHS[k], ICON_STROKE), { stencil: STATE_STEN[k] });
// The occasions (sim/occasions; VB-1032), one icon a kind, each an icon the interface has already: the two bubbles of who speaks, the
// cross of piety, the rings, the tear of the grieving, the tankard. The map's mark of a gathering draws the same path (page/gathering).
// the fair's booth: a roof, its posts and counter, a pennant on top
const FAIR_PATH = ACT_PATHS.booth;
const OCCASION_PATHS = {
  meeting: TRAIT_PATHS.sociability,
  rite: TRAIT_PATHS.piety,
  evening: TRAIT_PATHS.sociability, // the evening on the green: people who talk, as a meeting
  wedding: GOOD_PATHS.married,
  funeral: GOOD_PATHS.grieving,
  ale: GOOD_PATHS.ale,
  call: TRAIT_PATHS.sociability, // a call on a household (VB-1119's kind had no mark, and the map's mark threw): people who talk, as a meeting
  gathering: FAIR_PATH, // the fair (VB-295): a booth with its pennant, the event mark on the green (Kim, 8 Dec)
  harvest: TRAIT_PATHS.sociability, // the harvest home (VB-459): a feast of people who talk, as a meeting (it had no mark, and the map's mark threw)
};
const OCCASION_STEN = {
  meeting: TRAIT_STEN.sociability,
  rite: TRAIT_STEN.piety,
  evening: TRAIT_STEN.sociability,
  wedding: RINGS_STEN,
  funeral: GOOD_STEN.grieving,
  ale: ACT_STEN.ale,
  call: TRAIT_STEN.sociability,
  gathering: ACT_STEN.booth,
  harvest: TRAIT_STEN.sociability,
};
const occasionIcon = (k) => drawings(svgIcon(24, 24, OCCASION_PATHS[k], ICON_STROKE), { stencil: OCCASION_STEN[k] });
// A button marked data-icon="name" takes that icon before its content (a dock button keeps its label under it).
for (const b of document.querySelectorAll('[data-icon]')) b.insertAdjacentHTML('afterbegin', ICON[b.dataset.icon]);
// A tab marked data-good="name" takes that good's icon before its word (the household's tabs, VB-664).
for (const b of document.querySelectorAll('[data-good]')) b.insertAdjacentHTML('afterbegin', goodIcon(b.dataset.good));

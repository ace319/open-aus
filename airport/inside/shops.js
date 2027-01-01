/* What is where on the concourse. Names, gates and what each place sells come from the airport's own directory
   (flyaustin.com/shop-and-dine-aus, read 2026-12-29). Positions start from OpenStreetMap, moved into this model by lining up
   its gates with ours (most agree within 2 m, the worst within 7). Data (c) OpenStreetMap contributors, ODbL.
   OpenStreetMap has some places tens of meters from the gate the airport gives them (Jo's, Starbucks, Hut's, InMotion and
   their neighbors). Those were moved by eye to the gate and the neighbors the airport and Google Maps both show.
   Signs are plain lettering, never a copy of a logo. To update: change a line here, then run the tests.

   Each: [name, kind, gate in the directory, x, z, size along x, size along z, faces, sure, lettering, ground, accent, design, stock]
     z       a number for the middle; 'n' or 's' stands against the north or south wall there; 'a' against the south wall and turned with it
     faces   the sides it opens on, the main one first
     sure    1: a map shows it there. 0: only its gate or its neighbors are known, so the exact spot is a guess */
(() => {
  const AUS = window.AUS;
  const LIST = [
    // the west concourse
    ['Thundercloud Subs', 'food', '30', -749.6, 's', 8, 5, 's', 1, '#285980', '#f2d7a6', '#3979af', 'subs', 'sandwiches'],
    ['Ruta Maya Cafe & Books', 'coffee', '28', -739.8, 's', 10.6, 5, 's', 1, '#fff5df', '#573224', '#d3a56f', 'beans', 'espresso'],
    ['Barton Springs', 'gifts', '28', -729.4, 's', 9, 5, 's', 1, '#ffffff', '#15455b', '#37b6ba', 'springs', 'shirts'],
    ['Austin Mercantile', 'gifts', '28', -720, 's', 9, 5, 's', 1, '#262628', '#f4efea', '#b89459', 'mercantile', 'shirts'],
    ["Annie's Cafe & Bar", 'food', '27', -737, 'n', 16, 5, 'n', 1, '#202426', '#fcf6e6', '#b87543', 'bistro', 'bakery'],
    ["Antone's", 'bar', '23', -631, 'n', 14, 5, 'n', 1, '#66cfff', '#161720', '#eb493d', 'blues', 'beer'],
    ['Jetset', 'gifts', '23', -618.8, 'n', 8.4, 4.4, 'n', 1, '#ffdfa4', '#25202f', '#e79587', 'jetset', 'beauty'],
    ['Caribou Coffee & Einstein Bros.', 'coffee', '24', -616, -17.6, 10.6, 6.6, 'ns', 1, '#ffffff', '#352620', '#eab033', 'bagels', 'espresso'],
    ['Tacodeli', 'food', '23', -606.2, -17.6, 8, 6.6, 'nse', 1, '#005675', '#fffaf0', '#b8d7c9', 'triangles', 'tacos'],
    // the great hall
    ['Vino Volo', 'bar', '22', -570, 'a', 9.4, 5.4, '', 1, '#782637', '#f6f1e9', '#7a263a', 'vino', 'wine'],
    ['The Salt Lick BBQ', 'food', '22', -533, 'a', 13, 7.6, '', 1, '#ffedbd', '#432619', '#c38351', 'timber', 'barbecue'],
    ['Flyrite', 'food', '22', -525.4, 'n', 12, 5.4, 'n', 1, '#231f20', '#f14739', '#f5893b', 'chicken', 'sandwiches'],
    ['East Side Pies', 'food', '22', -512.8, 'n', 12, 5.4, 'n', 1, '#fffaf0', '#de372e', '#d4212b', 'diamonds', 'pizza'],
    ["Amy's Ice Creams", 'food', '21', -499.8, 'n', 11.6, 5.4, 'n', 1, '#ff70ac', '#086e7c', '#ffd144', 'scoops', 'icecream'],
    ["Thurman's", 'food', '21', -503.5, 4.6, 7.4, 6.6, 'ns', 0, '#461f12', '#f9ac30', '#e35e26', 'smoke', 'barbecue'],
    ['BookPeople', 'books', '20', -482, 5.4, 14.4, 8.2, 'snw', 1, '#24324b', '#fdfbf3', '#fffaf0', 'truss', 'books'],
    ["Jo's Coffee", 'coffee', '19', -434, 5.6, 6.2, 6.4, 'se', 1, '#fffafa', '#be2624', '#258a63', 'round', 'espresso'],
    ["Earl Campbell's Taco Truck", 'food', '19', -434, -1, 6.2, 6, 'e', 0, '#ffffff', '#201d1b', '#f28532', 'trailer', 'tacos'],
    ['The Saxon Pub', 'bar', '19', -419.4, 5, 6.6, 6.6, 'sw', 0, '#212224', '#faf7f1', '#d49448', 'subway', 'beer'],
    ['Austin Article', 'news', '18', -412.4, 4, 6.8, 14, 'es', 1, '#ffffff', '#191d21', '#cca95c', 'lattice', 'news'],
    // Preserve both ends of the island. The City service areas suggest a
    // larger lounge, but leave Berry enough frontage for its service window.
    ['Departure Lounge', 'bar', '17', -377.3, 3.4, 11.8, 9.4, 'sn', 1, '#ffffff', '#1a1c20', '#fa8425', 'lounge', 'beer'],
    ['Berry Austin', 'food', '17', -368.7, 3.2, 4.6, 8.8, 'sn', 1, '#ffffff', '#cd2377', '#43bbdb', 'checks', 'yogurt'],
    ['Hippies & Hops', 'bar', '17', -345.6, 'n', 11.6, 5.4, 'n', 1, '#2a2420', '#f3bd4a', '#f1b52d', 'hops', 'beer'],
    ['The Peached Tortilla', 'food', '17', -333.4, 'n', 10.8, 5.4, 'n', 1, '#432f28', '#fce5ca', '#f19b74', 'peach', 'tacos'],
    ['JuiceLand', 'food', '17', -323.8, 'n', 5.4, 5.4, 'n', 1, '#fffbee', '#ef7427', '#90bb3f', 'citrus', 'juice'],
    ['Mad Greens', 'food', '16', -317.6, 'n', 6, 5.4, 'n', 1, '#ffffff', '#5b366e', '#9ed04b', 'greens', 'salad'],
    // round the first checkpoint
    ['Second Bar + Kitchen', 'bar', '16', -301, 'a', 14, 7.6, '', 1, '#ffffff', '#22282b', '#c78d56', 'flights', 'beer'],
    ['SkySpa', 'spa', '15', -289, 'n', 7, 4.4, 'n', 0, '#166795', '#ffffff', '#fab648', 'spa', 'massage'],
    ['TasteATX', 'gifts', '15', -259.8, 'a', 6, 6.6, '', 1, '#ffffff', '#134268', '#f8c846', 'cubbies', 'pantry'],
    ['InMotion', 'tech', '15', -252.6, 'a', 6, 7.6, '', 1, '#ffffff', '#17191c', '#eb3043', 'headsets', 'tech'],
    ['Barton Springs & Ruta Maya', 'gifts', '14', -245, 's', 7.4, 5, 's', 1, '#b82e26', '#fff2d9', '#c94730', 'stripes', 'shirts'],
    ['Starbucks', 'coffee', '', -256.4, 'n', 6.4, 6, 'n', 1, '#ffffff', '#17293d', '#008759', 'maple', 'espresso'],
    ['The Scoreboard', 'clothes', '15', -249.8, 'n', 5.8, 5.9, 'n', 0, '#ffffff', '#171717', '#c75b1f', 'sports', 'jerseys'],
    ['Kendra Scott', 'gifts', '14', -243.8, 'n', 5.4, 6.8, 'n', 1, '#a77b3c', '#fffbf7', '#e3b465', 'gold', 'jewelry'],
    ["Hut's Hamburgers", 'food', '14', -234.4, 'n', 12.4, 8.2, 'n', 1, '#ffffff', '#b82128', '#f24436', 'diner', 'burgers'],
    // Austin City Market and the row down the middle of the expansion
    ['The Beerdrop', 'bar', '12', -200.6, -21.6, 8.2, 11, 'nw', 1, '#59c8ff', '#101c2b', '#238fbd', 'drafts', 'beer'],
    ['Noble Sandwiches', 'food', '12', -193.8, -21.6, 5, 11, 'n', 0, '#302522', '#f0d1a6', '#bf904b', 'deli', 'sandwiches'],
    ['Komé Sushi A-Go-Go', 'food', '12', -188, -21.6, 6.2, 11, 'n', 1, '#ffffff', '#1e1b19', '#e0ab70', 'sushi', 'sushi'],
    ['Market [512]', 'news', '12', -180.2, -21.6, 9, 11, 'n', 0, '#ffffff', '#232928', '#85c735', 'market', 'pantry'],
    ['Zocalo Cafe', 'food', '12', -172.4, -21.6, 6.2, 11, 'n', 1, '#333321', '#fffff3', '#a3c748', 'lime', 'tacos'],
    ['24 Diner', 'food', '11', -172, -47.6, 15.6, 13, 's', 1, '#f58334', '#212225', '#cd3928', 'ribbed', 'burgers'],
    ['Salvation Pizza', 'food', '11', -148.6, -45.4, 8.8, 7, 's', 1, '#ffffff', '#b01b26', '#e12c24', 'stripesPizza', 'pizza'],
    ['Toy Joy & Yummi Joy', 'toys', '11', -148, -27.6, 8.2, 10, 'ns', 1, '#ff66ba', '#1b1420', '#c9ed48', 'pops', 'toys'],
    ['HKG Duty Free', 'gifts', '11', -139.6, -27.6, 8.2, 10, 'ns', 1, '#fff9ef', '#151517', '#dd2740', 'duty', 'perfume'],
    // Approximate the City's 470:1266 area split within the existing island.
    ['Jugo', 'food', '10', -114.9, -27.9, 4.6, 10, 'ns', 1, '#ff83a5', '#242122', '#f08391', 'brick', 'juice'],
    ['Austin Chronicle', 'news', '8', -106.3, -28.1, 12.2, 10, 'ns', 1, '#ffffff', '#ac2025', '#e9af43', 'press', 'news'],
    ['Caffé Medici', 'coffee', '9', -82.6, -47, 13, 7, 's', 1, '#ffffff', '#41474b', '#e23628', 'roaster', 'espresso'],
    ["Tyler's", 'clothes', '5', -64.6, -47, 8, 7, 's', 1, '#c52d31', '#e3e3df', '#e73736', 'dots', 'shirts'],
    ['Austin Vibes', 'clothes', '8', -85.6, -31, 11, 6.6, 'ns', 1, '#3cbdff', '#141b24', '#f99531', 'glass', 'shirts'],
    ['Vino Volo Hill Country', 'bar', '8', -69.8, -29.4, 9.6, 11, 'ns', 1, '#f5cb80', '#211a17', '#ca9049', 'cellar', 'wine'],
  ];
  // restrooms, and the checkpoints people come up from: closed boxes that fill part of the hall
  const ROOMS = [
    ['Restrooms', 'restrooms', '', -751.4, 'n', 10, 5, 'n', 1], ['Restrooms', 'restrooms', '', -649, 'n', 18, 5, 'n', 1],
    ['Restrooms', 'restrooms', '', -486.4, 'n', 13, 5.4, 'n', 1], ['Restrooms', 'restrooms', '', -366.4, 'n', 14, 5.4, 'n', 1],
    ['Restrooms', 'restrooms', '', -217, 'n', 20, 5, 'n', 1], ['Restrooms', 'restrooms', '', -121, -50, 13, 9, 's', 1],
    ['Checkpoint 4', 'checkpoint', '', -554, 'n', 14, 1.2, 'n', 1], ['Checkpoint 2 West', 'checkpoint', '', -456, 'n', 36, 28, 'n', 1],
    ['Checkpoint 2 East', 'checkpoint', '', -386, 'n', 20, 13, 'n', 1], ['Checkpoint 2 East', 'checkpoint', '', -401, 'n', 8, 22, 'n', 1],
    ['Checkpoint 1', 'checkpoint', '', -272.7, -23, 1.2, 10, 'e', 1],
  ];
  const OUT = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  /** the list with every place worked out against the walls: { name, kind, gate, x, z, w, d, faces: [normals], wall, sure, ink, ground }
      w runs along its main face and d back from it */
  AUS.inside = Object.assign(AUS.inside || {}, {
    places: (northEdge, southEdge) => [...LIST, ...ROOMS].map(([name, kind, gate, x, at, w, d, open, sure, ink, ground, accent, design, stock]) => {
      const more = { name, kind, gate, w, d, wall: typeof at === 'string', sure: !!sure, ink, ground, accent, design, stock };
      if (at === 'a') {
        const slope = (southEdge(x + 3) - southEdge(x - 3)) / 6, l = Math.hypot(slope, 1), n = [slope / l, -1 / l];
        let back = 0; for (let s = -w / 2; s <= w / 2; s += 0.5) back = Math.max(back, southEdge(x) + (s * slope) / l - southEdge(x + s / l));   // clear of a curved wall
        return { ...more, x: x + n[0] * (d / 2 + back + 0.3), z: southEdge(x) + n[1] * (d / 2 + back + 0.3), faces: [n] };
      }
      if (at === 'n') return { ...more, x, z: Math.max(northEdge(x - w / 2 + 0.2), northEdge(x + w / 2 - 0.2)) + d / 2, faces: [OUT.s] };
      if (at === 's') return { ...more, x, z: Math.min(southEdge(x - w / 2), southEdge(x + w / 2)) - d / 2, faces: [OUT.n] };
      const faces = [...open].map((c) => OUT[c]);
      return { ...more, x, z: at, faces, ...(faces[0][0] ? { w: d, d: w } : {}) };
    }),
    // the round building with two levels, by Gate 3
    parkside: { name: 'Parkside', kind: 'bar', gate: '3', x: -39, z: -37.2, size: 1.2, sure: true },
    // the airport's main stage is by Gate 19: this spot between the islands is a guess. Seven of the places above have smaller ones
    stage: { x: -426.8, name: 'Asleep at the Wheel', gate: '19' },
  });
})();

/* Concession details, based on the views in docs/TERMINAL-SHOPS.md. Fixtures are
   part of the static concourse mesh. The small products, labels and tilework
   share its existing sign sheet, including between opposite sides of an island. */
(() => {
  const black = '#202127', ivory = '#fff7e8', steel = '#b8c2c6', brass = '#cf9a56', warm = '#ffe6b5';
  const palette = ['#b83e2c', '#27455c', '#dda633', '#e7e2d2', '#208885', '#523a51', '#d67650', '#759aba'];
  const menus = {
    espresso: ['COFFEE', 'Espresso', 'Cappuccino', 'Latte', 'Cold brew', 'Tea', 'Pastries'],
    sandwiches: ['SANDWICHES', 'Turkey club', 'Italian', 'Vegetarian', 'Chicken', 'Sides', 'Drinks'],
    pizza: ['PIZZA', 'Cheese', 'Pepperoni', 'Veggie', 'By the slice', 'Whole pies', 'Drinks'],
    barbecue: ['BARBECUE', 'Brisket', 'Sausage', 'Pork ribs', 'Sandwiches', 'Sides', 'Tea'],
    icecream: ['ICE CREAM', 'Vanilla', 'Chocolate', 'Strawberry', 'Cones', 'Cups', 'Toppings'],
    tacos: ['TACOS', 'Breakfast', 'Chicken', 'Vegetarian', 'Chips', 'Salsa', 'Drinks'],
    bakery: ['CAFÉ', 'Breakfast', 'Pastries', 'Sandwiches', 'Coffee', 'Beer', 'Wine'],
    yogurt: ['YOGURT', 'Original', 'Berry', 'Vanilla', 'Fruit', 'Granola', 'Toppings'],
    salad: ['SALADS', 'Greens', 'Caesar', 'Southwest', 'Bowls', 'Wraps', 'Juices'],
    juice: ['JUICE', 'Orange', 'Green', 'Carrot', 'Smoothies', 'Bowls', 'Ginger'],
    sushi: ['SUSHI', 'California', 'Spicy tuna', 'Veggie', 'Rolls', 'Bowls', 'Miso'],
    burgers: ['GRILL', 'Burgers', 'Cheeseburger', 'Sandwiches', 'Fries', 'Shakes', 'Drinks'],
  };
  function artwork({ art, cells }) {
    // Use wider artwork for the book covers visible from the aisle.
    const panel = (key, draw, w = 320, h = 192, detailed = false) => cells[art('shop-' + key, detailed ? 510 : 254, detailed ? 244 : Math.round(h * 0.8), (g, width, height) => {
      g.scale(width / w, height / h);
      const rect = (c, x, y, a, b) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
      const dot = (c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
      const text = (c, s, x, y, size, width) => {
        g.fillStyle = c; g.textAlign = 'center'; g.font = 'bold ' + size + 'px Arial, sans-serif'; g.fillText(s, x, y, width);
      };
      const shade = g.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, '#180e09'); shade.addColorStop(1, '#584137');
      rect(shade, 0, 0, w, h);
      draw({ g, rect, dot, text, w, h });
    })];
    const stock = (type, variant = 0) => panel(type + variant, ({ g, rect, dot, text, w, h }) => {
      const books = /books|news/.test(type), apparel = /shirts|jerseys/.test(type);
      const luxury = /perfume|beauty|jewelry/.test(type);
      const cols = apparel ? 4 : books ? 10 : type === 'tech' ? 6 : type === 'jewelry' ? 5 : 16;
      const rows = apparel ? 2 : books ? 4 : 3, dx = w / cols, dy = h / rows;
      if (luxury || type === 'tech') rect('#f2e9df', 0, 0, w, h);
      for (let j = 0; j < rows; j++) {
        const y = (j + 1) * dy - 6;
        for (let i = 0; i < cols; i++) {
          const k = i * 13 + j * 17 + variant * 7, x = (i + 0.5) * dx, c = palette[(k + (k % 5)) % 8];
          if (books) {
            if (type === 'books' && (j + i + variant) % 4 === 1) {
              for (let b = 0; b < 5; b++) {
                const bx = x - 15 + b * 6;
                rect(palette[(k + b) % 8], bx, y, 5, -30 - b % 3 * 3); rect(ivory, bx + 1, y - 26, 3, 2);
              }
            } else {
              rect(c, x - 14, y - 39, 28, 39);
              const ink = palette[(k + 3) % 8];
              if (k % 3 === 0) dot(ink, x, y - 16, 9);
              else if (k % 3 === 1) {
                dot(warm, x + 6, y - 22, 4);
                for (let b = 0; b < 6; b++) rect(ink, x - 12 + b * 4, y - 7, 4, -(b * 7 + k) % 16);
              } else {
                for (let b = 0; b < 5; b++) rect(ink, x - 11 + b, y - 25 + b * 4, 22 - b * 2, 2);
              }
              text(c === palette[3] ? black : ivory, ['AUSTIN', 'WEST', 'LOCAL', 'ART', 'TEXAS'][k % 5], x, y - 29, 8, 26);
              rect(ivory, x - 9, y - 5, 18, 1);
            }
          } else if (apparel) {
            const shirt = type === 'jerseys' ? ['#b74c13', ivory, '#ba501d', black][k % 4] : c;
            rect(steel, x - 40, y - 83, 80, 2); rect(brass, x, y - 83, 2, 12);
            rect(shirt, x - 22, y - 69, 44, 62); rect(shirt, x - 33, y - 67, 66, 20); dot(black, x, y - 69, 8);
            text(shirt === ivory || shirt === palette[3] ? black : ivory, type === 'jerseys' ? String(10 + k % 70) : 'AUSTIN', x, y - 33, type === 'jerseys' ? 26 : 11, 41);
          } else if (type === 'jewelry' || type === 'tech') {
            const tech = type === 'tech';
            if (!tech) { dot('#382c32', x, y - 28, 21); rect('#382c32', x - 11, y - 29, 22, 27); }
            g.lineWidth = tech ? 5 : 1.6; g.strokeStyle = tech ? black : '#f9cd80';
            g.beginPath(); g.arc(x, y - 28, 15, tech ? Math.PI : 0, tech ? Math.PI * 2 : Math.PI); g.stroke();
            if (tech) for (const s of [-1, 1]) rect(c, x + s * 14 - 5, y - 31, 10, 17);
            else dot(warm, x, y - 12, 3);
          } else if (type === 'toys' || type === 'pantry') {
            const high = 25 + k % 4 * 7;
            rect(c, x - 9, y - high, 18, high); dot(warm, x, y - high / 2, 7);
            if (type === 'toys') for (const s of [-1, 1]) dot(black, x + s * 3, y - high / 2, 1.4);
            rect(ivory, x - 6, y - high + 2, 12, 3);
          } else {
            const wine = type === 'wine', high = luxury ? 17 + k % 4 * 4 : 29 + k % 7;
            rect(wine ? '#24342c' : c, x - 7, y - high, 14, high);
            rect(luxury ? brass : wine ? '#343929' : c, x - 3, y - high - 14, 6, 15);
            rect(k % 3 ? ivory : black, x - 6, y - high * 0.75, 12, high * 0.49);
            rect('#ffffff80', x - 5, y - high, 2, high - 1); rect(k % 2 ? brass : black, x - 4, y - high - 16, 8, 5);
          }
        }
        rect('#0003', 0, y - 2, w, 2); rect(luxury ? brass : ivory, 0, y, w, 3); rect('#130e0b66', 0, y + 3, w, 4);
      }
    }, 320, 192, /books|news/.test(type));
    const menu = (p) => panel('menu-' + p.design, ({ rect, dot, text, w, h }) => {
      const [title, ...items] = menus[p.stock], light = /beans|peach|citrus/.test(p.design);
      if (p.design === 'greens' || p.design === 'checks') {
        const salad = p.design === 'greens';
        const sections = salad ? ['SALADS', 'WRAPS', 'GRAIN BOWLS', 'PANINIS'] : ['BOWLS', 'YOGURT', 'SMOOTHIES'];
        const pitch = w / sections.length;
        sections.forEach((section, i) => {
          const x = i * pitch;
          rect(salad ? '#552c75' : ['#3c85c6', '#72a82c', '#c63187'][i], x + 2, 3, pitch - 4, h - 6);
          text(ivory, section, x + pitch / 2, 24, 15, pitch - 9);
          for (let j = 0; j < 6; j++) rect('#ffffffa0', x + 7, 34 + j * 11, pitch * (0.4 + j % 3 * 0.09), 3);
          dot(ivory, x + pitch - 26, 82, 22);
          for (let j = 0; j < 14; j++) dot(palette[(i + j) % 8], x + pitch - 26 + Math.sin(j * 4) * j, 82 + Math.cos(j * 4) * j, 6);
        });
        return;
      }
      if (p.design === 'trailer') {
        rect(black, 0, 0, w, h);
        text(ivory, 'TACOS', w / 2, 22, 17, 215);
        rect(p.accent, 20, 28, 280, 2);
        items.forEach((s, i) => text(ivory, s, w / 2, 43 + i * 13, 10, 252));
        return;
      }
      const fg = light ? black : ivory;
      rect(light ? ivory : p.design === 'bagels' ? '#1d5277' : p.design === 'greens' ? p.ground : '#202126', 0, 0, w, h);
      text(fg, title, 160, 26, 22, 274); rect(p.accent, 15, 34, 290, 3);
      items.forEach((s, i) => text(fg, s, i < 3 ? 80 : 240, 59 + 23 * (i % 3), 17, 138));
    }, 320, 120);
    const motif = (style) => panel('pattern-' + style, ({ g, rect, dot, text, w, h }) => {
      rect(ivory, 0, 0, w, h);
      if (style === 'timber' || style === 'smoke') {
        rect('#372218', 0, 0, w, h);
        for (let y = 0; y < 6; y++) for (let i = 0; i < 16; i++) {
          const x = i * 20 + 10, z = y * 20 + 10, r = 8 + i * y % 3;
          dot('#91623f', x, z, r); dot((i + y) % 2 ? '#e2b67d' : '#c9915a', x, z, r - 2); dot('#885130', x + 1, z, 2);
        }
      } else if (style === 'triangles') {
        // Tacodeli's ivory tiles alternate outlined chevrons and crosses.
        rect('#fff6ed', 0, 0, w, h);
        g.strokeStyle = '#856c59'; g.lineWidth = 1.15;
        g.beginPath();
        for (let x = 0; x < w; x += 20) for (let y = 0; y < h; y += 20) {
          g.moveTo(x, y + 20); g.lineTo(x, y); g.lineTo(x + 20, y);
          if (x % 40) {
            g.moveTo(x, y); g.lineTo(x + 20, y + 10); g.lineTo(x, y + 20);
          } else {
            g.moveTo(x, y); g.lineTo(x + 20, y + 20);
            g.moveTo(x, y + 20); g.lineTo(x + 20, y);
          }
        }
        g.stroke();
      } else if (style === 'press') {
        rect('#f0b44e', 0, 0, w, h);
        rect('#9acfe2', w * 0.31, 0, w * 0.35, h);
        rect('#e26149', w * 0.66, 0, w * 0.34, h);
        g.save(); g.translate(0, 45); g.rotate(-0.32);
        g.fillStyle = '#28212bb0'; g.font = 'bold 21px Georgia';
        for (let i = 0; i < 8; i++) g.fillText(i % 2 ? '   Local news    Film    Arts    Austin    Food' : 'Live Music    Events    Culture    City', -14, i * 25 - 25);
        g.restore();
      } else if (style === 'pops') {
        rect('#d1ed58', 0, 0, w, h);
        rect('#ea375b', w / 2, 0, w / 2, h);
        for (let i = 0; i < 13; i++) {
          const x = 172 + i * 59 % 142, y = 8 + i * 31 % 109, r = 8 + i % 8;
          dot(black, x, y, r); dot('#fa7188', x, y, r - 2); dot(ivory, x - 3, y - 3, 2);
        }
        // A pink cat on the lime panel, drawn locally.
        for (const s of [-1, 1]) {
          g.fillStyle = '#ed83b6'; g.beginPath(); g.moveTo(80 + s * 47, 54);
          g.lineTo(80 + s * 48, 5); g.lineTo(80, 42); g.fill();
        }
        dot('#ed83b6', 80, 65, 46);
        for (const s of [-1, 1]) {
          dot(black, 80 + 18 * s, 54, 12); dot('#f7ee83', 80 + 18 * s, 54, 10);
          dot(black, 80 + 17 * s, 54, 5);
          for (const y of [71, 77]) rect(black, s < 0 ? 18 : 101, y, 41, 2);
        }
        dot(black, 80, 71, 5); dot(black, 80, 88, 10); dot('#ee496a', 80, 93, 6);
      } else if (style === 'checks') {
        for (let i = 0; i < 20; i++) {
          for (const y of [0, 104]) rect(i % 2 ? ivory : black, i * 16, y, 16, 16);
          for (let j = 0; j < 5; j++) dot(['#1793ba', '#694778', '#dc3c6e', '#e49526', '#82ba47'][(i + j) % 5], 8 + 16 * i, 26 + 17 * j, 7);
        }
      } else if (style === 'trailer') {
        for (let i = 0; i < 80; i++) {
          const c = palette[i % 8];
          g.save(); g.translate(i * 131 % w, i * 73 % h); g.rotate((i % 9 - 4) * 0.26);
          if (i % 3) { dot(black, 0, 0, 14); dot(c, 0, 0, 12); }
          else { rect(black, -22, -9, 44, 18); rect(c, -20, -7, 40, 14); }
          text(ivory, ['ATX', '★', '512', 'TEXAS', 'AUS'][i % 5], 0, 4, 11, 23);
          g.restore();
        }
      } else if (style === 'jetset') {
        rect(black, 0, 0, w, h);
        for (let i = 0; i < 75; i++) {
          const x = i * 131 % w, y = i * 73 % h, c = palette[i % 8];
          g.save(); g.translate(x, y); g.rotate((i % 7 - 3) * 0.28);
          rect(c, -19, -14, 38, 28); rect(ivory, -15, -10, 30, 4); rect('#0006', -15, 0, 20, 7);
          g.restore();
        }
      } else {
        for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
          g.save(); g.translate(20 + i * 40, 20 + j * 40);
          g.rotate(Math.PI / 4); rect('#d5242c', -14.2, -14.2, 28.4, 28.4);
          g.restore();
        }
      }
    }, 320, 120);
    const screen = (flights) => panel(flights ? 'flights' : 'game', ({ rect, dot, text, w, h }) => {
      if (flights) {
        rect('#183553', 0, 0, w, h);
        ['AUSTIN', 'DALLAS', 'HOUSTON', 'DENVER'].forEach((s, j) => {
          rect('#101f36', 0, 3 + j * 30, w, 27);
          text(warm, s.split('').join('  '), 85, 23 + j * 30, 17, 150);
          text(ivory, 'A U S     •     0 ' + (j + 1), 240, 23 + j * 30, 17, 140);
        });
      } else {
        for (let i = 0; i < 10; i++) { rect(i % 2 ? '#649442' : '#56843b', 32 * i, 0, 32, h); rect(ivory, 32 * i, 0, 1, h); }
        for (let i = 0; i < 18; i++) dot(i % 2 ? '#ef6738' : ivory, 120 + i * 19 % 80, 8 + i * 23 % 81, 5);
        rect('#192038', 0, 96, w, 24); text(ivory, 'HOME    21       •       14    AWAY', 160, 114, 15, 300);
      }
    }, 320, 120);
    const tacoBoard = (kind) => panel('tacodeli-' + kind, ({ g, rect, text, w, h }) => {
      const blue = '#005675';
      if (kind === 'farm') {
        rect('#f0b480', 0, 0, w, h);
        text('#4f3326', 'FARM-TO-TACO', 160, 66, 43, 295);
        text('#4f3326', '— SINCE 1999 —', 160, 101, 24, 240);
      } else if (kind === 'salsa') {
        rect('#ffca47', 0, 0, w, h); text(blue, 'NEED SALSA?', 160, 32, 27, 250);
        ['VERDE', 'DOÑA', 'ROJA'].forEach((s, i) => {
          rect(['#679345', '#a1a449', '#b54729'][i], 5 + i * 104, 43, 102, 72);
          text(ivory, s, 56 + i * 104, 87, 20, 94);
        });
      } else {
        rect('#d9f1f0', 0, 0, w, h);
        if (kind === 'cities') {
          g.fillStyle = blue; g.textAlign = 'center'; g.font = 'bold 65px Georgia, serif';
          g.fillText('Tacodeli', 160, 67, 266);
          text(blue, 'AUSTIN  •  DALLAS  •  HOUSTON  •  PLANO', 160, 95, 16, 302);
          for (let i = 0; i < 32; i++) {
            g.save(); g.translate(5 + 10 * i, 111); g.rotate(i % 2 ? 0.65 : -0.65);
            rect(blue, -2, -6, 4, 12); g.restore();
          }
        } else {
          text(blue, kind === 'tacos' ? 'TACOS' : 'SIDES & DRINKS', 160, 27, 24, 292);
          const items = kind === 'tacos' ? ['Breakfast', 'Chicken', 'Beef', 'Vegetarian'] : ['Chips & salsa', 'Guacamole', 'Coffee', 'Agua fresca'];
          items.forEach((s, i) => {
            const x = 80 + (i % 2) * 160, y = 61 + Math.floor(i / 2) * 39;
            rect('#97c7bc', x - 70, y - 22, 140, 2); text(blue, s, x, y, 17, 140);
          });
        }
      }
    }, 320, 120);
    return { menu, stock, motif, screen, tacoBoard };
  }

  window.AUS.inside.shopBuilder = (kit) => {
    const { FLOOR, cells, color, box, lathe, pipe, quad, show, caseGlass, staff, label } = kit;
    const { stock, motif, menu, screen, tacoBoard } = artwork(kit);
    // Local u runs along the shop, v from the back wall towards the concourse.
    function build(p, at, a, n, w, d) {
      const { ground, accent, design, stock: type } = p;
      const bar = p.kind === 'bar', wine = type === 'wine', retail = !!p.aisle;
      const light = /gold|truss|duty|headsets|mercantile|spa|sports|glass|triangles/.test(design);
      const frame = light && !/duty|sports|glass/.test(design) ? ivory : black;
      const both = [-1, 1], span = w - 0.5;
      const block = (c, u, v, width, depth, lo, hi, mat = 'plain') => {
        color(c); box(mat, ...at(u, v), a, width, depth, FLOOR + lo, FLOOR + hi, { bottom: lo > 0.4 });
      };
      const point = (u, v, y) => { const [x, z] = at(u, v); return [x, FLOOR + y, z]; };
      const face = (art, u, v, y, width, height, mat = 'board') => show(mat, art, ...point(u, v, y), ...n, width, height);
      const rod = (c, start, end, r, mat = 'gloss') => {
        color(c); pipe(mat, point(...start), point(...end), r, 6);
      };
      const turned = (c, u, v, profile, mat = 'gloss') => {
        color(c); lathe(mat, ...at(u, v), profile.map(([r, y]) => [r, FLOOR + y]), 10);
      };
      const circle = (c, u, v, y, r, mat) => {
        color(c);
        const edge = (i) => point(u + Math.cos(i * Math.PI / 16) * r, v, y + Math.sin(i * Math.PI / 16) * r);
        for (let i = 0; i < 32; i += 2) quad(mat, point(u, v, y), edge(i), edge(i + 1), edge(i + 2));
      };
      const row = (width, count, draw) => {
        const pitch = width / count;
        for (let i = 0; i < count; i++) draw((i + 0.5 - count / 2) * pitch, i, pitch);
      };
      const repeat = (style, width, v, y, h) => row(width, Math.ceil(width / (h * 3)), (u, i, pitch) => face(motif(style), u, v, y, pitch, h));
      const glass = (u, v, width, lo, hi) => caseGlass.push([at(u - width / 2, v), at(u + width / 2, v), FLOOR + lo, FLOOR + hi, n]);

      // Recessed light strips, contrasting thresholds and deep jambs.
      const wood = /round|beans|timber|cellar|diner|deli|bagels|subs|greens|maple|sushi|springs/.test(design);
      const wall = /roaster|brick|blues/.test(design) ? 'brick' : wood ? 'wood' : 'ceil';
      block(design === 'truss' ? '#d3bda7' : design === 'duty' ? black : light ? '#efebe4' : '#c6b5a4', 0, d / 2, w, d, 0, 0.018, design === 'truss' ? 'wood' : retail ? 'gloss' : 'panel');
      block(design === 'scoops' ? '#bd3030' : design === 'blues' ? '#535363' : ivory, 0, 0.1, w, 0.12, 0, 3.98, wall);
      block(design === 'duty' ? black : ivory, 0, d / 2, span, d - 0.1, 2.92, 3.05, wood ? 'wood' : 'ceil');
      for (const s of both) {
        const u = s * (w / 2 - 0.12);
        block(wood ? ivory : frame, u, d / 2, 0.24, d, 0, 4, wood ? 'wood' : 'panel');
        block(accent, u, d, 0.16, 0.05, 0.04, 2.86, 'gloss');
        block(light ? ivory : warm, 0, d * (0.5 + s * 0.29), span - 0.22, 0.065, 2.87, 2.92, 'glow');
      }
      const lamps = design === 'roaster' ? 9 : Math.ceil(w / 2);
      row(span, lamps, (u, i) => {
        const v = d - (bar ? 1.45 : 0.8);
        if (design === 'greens' || design === 'citrus') {
          block(warm, u, d - 0.48, 0.14, 0.14, 2.63, 2.67, 'glow');
          return;
        }
        if (design === 'brick') {
          block('#864932', u, d / 2, 0.13, d, 2.71, 2.92, 'wood');
          block(ivory, u, d / 2, 0.05, d * 0.86, 2.69, 2.71, 'glow');
          return;
        }
        if (light && design !== 'duty') {
          block(ivory, u, d / 2, 0.075, d * 0.8, 2.88, 2.91, 'glow');
          return;
        }
        const y = 2.17 + (design === 'flights' ? i % 3 * 0.13 : 0);
        const shade = design === 'lounge' ? ivory : /roaster|checks|peach/.test(design) ? accent : black;
        if (design === 'press') {
          const h = y + (i % 3) * 0.16;
          rod(black, [u, v, h], [u, v, 2.95], 0.012);
          turned(warm, u, v, [[0, h - 0.16], [0.13, h - 0.1], [0.16, h], [0.13, h + 0.1], [0, h + 0.16]], 'glow');
          return;
        }
        if (design === 'flights') {
          rod(black, [u, v, y], [u, v, 2.95], 0.012);
          turned(black, u, v, [[0.38, y], [0.36, y + 0.1], [0.09, y + 0.52], [0.06, y + 0.58]]);
          turned(warm, u, v, [[0, y - 0.025], [0.36, y]], 'glow');
          return;
        }
        rod(black, [u, v, y], [u, v, 2.95], 0.012);
        turned(shade, u, v, [[0.19, y], [0.16, y + 0.11], [0.05, y + 0.21], [0.04, y + 0.26]]);
        turned(warm, u, v, [[0.002, y - 0.06], [0.08, y - 0.03], [0.18, y + 0.01]], 'glow');
      });

      const signW = Math.min(5.55, span * 0.83);
      const fascia = /timber|round|diner|cellar|deli|subs/.test(design) ? 'wood' : design === 'ribbed' ? 'deck' : 'plain';
      block(design === 'diamonds' ? black : fascia === 'wood' ? ivory : ground, 0, d - 0.18, w, 0.36, 2.78, 4, fascia);
      block(accent, 0, d + 0.016, w, 0.08, 2.77, 2.84, 'gloss');
      block(frame, 0, d - 0.12, w, 0.34, 3.97, 4.04);
      if (design === 'flights' || design === 'round') {
        // Jo's maple siding and Second's dark bronze panels.
        const coffee = design === 'round';
        for (let i = 0; i < 6; i++) {
          const tones = coffee ? ['#e4bc92', '#f1d1a9'] : ['#70513e', '#644737'];
          block(tones[i % 2], 0, d + 0.018, w, 0.032, 2.85 + i * 0.19, 3.03 + i * 0.19);
        }
        block(coffee ? accent : warm, 0, d + 0.055, w, 0.06, 2.76, 2.83, 'glow');
        if (coffee) for (const s of both) {
          const line = s < 0 ? 'HOT COFFEE' : 'GOOD FOOD';
          const key = kit.art(line, 320, 68, (g, w, h) => {
            g.fillStyle = '#d5ae88'; g.fillRect(0, 0, w, h);
            g.fillStyle = ivory; g.font = 'bold 44px Arial'; g.textAlign = 'center';
            g.fillText(line, w / 2, 49);
          });
          face(cells[key], s * w * 0.32, d + 0.05, 3.17, w * 0.29, w * 0.062, 'sign');
        }
      }
      if (design === 'timber') {
        row(span, 10, (u, i) => {
          block(i % 2 ? '#985629' : '#b4703c', u, d / 2 + 0.6, 0.24, d + 1.2, 2.64, 2.84);
          block(warm, u, d + 0.86, 0.1, 0.14, 2.625, 2.645, 'glow');
        });
      }
      if (design === 'chicken' || design === 'diamonds') {
        row(span, 9, (u) => {
          block(ivory, u, d / 2, 0.13, d, 2.77, 2.91);
          block(warm, u, d / 2, 0.064, d * 0.88, 2.75, 2.77, 'glow');
        });
      }
      if (/jetset|stripes/.test(design)) repeat(design, span, d + 0.01, 2.85, 1.1);
      if (design === 'pops' || design === 'press') {
        block(black, 0, d / 2, w, d, 4.04, 5.56);
        face(motif(design), 0, d + 0.06, 3.34, span, 2.12, 'sign');
        if (design === 'pops') {
          // Wrap the exposed west end as seen from the Gate 11 approach.
          const [x, z] = at(-n[1] * (w / 2 + 0.02), d / 2);
          show('sign', motif(design), x, FLOOR + 3.34, z, -1, 0, d - 0.12, 2.12);
          for (let i = 0; i < 20; i++) for (let j = 0; j < 3; j++) {
            block((i + j) % 2 ? black : palette[(i + 3 * j) % 8], (i - 9.5) * 0.38, d - 0.2 - j * 0.38, 0.38, 0.38, 0.019, 0.025);
          }
        }
      }
      if (design === 'lattice') {
        // The illuminated grille runs below the lettering, across the entire opening.
        block('#f6d798', 0, d + 0.07, span, 0.08, 2.84, 3.98, 'glow');
        row(span, 96, u => block('#9e7647', u, d + 0.12, 0.045, 0.025, 2.84, 3.98));
        row(span, 7, (u, i, pitch) => {
          for (const s of both) rod(black, [u - pitch / 2, d + 0.15, 3.41 - s * 0.57], [u + pitch / 2, d + 0.15, 3.41 + s * 0.57], 0.037);
        });
      }
      if (design === 'truss') row(span, Math.round(w / 1.3), (u, i, pitch) => {
        for (const s of both) rod(steel, [u - pitch / 2, d + 0.055, 3.4 - s * 0.54], [u + pitch / 2, d + 0.055, 3.4 + s * 0.54], 0.04);
      });
      if (/timber|bagels|glass|lime|sports|smoke/.test(design)) row(span, Math.round(w / 0.26), (u, i) => {
        const c = design === 'glass' ? palette[i % 4] : design === 'bagels' ? ['#6fb5ce', '#edc758', '#87a144'][i % 3] : accent;
        block(c, u, d + 0.04, design === 'timber' ? 0.18 : 0.075, 0.16, 2.84, 4.04, 'gloss');
      });
      if (design === 'dots' || design === 'glass' || design === 'springs') {
        for (const s of both) for (let i = 0; i < 7; i++) {
          circle(design === 'springs' ? '#f59335' : palette[i], s * (w / 2 - 0.13), d + 0.06, 0.39 + i * 0.36, 0.125, 'glow');
        }
      }
      if (design === 'scoops') {
        for (const s of both) {
          rod(accent, [s * span * 0.37, d - 0.2, 0], [s * span * 0.49, d, 3.68], 0.087);
          // A folded canopy projecting over the queue, with downlights inset in both wings.
          const tip = s * span / 2;
          const wing = [point(0, d, 2.84), point(tip, d, 3.94), point(tip, d + 1.28, 3.94), point(0, d + 1.28, 2.84)];
          color('#087580'); quad('plain', ...wing); quad('plain', ...wing.reverse());
          rod('#27b5ba', [0, d + 1.28, 2.86], [tip, d + 1.28, 3.96], 0.065);
          rod(accent, [s * span * 0.27, d - 0.08, 1.06], [s * span * 0.31, d + 0.6, 3.53], 0.068);
        }
      }
      if (/scoops|blues|diner/.test(design)) row(span, Math.floor(span / 0.24), (u) => {
        const y = design === 'scoops' ? 2.85 + Math.abs(u) / span * 2.18 : 2.86;
        block(warm, u, d + (design === 'scoops' ? 1 : 0.3), 0.062, 0.06, y - 0.04, y + 0.026, 'glow');
      });
      if (design === 'lattice') {
        block('#202839', 0, d - 0.1, w, 0.55, 4, 5.17);
        face(cells['s' + p.name], 0, d + 0.19, 4.04, span * 0.9, 1.08, 'sign');
      } else if (design === 'greens' || design === 'citrus') {
        const salad = design === 'greens';
        row(w, 4, (u, i, pitch) => block(i === 2 ? '#575858' : '#dda052', u, d + 0.09, pitch - 0.04, 0.1, 2.84, 4.03));
        row(span, 15, u => block(salad ? ivory : '#414145', u, d - 0.64, 0.058, 1.91, 2.67, 2.9));
        block(black, 0, d + 0.28, w, 0.28, 2.65, 2.87);
        label(p, () => at(0, d + 0.23), a, n, 3.84, FLOOR + 2.92);
      } else if (design === 'checks' || design === 'lounge') {
        const berry = design === 'checks';
        block(ivory, 0, d + 0.08, w, 0.1, 2.79, 3.93);
        row(span, berry ? 4 : 10, (u, i, pitch) => {
          block(berry ? '#193568' : '#887e72', u, d + 0.15, pitch - 0.07, 0.06, 2.89, 3.81);
          if (!berry) for (const s of both) rod(ivory, [u - pitch / 2, d + 0.2, 3.35 - s * 0.45], [u + pitch / 2, d + 0.2, 3.35 + s * 0.45], 0.02);
        });
        for (const s of both) block(ivory, s * (w / 2 - 0.12), d + 0.05, 0.2, 0.12, 0, 3.95);
        if (berry) {
          block(ground, 0, d - 0.15, w, 0.24, 3.97, 4.43);
          for (const s of both) block(s < 0 ? '#f6bd42' : '#a72d59', s * (span / 2 - 0.02), d / 2, 0.05, d - 0.2, 0, 2.84);
        }
        label(p, () => at(0, d + 0.31), a, n, berry ? 3.35 : 6, FLOOR + (berry ? 3.04 : 2.79));
      } else if (design === 'trailer') {
        repeat(design, span, d + 0.08, 2.85, 1.1);
        label(p, () => at(0, d + 0.16), a, n, 4.3, FLOOR + 3.67);
      } else if (design === 'press') {
        label(p, () => at(0, d + 0.12), a, n, 7.4, FLOOR + 3.6);
        const strip = kit.art('marketplace', 268, 90, (g, w, h) => {
          g.fillStyle = black; g.fillRect(0, 0, w, h);
          g.fillStyle = ivory; g.font = '30px Arial'; g.textAlign = 'center';
          g.fillText('m a r k e t p l a c e', w / 2, 55, w - 10);
        });
        face(cells[strip], 0, d + 0.08, 2.81, 5.4, 0.52, 'sign');
      } else if (design === 'pops') {
        label(p, () => at(0, d + 0.12), a, n, 4.1, FLOOR + 2.81);
      } else if (design === 'brick') {
        row(span, 5, (u, i, pitch) => block('#f8f3dc', u, d + 0.07, pitch - 0.04, 0.04, 3.53, 3.94, 'glow'));
        const juice = kit.art('juice-bar', 268, 90, (g, w, h) => {
          g.fillStyle = ivory; g.fillRect(0, 0, w, h);
          g.fillStyle = '#d3e16c'; g.fillRect(0, 45, w, 45);
          g.fillStyle = black; g.font = '35px Arial'; g.textAlign = 'center';
          g.fillText('Fresh Juice', w / 2, 35); g.fillText('& Smoothies', w / 2, 81);
        });
        face(cells[juice], -0.93, d + 0.11, 2.86, 1.95, 0.59, 'sign');
        label(p, () => at(0.92, d + 0.12), a, n, 1.65, FLOOR + 2.97);
      } else if (design === 'roaster') {
        row(w, 13, (u, i, pitch) => block('#626771', u, d + 0.09, pitch - 0.022, 0.1, 2.79, 4.02, 'panel'));
        block(ground, w / 2 - 1, d + 0.1, 2, 0.23, 0, 3.98, 'panel');
        const badge = kit.art('coffee-arch', 144, 124, (g, w, h) => {
          g.fillStyle = black; g.fillRect(0, 0, w, h);
          g.scale(1, h / 148); g.strokeStyle = ivory; g.lineWidth = 6;
          g.beginPath(); g.arc(72, 69, 58, Math.PI, 2 * Math.PI);
          g.lineTo(130, 94); g.lineTo(14, 94); g.lineTo(14, 69); g.stroke();
          g.fillStyle = ivory; g.textAlign = 'center'; g.font = 'bold 60px Georgia';
          g.fillText('M', 72, 80); g.font = 'bold 31px Arial'; g.fillText('MEDICI', 72, 131);
        });
        face(cells[badge], w / 2 - 1, d + 0.23, 1.87, 1.56, 1.7, 'sign');
      } else if (design === 'scoops') {
        // Suspend the sign in front of the folded edge.
        for (const s of both) rod(steel, [s * 1.48, d, 3.69], [s * 1.48, d + 1.35, 3.69], 0.035);
        label(p, () => at(0, d + 1.38), a, n, 3.85, FLOOR + 3.07);
      } else if (design === 'round') {
        // Face a disc out into the hall, with the name painted on its center band.
        for (const [r, v, c] of [[0.95, 0.06, accent], [0.88, 0.09, ivory], [0.84, 0.12, ground]]) {
          circle(c, 0, d + v, 3.35, r, 'glow');
        }
        face(cells['s' + p.name], 0, d + 0.15, 3.19, 1.56, 0.35, 'sign');
      } else if (design === 'triangles') {
        // Gate 23 has a flat white service counter on each concourse face.
        // Keep the fixtures inside the existing two-sided island footprint.
        const front = d - 0.15, counter = front - 0.47;
        block(ground, 0, d + 0.025, w, 0.08, 2.85, 3.98);
        block(p.ink, 0, d + 0.09, 4.7, 0.04, 2.86, 3.96);
        face(cells['s' + p.name], 0, d + 0.12, 2.89, 4.62, 1.03, 'sign');
        for (const s of both) {
          block(accent, s * 3.16, d + 0.08, 1.54, 0.04, 3.39, 3.43);
          block(accent, s * 3.16, d + 0.08, 1.54, 0.04, 3.29, 3.31);
        }
        // Steel prep line, refrigerator, pass and hanging menu monitors.
        block(steel, 0, 0.52, span, 0.66, 0.08, 1.02, 'gloss');
        block('#606461', -3.05, 0.56, 1.14, 0.82, 0.04, 2.36, 'gloss');
        block(steel, -3.05, 1, 1.06, 0.09, 0.13, 2.31, 'panel');
        block(black, -2.64, 1.06, 0.055, 0.08, 0.87, 1.56);
        block('#464240', 0.79, 0.25, 2.75, 0.14, 1.01, 2.29, 'panel');
        block(steel, 0.79, 0.52, 2.87, 0.75, 1.95, 2.37, 'gloss');
        block(warm, 0.79, 0.89, 2.7, 0.04, 1.94, 1.99, 'glow');
        for (const u of [-0.59, 0.78, 2.17]) block(steel, u, 0.47, 0.055, 0.15, 1, 1.98);
        face(tacoBoard('farm'), -1.55, 0.18, 1.76, 1.49, 0.56);
        for (const [i, kind] of ['cities', 'tacos', 'drinks'].entries()) {
          const u = 0.08 + i * 1.45;
          block(black, u, 1.14, 1.45, 0.11, 2.08, 2.81);
          face(tacoBoard(kind), u, 1.21, 2.105, 1.4, 0.68, 'sign');
        }
        block('#51463f', 0, counter, span, 0.81, 0.02, 1);
        block(ivory, 0, counter, span, 0.92, 0.075, 1);
        repeat(design, span, front, 0.08, 0.92);
        block('#fffaf4', 0, counter, span + 0.12, 1.08, 1, 1.075, 'gloss');
        // Salsa station and cups, paper bags, payment terminal and drinks.
        block('#ffce58', -0.66, counter, 1.44, 0.19, 1.075, 1.63);
        face(tacoBoard('salsa'), -0.66, counter + 0.104, 1.08, 1.44, 0.54);
        for (let i = 0; i < 4; i++) {
          turned(ivory, -2.8 + i * 0.15, counter, [[0.045, 1.075], [0.063, 1.32], [0, 1.32]]);
          block('#c39566', -2.21 + i * 0.15, counter, 0.13, 0.21, 1.075, 1.44 - i * 0.027);
          block('#805636', -2.21 + i * 0.15, counter + 0.11, 0.09, 0.01, 1.23, 1.26);
        }
        block(black, 1.21, counter, 0.24, 0.25, 1.075, 1.46);
        block('#2e3435', 1.21, counter, 0.65, 0.1, 1.26, 1.62);
        block('#447070', 1.21, counter + 0.06, 0.58, 0.02, 1.3, 1.58, 'glow');
        block(black, 1.71, counter + 0.32, 0.19, 0.24, 1.075, 1.19);
        block('#80c3a9', 1.71, counter + 0.446, 0.15, 0.02, 1.13, 1.17, 'glow');
        for (const s of both) {
          const u = 2.97 + s * 0.26;
          block(black, u, 0.67, 0.51, 0.5, 1.02, 1.26);
          block(s > 0 ? '#ffac33' : '#8c3922', u, 0.67, 0.48, 0.46, 1.26, 1.79, 'gloss');
          block(steel, u, 0.67, 0.5, 0.5, 1.79, 1.86);
          block(black, u, 0.94, 0.09, 0.16, 1.2, 1.36);
        }
        const [x, z] = at(1.21, counter - 0.85);
        staff.push([x, FLOOR, z, a, 1]);
        return;
      } else if (p.gate === '12' && /^(drafts|deli|sushi)$/.test(design)) {
        // One timber arcade ties together the three individual market counters.
        block('#6b4935', 0, d + 0.16, w + 0.26, 0.44, 2.79, 4.12);
        row(w, Math.round(w / 0.32), (u, i, pitch) => {
          block(['#674331', '#895f43', '#80593c'][i % 3], u, d + 0.4, pitch - 0.012, 0.06, 2.8, 4.1);
        });
        block(black, 0, d + 0.52, w + 0.26, 0.96, 2.71, 2.83);
        for (const s of both) block(warm, s * 1.55, d + 0.86, 1.55, 0.05, 2.685, 2.72, 'glow');
        label(p, () => at(0, d + 0.8), a, n, 2.72, FLOOR + 2.07);
        if (design === 'deli') {
          const sign = kit.art('city-market', 650, 68, (g, w, h) => {
            g.fillStyle = '#251d18'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#ffb12b'; g.shadowBlur = 7; g.shadowColor = '#ff8300';
            g.font = 'bold italic 60px Georgia'; g.fillText('Austin', 16, 52, 184);
            g.fillStyle = ivory; g.shadowColor = '#f7ffff'; g.font = 'bold 45px Arial';
            g.fillText('C I T Y   M A R K E T', 225, 50, 404);
          });
          face(cells[sign], 0, d + 0.46, 2.95, 8.92, 0.99, 'sign');
        }
      } else {
        const y = 3.4 - signW * 0.1114;
        block(/diamonds|drafts|blues|diner/.test(design) ? '#ea4635' : frame, 0, d + 0.24, signW + 0.22, 0.13, y - 0.1, 6.9 - y);
        label(p, () => at(0, d + 0.33), a, n, signW, FLOOR + y);
      }

      function cabinet(u, v, width, height, kind, variant, trim) {
        const base = 0.16, front = v + 0.21;
        block(trim, u, v, width, 0.4, 0.04, height);
        const rows = /shirts|jerseys/.test(kind) ? 2 : /books|news/.test(kind) ? 4 : 3;
        // Only use the bottom rows on a waist-high display. Keep products
        // at the same scale as their counterparts on a tall wall cabinet.
        const count = height < 1.1 ? Math.ceil(rows / 2) : rows;
        const [left, bottom, right, top] = stock(kind, variant);
        const uv = [left, bottom, right, bottom + (top - bottom) * count / rows];
        row(width - 0.11, Math.ceil(width / (height < 1.1 ? 2.2 : 3.6)), (off, i, pitch) => {
          face(uv, u + off, front, base, pitch, height - base - 0.1);
        });
        for (const s of both) block(trim, u + s * (width / 2 - 0.03), front, 0.06, 0.13, base, height);
        for (let i = 0; i < count; i++) {
          const y = base + i * (height - base - 0.1) / count;
          block(trim, u, front + 0.025, width, 0.12, y - 0.04, y);
        }
        block(light ? ivory : warm, u, front + 0.02, width - 0.13, 0.08, height - 0.11, height - 0.075, 'glow');
      }
      if (retail) {
        if (design === 'truss' || design === 'mercantile') {
          for (const s of both) {
            const u = s * span * 0.38;
            glass(u, d, span * 0.24, 0.49, 2.77);
            block(frame, u, d, span * 0.24, 0.12, 0.02, 0.49);
            block(frame, s * span * 0.26, d, 0.17, 0.17, 0.02, 4.06);
            block(frame, u, d, span * 0.24, 0.13, 2.47, 2.56);
            for (const end of both) rod(frame, [u + end * span * 0.09, d + 0.08, 0.5], [u - end * span * 0.09, d + 0.08, 2.46], 0.034);
          }
        }
        if (design === 'duty') circle(accent, 0, 0.74, 1.87, 0.49, 'glow');
        if (design === 'lattice') {
          // Neck pillows hang on the right, inside the existing solid shelf zone.
          const u = span / 2 - 0.94, v = d - 0.41;
          block(black, u, v, 1.61, 0.15, 0.06, 1.97);
          for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
            const x = u + (i - 1.5) * 0.39, y = 0.44 + j * 0.42;
            const c = ['#56ac91', '#db567b', '#6276c2', '#b9cd55'][(i + 3 * j) % 4];
            const arc = t => [x + Math.sin(t) * 0.12, v + 0.15, y + Math.cos(t) * 0.14];
            for (let k = -3; k < 3; k++) rod(c, arc(k * 0.8), arc((k + 1) * 0.8), 0.064, 'plain');
          }
        }
        const trim = /gold|lattice|jetset/.test(design) ? brass : /duty|truss|headsets/.test(design) ? ivory : frame;
        const sections = Math.max(3, Math.round(span / 2.4));
        const secondary = { springs: 'pantry', mercantile: 'books', press: 'drinks', lattice: 'shirts', market: 'drinks', stripes: 'books', duty: 'beauty' };
        row(span, sections, (u, i, pitch) => cabinet(u, 0.4, pitch - 0.04, 2.63, i % 2 && secondary[design] || type, i % 2, trim));
        for (const s of both) {
          const width = (span - p.aisle) / 2 - 0.32, u = s * (p.aisle + width) / 2;
          const v = d - 1.27, fine = /jewelry|perfume|tech/.test(type);
          cabinet(u, v, width, 0.97, type, s > 0 ? 1 : 0, trim);
          block(trim, u, v, width + 0.07, 0.85, 0.97, 1.04, 'gloss');
          block(accent, u, v, width - 0.1, 0.21, 1.04, 1.19);
          if (fine) {
            glass(u, v + 0.4, width, 1.04, 1.51);
            block(ivory, u, v, width, 0.8, 1.5, 1.53, 'glow');
            for (const end of both) block(trim, u + end * width * 0.49, v + 0.39, 0.03, 0.03, 1.04, 1.51);
          }
          row(width * 0.91, Math.ceil(width / 0.32), (off, i, pitch) => {
            const c = palette[(i + (s > 0 ? 3 : 0)) % 8], h = 1.22 + (i % 3) * 0.055;
            if (type === 'shirts' || type === 'jerseys') {
              for (let k = 0; k < 3; k++) block(k === 1 ? ivory : c, u + off, v + 0.23, pitch * 0.9, 0.31, 1.04 + k * 0.05, 1.09 + k * 0.05);
            } else if (fine) {
              turned(type === 'jewelry' ? black : c, u + off, v + 0.23, [[0.07, 1.04], [0.065, h], [0.028, h + 0.02], [0.028, h + 0.08]]);
              block(brass, u + off, v + 0.29, 0.06, 0.02, 1.14, 1.17);
            } else {
              block(c, u + off, v + 0.19, pitch * 0.84, 0.13, 1.04, h + 0.1);
              block(ivory, u + off, v + 0.26, pitch * 0.62, 0.01, h, h + 0.04);
            }
          });
          // Shelves face the visitor as they walk down the aisle.
          const inner = s * (p.aisle / 2 + 0.04), side = [-s * n[1], s * n[0]];
          const length = d - 2.38;
          block(trim, inner + s * 0.22, 0.84 + length / 2, 0.4, length, 0.03, 1.57);
          show('board', stock(type, 1), ...point(inner, 0.84 + length / 2, 0.16), ...side, length - 0.08, 1.35);
        }
        return;
      }
      if (design === 'spa') {
        for (const s of both) {
          const u = s * 1.55;
          block('#4d889c', u, 0.24, 2.65, 0.12, 0.2, 2.75);
          block(steel, u, 2.4, 0.5, 1.1, 0.04, 0.45);
          block('#df713b', u, 2.4, 1.05, 1.22, 0.45, 0.68);
          block(black, u, 1.93, 0.97, 0.38, 0.68, 1.49);
          block(black, u, 1.94, 0.61, 0.37, 1.49, 1.74);
          for (const e of both) block(black, u + e * 0.5, 2.4, 0.15, 1.2, 0.56, 0.91);
        }
        return;
      }

      // Backbar or prep line. Keep a clear working space between it and the till.
      const front = d - (bar || design === 'diner' || design === 'ribbed' ? 1.32 : 0.63);
      const width = span - 0.46, counter = front - 0.41;
      if (bar) {
        row(span, Math.ceil(span / 2.65), (u, i, pitch) => cabinet(u, 0.42, pitch - 0.08, 2.58, type, i % 2, wine ? brass : black));
        if (!wine) {
          const wide = design === 'flights' ? 4.2 : 2.3;
          block(black, 0, 0.82, wide + 0.13, 0.14, 1.52, 2.68);
          face(screen(design === 'flights'), 0, 0.91, 1.58, wide, 1.04, 'sign');
          rod(steel, [-0.41, counter, 1.46], [0.41, counter, 1.46], 0.065);
          for (const s of both) rod(steel, [s * 0.34, counter, 1.04], [s * 0.34, counter, 1.46], 0.055);
          row(0.7, 6, (u, i) => rod(i % 2 ? accent : ivory, [u, counter, 1.4], [u, counter + 0.06, 1.64], 0.036));
        } else {
          const u = -width * 0.39;
          turned('#90562f', u, front + 0.48, [[0.3, 0.02], [0.38, 0.51], [0.3, 0.96], [0, 0.96]]);
          for (const y of [0.16, 0.77]) turned(black, u, front + 0.48, [[0.35, y], [0.35, y + 0.045]]);
          row(1.55, 7, (off, i) => turned(i % 2 ? '#3b512d' : '#612731', off, counter, [[0.065, 1.07], [0.065, 1.32], [0.03, 1.37], [0.03, 1.47]]));
        }
      } else {
        const mw = design === 'greens' ? span * 0.84 : design === 'checks' ? 2.65 : Math.min(3.25, span * 0.44);
        block(steel, 0, 0.45, span, 0.53, 0.1, 1.01, 'panel');
        block(black, 0, 0.47, span, 0.65, 1.01, 1.08);
        if (design !== 'trailer') {
          const menuDepth = /greens|checks/.test(design) ? 1.12 : 0.26;
          block(black, 0, menuDepth, mw + 0.12, 0.16, 1.59, 2.74);
          face(menu(p), 0, menuDepth + 0.1, 1.65, mw, 1.03, 'sign');
        }
        const end = span * 0.363;
        cabinet(-end, 0.41, span * 0.22, 2.55, design === 'beans' ? 'books' : 'drinks', 0, design === 'greens' ? accent : black);
        if (/pizza|burgers|barbecue|sandwiches|tacos/.test(type)) {
          const oven = type === 'pizza', size = span * 0.22;
          block(steel, end, 0.5, size, 0.64, 1.09, 1.93, 'gloss');
          for (const y of [1.2, 1.61]) {
            block(black, end, 0.835, size * 0.89, 0.06, y, y + 0.22);
            block(oven ? '#ff922b' : steel, end, 0.875, size * 0.79, 0.025, y + 0.05, y + 0.09, oven ? 'glow' : 'gloss');
          }
          block(steel, end, 0.47, size * 0.7, 0.41, 2.25, 2.9, 'panel');
          block(steel, end, 0.55, size + 0.13, 0.8, 2.09, 2.33, 'gloss');
        } else cabinet(end, 0.43, span * 0.22, 2.55, type === 'espresso' ? 'pantry' : 'drinks', 1, frame);
      }
      block(black, 0, counter, width, 0.68, 0.02, 0.98);
      const tiled = /diamonds|checks|timber|smoke|trailer/.test(design);
      const finish = wood || bar ? 'wood' : /subway|bistro|peach|lime|stripesPizza/.test(design) ? 'ceil' : 'gloss';
      const base = design === 'scoops' ? '#9dcfdc' : /chicken|citrus|lime/.test(design) ? accent : /hops|lounge|ribbed/.test(design) ? '#464954' : ivory;
      block(base, 0, counter, width, 0.76, 0.13, 0.99, finish);
      if (tiled) repeat(design, width, front, 0.14, 0.84);
      block(accent, 0, front + 0.01, width, 0.05, 0.12, 0.17, 'gloss');
      block(warm, 0, front + 0.01, width, 0.05, 0.94, 0.98, 'glow');
      block(design === 'scoops' ? ivory : black, 0, counter, width + 0.13, 0.94, 0.99, 1.07, 'gloss');
      if (design === 'brick' || design === 'roaster') {
        // Low snack bays built into the front, within the counter overhang.
        const juice = design === 'brick', bays = juice ? 1 : 3;
        block(juice ? '#dca574' : '#373738', 0, front, width, 0.05, 0.18, 0.94, juice ? 'wood' : 'panel');
        for (let i = 0; i < bays; i++) {
          const u = juice ? -0.5 : -width / 2 + 1.18 + 2.26 * i;
          block(black, u, front + 0.03, 1.94, 0.04, 0.21, 0.91);
          face(stock(i === 1 ? 'drinks' : 'pantry'), u, front + 0.055, 0.24, 1.86, 0.64);
          for (const y of [0.44, 0.66]) block(steel, u, front + 0.06, 1.88, 0.02, y, y + 0.017);
        }
      }
      if (design === 'citrus') {
        block(ivory, 0, front + 0.03, width, 0.06, 0.18, 0.94, 'wood');
        face(cells['s' + p.name], 0, front + 0.07, 0.23, 2.93, 0.65, 'sign');
        block(black, -width * 0.39, counter, 0.75, 0.54, 1.07, 2.9, 'gloss');
        face(stock('drinks'), -width * 0.39, counter + 0.28, 1.21, 0.67, 1.31);
      }
      if (design === 'diamonds') {
        for (const y of [0.12, 0.93]) block(black, 0, front + 0.045, width, 0.09, y, y + 0.07);
        for (let i = -2; i <= 2; i++) block(black, i * width / 4, front + 0.05, 0.09, 0.08, 0.13, 0.99);
      }
      if (design === 'stripesPizza') for (const y of [0.68, 0.76]) block(y < 0.7 ? black : accent, 0, front, width, 0.05, y, y + 0.065);
      if (design === 'trailer') {
        for (const s of both) {
          const u = s * (width / 2 - 0.33);
          block(steel, u, counter, 0.68, 0.8, 1.07, 2.86);
          const [left, bottom, right, top] = motif('trailer');
          for (let j = 0; j < 3; j++) face([left, bottom, left + (right - left) * 0.42, top], u, front + 0.01, 1.08 + j * 0.59, 0.66, 0.59);
          for (const [r, v, c] of [[0.42, 0.08, black], [0.24, 0.12, steel], [0.1, 0.14, accent]]) {
            circle(c, u, front + v, 0.44, r, 'plain');
          }
        }
        // Two propped-up hatches flank the truck's central menu board.
        for (const s of both) {
          const u = s * width * 0.26;
          block(steel, u, front + 0.37, width * 0.41, 1.07, 2.61, 2.72);
          rod(black, [s * width * 0.44, front + 0.06, 1.86], [s * width * 0.44, front + 0.86, 2.61], 0.022);
        }
        block(steel, 0, front, 0.87, 0.16, 1.06, 2.89);
        face(motif('trailer'), 0, front + 0.09, 1.08, 0.86, 1.76);
        face(menu(p), 0, front + 0.1, 1.36, 0.76, 1.25, 'sign');
      }
      if (design === 'round') {
        const pickup = kit.art('coffee-pickup', 240, 80, (g, w, h) => {
          g.fillStyle = '#b72a1d'; g.fillRect(0, 0, w, h);
          g.fillStyle = ivory; g.font = 'bold 31px Arial'; g.textAlign = 'center';
          g.fillText('PICK UP HERE', w / 2, 51, w - 16);
        });
        const u = -span * 0.31;
        for (const s of both) rod(black, [u + s * 0.58, d - 0.14, 2.51], [u + s * 0.58, d - 0.14, 2.92], 0.014);
        block(ground, u, d - 0.14, 1.55, 0.08, 2.15, 2.55);
        face(cells[pickup], u, d - 0.09, 2.16, 1.53, 0.38, 'sign');
        face(stock('drinks'), 0.7, front + 0.05, 0.2, 2.9, 0.72);
        block(black, 0.7, front + 0.06, 2.93, 0.04, 0.54, 0.58);
      }
      if (front < d - 1) row(width - 0.5, Math.floor(width / 1.08), (u, i) => {
        if (wine && i === 0) return;
        const v = front + 0.64;
        turned(steel, u, v, [[0.22, 0.025], [0.22, 0.06], [0.045, 0.09], [0.045, 0.72]]);
        turned(design === 'lounge' ? ivory : accent, u, v, [[0.24, 0.72], [0.24, 0.81], [0, 0.81]]);
        block(design === 'lounge' ? ivory : accent, u, v + 0.2, 0.41, 0.07, 0.76, 1.04);
      });
      const till = -width * 0.235;
      block(black, till, counter, 0.13, 0.2, 1.07, 1.32);
      block(black, till, counter, 0.45, 0.09, 1.24, 1.54);
      block('#a1ccd4', till, counter + 0.05, 0.37, 0.025, 1.28, 1.5, 'glow');
      const [x, z] = at(till, counter - 0.82);
      staff.push([x, FLOOR, z, a, 1]);
      if (bar) return;

      if (type === 'espresso' || design === 'bistro') {
        const u = -width * 0.39;
        block(steel, u, counter, 0.82, 0.56, 1.07, 1.53, 'gloss');
        block(black, u, counter + 0.28, 0.8, 0.03, 1.15, 1.32);
        row(0.68, 5, (off, i) => turned(ivory, u + off, counter, [[0.04, 1.53], [0.06, 1.68 + i % 3 * 0.045]]));
      }
      // Two-level pastry case, cold well or sushi counter.
      const cw = width * (design === 'trailer' ? 0.32 : 0.51), mid = width * 0.175;
      const low = /icecream|salad|juice|yogurt|sushi/.test(type), top = low ? 1.45 : 1.65;
      glass(mid, front, cw, 1.07, top);
      for (const s of both) block(steel, mid + s * cw / 2, front, 0.04, 0.04, 1.07, top);
      block(steel, mid, counter + 0.08, cw, 0.69, top, top + 0.045, 'gloss');
      block(warm, mid, front, cw, 0.04, top - 0.032, top, 'glow');
      for (const y of low ? [1.08] : [1.08, 1.34]) {
        block(steel, mid, counter + 0.12, cw, 0.52, y, y + 0.025);
        row(cw * 0.97, Math.ceil(cw / 0.41), (u, i, pitch) => {
          const c = low ? ['#e8b344', '#9bb559', '#ef936c', '#ffdfb1', '#e57481'][i % 5] : i % 2 ? '#bd6a2f' : '#edb569';
          if (type === 'pizza') {
            const r = pitch * 0.46;
            turned('#bb672e', mid + u, counter + 0.19, [[r, y + 0.03], [r, y + 0.09], [r * 0.86, y + 0.115], [0, y + 0.11]]);
            for (const s of both) block(i % 2 ? '#a32d18' : '#f2b44c', mid + u + s * r * 0.4, counter + 0.28, 0.06, 0.07, y + 0.11, y + 0.136);
            return;
          }
          if (/icecream|juice|yogurt/.test(type)) {
            const r = pitch * 0.42;
            turned(steel, mid + u, counter + 0.19, [[r * 0.78, y + 0.03], [r, y + 0.15]]);
            turned(c, mid + u, counter + 0.19, [[r, y + 0.15], [r * 0.7, y + 0.21], [0, y + 0.23]]);
            return;
          }
          block(low ? ivory : '#5b3622', mid + u, counter + 0.18, pitch * 0.92, 0.36, y + 0.03, y + 0.09);
          block(c, mid + u, counter + 0.18, pitch * 0.83, 0.33, y + 0.09, y + 0.16);
        });
      }
    }
    return { build, stock, screen };
  };
})();

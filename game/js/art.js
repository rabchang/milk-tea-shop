(function () {
  'use strict';

  const INK = '#2a2118';
  const TEA_COLORS = {
    four: '#a8c98c', jasmine: '#cfe0a3', dahongpao: '#b5744b', duck: '#d9b86c',
    ceylon: '#c98a5b', tieguanyin: '#b9cf8f', matcha: '#8fbf6a'
  };
  const MILK_COLORS = {
    fresh: '#f4e4ce', thick: '#f7e9d4', coconut: '#f6f2e6', oat: '#e8dcc2',
    cheese: '#fdf2d2', milkfoam: '#fff6e3', cream: '#fffaf0'
  };
  const FOAM_COLORS = { cheese: '#fdf2d2', milkfoam: '#fff6e3', cream: '#fffaf0' };
  const FRUIT_COLORS = {
    grape: '#9a7fd1', strawberry: '#ef7d9a', mango: '#f2b441', orange: '#f08a3c',
    grapefruit: '#f07a6a', lemon: '#f4d35e', greengrape: '#a8d16a', peachfruit: '#f4a98a'
  };
  const TOPPING_COLORS = {
    blackpearl: '#4a2f22', boba: '#5a3a2a', coconutjelly: '#f2efe3', grassjelly: '#3f3a35',
    taro: '#b9a2d9', mochi: '#f6e8d8', pudding: '#f2c94c', redbean: '#8e3b3b',
    barley: '#c9b98a', agar: '#e8f2ee', popping: '#f28b4b', icecream: '#fff4e0'
  };
  const SYRUP_COLORS = {
    brownsugar: '#7a4a2a', osmanthus: '#e9c15c', caramel: '#b5763a', peach: '#f2a0a0',
    vanilla: '#f0e3c0', cocoa: '#6b4630', fermented: '#efe0c8'
  };
  const BOBA_COLOR = '#4a2f22';
  let seq = 0;

  function avatar(a) {
    a = a || {};
    const bg = a.bg || '#dff3ee';
    const shirt = a.shirt || '#5bc6b4';
    const hair = a.hair || '#4a3226';
    const skin = a.skin || '#f6c6a8';
    const style = a.style || 'bob';
    let back = '', front = '', acc = '';
    if (style === 'bob') {
      back = `<path d="M24 44c0-20 12-30 26-30s26 10 26 30v18H24Z" fill="${hair}" stroke="${INK}" stroke-width="3"/>`;
      front = `<path d="M29 40c3-15 12-21 21-21 9 0 18 6 21 21-7-7-13-9-21-9s-14 2-21 9Z" fill="${hair}" stroke="${INK}" stroke-width="3"/>`;
    } else if (style === 'short') {
      front = `<path d="M28 40c2-16 11-23 22-23 11 0 20 7 22 23-6-8-13-10-22-10s-16 2-22 10Z" fill="${hair}" stroke="${INK}" stroke-width="3"/>`;
    } else {
      back = `<circle cx="72" cy="21" r="11" fill="${hair}" stroke="${INK}" stroke-width="3"/>`;
      front = `<path d="M29 40c1-16 10-23 21-23s20 7 21 23c-6-8-13-10-21-10s-15 2-21 10Z" fill="${hair}" stroke="${INK}" stroke-width="3"/>`;
    }
    if (a.accessory === 'glasses') {
      acc = `<g fill="none" stroke="${INK}" stroke-width="2"><circle cx="42" cy="46" r="7"/><circle cx="58" cy="46" r="7"/><path d="M49 46h2M35 45l-5-2M65 45l5-2"/></g>`;
    } else if (a.accessory === 'clip') {
      acc = `<g transform="translate(66 30) rotate(12)"><path d="M0-5 1.5-1 5.5-.5 2.5 2 3.5 6 0 3.5-3.5 6-2.5 2-5.5-.5-1.5-1Z" fill="#f2b441" stroke="${INK}" stroke-width="1.2"/></g>`;
    } else if (a.accessory === 'earring') {
      acc = `<circle cx="29" cy="54" r="3" fill="#f2b441" stroke="${INK}" stroke-width="1.5"/>`;
    }
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="100" height="100" fill="${bg}"/>
      ${back}
      <path d="M12 100c2-23 16-29 38-29s36 6 38 29Z" fill="${shirt}" stroke="${INK}" stroke-width="3"/>
      <circle cx="50" cy="44" r="22" fill="${skin}" stroke="${INK}" stroke-width="3"/>
      ${front}
      <circle cx="42" cy="46" r="2.6" fill="${INK}"/>
      <circle cx="58" cy="46" r="2.6" fill="${INK}"/>
      <path d="M45 53q5 4 10 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="35" cy="52" r="4" fill="#ef7d9a" opacity=".38"/>
      <circle cx="65" cy="52" r="4" fill="#ef7d9a" opacity=".38"/>
      ${acc}
    </svg>`;
  }

  function cup(build, size) {
    build = build || {};
    const large = build.size !== '中杯';
    const topY = 35;
    const bottomY = large ? 119 : 106;
    const left = large ? 22 : 25;
    const right = large ? 68 : 65;
    const bottomLeft = large ? 27 : 29;
    const bottomRight = large ? 63 : 61;
    const cupPath = `M${left} ${topY} H${right} L${bottomRight} ${bottomY - 5} Q${bottomRight} ${bottomY} ${bottomRight - 4} ${bottomY} H${bottomLeft + 4} Q${bottomLeft} ${bottomY} ${bottomLeft} ${bottomY - 5} Z`;
    const tea = build.tea ? (TEA_COLORS[build.tea] || '#c9a06d') : null;
    const foamId = build.foam || (build.milk && FOAM_COLORS[build.milk] ? build.milk : null);
    const milkId = build.milk && !FOAM_COLORS[build.milk] ? build.milk : null;
    const milk = milkId ? (MILK_COLORS[milkId] || '#f4e4ce') : null;
    const foam = foamId ? (FOAM_COLORS[foamId] || '#fdf2d2') : null;
    const fruit = build.fruit && build.fruit !== 'none'
      ? (FRUIT_COLORS[build.fruit] || '#ef7d9a')
      : null;
    const toppingList = Array.isArray(build.toppings) && build.toppings.length
      ? build.toppings.filter(Boolean)
      : (build.topping ? [build.topping] : []);
    const hasBoba = toppingList.includes('boba') || toppingList.includes('blackpearl') || build.topping === 'boba';
    const syrups = Array.isArray(build.syrup) ? build.syrup.filter(Boolean) : (build.syrup ? [build.syrup] : []);
    const syrupColor = syrups.length ? (SYRUP_COLORS[syrups[0]] || '#e9c15c') : null;
    const uid = 'cp' + (++seq);

    let layers = '';
    if (!tea && !milk && !foam) {
      layers = `<path d="${cupPath}" fill="#fbf3e6" opacity=".75"/>`;
    } else {
      const liquid = tea || milk || '#f4e4ce';
      layers = `<path d="${cupPath}" fill="${liquid}"/>`;
      if (milk) {
        layers += `<path d="M${left + 1} ${topY + 10} H${right - 1} V${topY + 24} Q${(left + right) / 2} ${topY + 31} ${left + 1} ${topY + 24} Z" fill="${milk}" opacity=".72"/>`;
      }
      if (syrupColor) {
        layers += `<path d="${cupPath}" fill="${syrupColor}" opacity=".18"/>`;
      }
      if (foam) {
        const foamY = topY + (foamId === 'cheese' ? 18 : 13);
        layers += `<path d="M${left + 1} ${topY + 1} H${right - 1} V${foamY} Q${(left + right) / 2} ${foamY + 10} ${left + 1} ${foamY} Z" fill="${foam}" opacity=".98"/>`;
      }
    }

    let fruitArt = '';
    if (fruit) {
      if (fruit === FRUIT_COLORS.grape || fruit === FRUIT_COLORS.greengrape) {
        fruitArt = `<g fill="${fruit}" stroke="${INK}" stroke-width="1.2">
          <circle cx="36" cy="85" r="4.6"/><circle cx="47" cy="90" r="4.6"/><circle cx="54" cy="81" r="4.2"/>
          <circle cx="41" cy="97" r="3.8"/><circle cx="51" cy="101" r="3.8"/>
        </g>`;
      } else if (fruit === FRUIT_COLORS.strawberry) {
        fruitArt = `<g fill="${fruit}" stroke="${INK}" stroke-width="1.4">
          <path d="M35 88c0-6 5-9 9-7 4-2 9 1 9 7 0 7-8 12-9 12s-9-5-9-12Z"/>
          <path d="M41 82l1-5 4 4Z" fill="#7fae6f"/>
          <circle cx="42" cy="91" r="1.2" fill="#fff6e7"/><circle cx="48" cy="94" r="1.2" fill="#fff6e7"/>
        </g>`;
      } else {
        fruitArt = `<g fill="${fruit}" stroke="${INK}" stroke-width="1.2" opacity=".95">
          <path d="M34 86q9-10 18 0-2 14-9 17-7-3-9-17Z"/>
          <path d="M43 77q5 4 10 0" fill="none" stroke="#7fae6f" stroke-width="2"/>
        </g>`;
      }
    }

    let boba = '';
    if (toppingList.length) {
      boba = toppingList.map((id, ti) => {
        const c = TOPPING_COLORS[id] || '#4a2f22';
        if (id === 'boba' || id === 'blackpearl') {
          return `<g fill="${c}">${[0,1,2,3,4,5,6].map(i => `<circle cx="${31 + (i % 4) * 6}" cy="${bottomY - 13 - Math.floor(i / 4) * 7}" r="${3.1 + (i % 2) * .3}"/>`).join('')}</g>`;
        }
        const y = bottomY - 15 - (ti % 2) * 8;
        if (id === 'coconutjelly' || id === 'agar') {
          return `<rect x="${31 + (ti % 3) * 9}" y="${y}" width="8" height="6" rx="2" fill="${c}" stroke="${INK}" stroke-width="1.2" opacity=".9"/>`;
        }
        return `<g fill="${c}" stroke="${INK}" stroke-width="1.1"><circle cx="${35 + (ti % 3) * 9}" cy="${y}" r="4"/><circle cx="${43 + (ti % 2) * 8}" cy="${y + 6}" r="3.3"/></g>`;
      }).join('');
    }

    const strawColor = build.fruit === 'strawberry' ? '#ef7d9a' : build.tea === 'dahongpao' ? '#a9663f' : '#f2b441';
    const label = (tea || milk || foam)
      ? `<g><circle cx="${right - 3}" cy="${topY + 27}" r="8" fill="#f2b441" stroke="${INK}" stroke-width="2"/><path d="M${right - 3} ${topY + 22}l1.7 4 4.3.3-3.3 2.5 1 4.2-3.7-2.3-3.7 2.3 1-4.2-3.3-2.5 4.3-.3Z" fill="${INK}"/></g>`
      : '';
    const highlight = `<path d="M${left + 5} ${topY + 16}c4 18 1 35 3 55" fill="none" stroke="#fff" stroke-width="4" opacity=".18" stroke-linecap="round"/>`;

    return `<svg viewBox="0 0 90 132" width="${size || 104}" height="${Math.round((size || 104) * 132 / 90)}" class="cup-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <ellipse cx="45" cy="${bottomY + 3}" rx="${large ? 24 : 20}" ry="4" fill="${INK}" opacity=".1"/>
      <path d="M48 33 62 4" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>
      <path d="M48 33 62 4" stroke="${strawColor}" stroke-width="4" stroke-linecap="round"/>
      <path d="${cupPath}" fill="#fffaf0" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      <clipPath id="${uid}"><path d="${cupPath}"/></clipPath>
      <g clip-path="url(#${uid})">
        ${layers}
        ${highlight}
        ${fruitArt}
        ${boba}
      </g>
      <path d="M${left - 3} ${topY + 1}c0-12 10-20 27-20s27 8 27 20Z" fill="#fffaf0" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      <rect x="${left - 7}" y="${topY - 6}" width="${right - left + 14}" height="11" rx="5.5" fill="#fffaf0" stroke="${INK}" stroke-width="3"/>
      ${label}
    </svg>`;
  }

  window.MTArt = { avatar, cup };
})();

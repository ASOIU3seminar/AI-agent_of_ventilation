// Расчет спецификации и сметы ОВиК по скоростям потока (v1 = 4.5 м/с, v2 = 2.5 м/с)
// С обязательным отделением противодымных систем ПД от общеобменных П1
export function buildHvacEstimate(rooms) {
  if (!rooms || rooms.length === 0) {
    return {
      systems: [],
      items: [],
      equipCost: 0,
      matCost: 0,
      installCost: 0,
      pnrCost: 0,
      grandTotal: 0
    };
  }
  const steadyRooms = rooms.filter(r => !r.isSmokeProtection);
  const smokeRooms = rooms.filter(r => r.isSmokeProtection);

  const isParking = (r) => r.categoryId === 'parking';
  const isDes = (r) => r.systemTag?.includes('ДЭС');
  const isBattery = (r) => r.systemTag?.includes('АКБ');

  const inflowGeneral = Math.round(
    steadyRooms
      .filter(r => !isParking(r) && !isDes(r) && !isBattery(r))
      .reduce((s, r) => s + r.requiredSupplyAir, 0) * 1.10
  );
  const inflowParking = Math.round(
    steadyRooms
      .filter(r => isParking(r))
      .reduce((s, r) => s + r.requiredSupplyAir, 0) * 1.10
  );
  const exhaustGeneral = Math.round(
    steadyRooms
      .filter(r => !isParking(r) && !isDes(r) && !isBattery(r) && r.systemTag !== 'В-СУ' && r.systemTag !== 'В-Мусор' && !r.systemTag?.includes('В-Кухня'))
      .reduce((s, r) => s + r.requiredExhaustAir, 0) * 1.10
  );
  const exhaustSanitary = Math.round(
    steadyRooms
      .filter(r => r.systemTag === 'В-СУ')
      .reduce((s, r) => s + r.requiredExhaustAir, 0) * 1.10
  );
  const exhaustKitchen = Math.round(
    steadyRooms
      .filter(r => r.systemTag?.includes('В-Кухня'))
      .reduce((s, r) => s + r.requiredExhaustAir, 0) * 1.10
  );
  const exhaustWaste = Math.round(
    steadyRooms
      .filter(r => r.systemTag === 'В-Мусор')
      .reduce((s, r) => s + r.requiredExhaustAir, 0) * 1.10
  );
  const exhaustParking = Math.round(
    steadyRooms
      .filter(r => isParking(r))
      .reduce((s, r) => s + r.requiredExhaustAir, 0) * 1.10
  );
  const smokeSupply = Math.round(
    smokeRooms.reduce((s, r) => s + r.requiredSupplyAir, 0) * 1.10
  );

  const systems = [];
  const pushSys = (code, type, count, flow, isSmoke = false) => {
    if (flow <= 0 || count <= 0) return;
    const vMain = isSmoke ? 12.0 : 4.5; // для ПД допустима скорость в стволе до 12 м/с
    const fMain = +(flow / (3600 * vMain)).toFixed(3);
    const fBranch = +(flow / Math.max(1, count) / (3600 * (isSmoke ? 8.0 : 2.5))).toFixed(3);
    const ductArea = +(flow * (isSmoke ? 0.035 : 0.095)).toFixed(1);
    const metal = isSmoke
      ? '1.2 мм (огнестойкость EI 30/60, класс П)'
      : (fMain > 0.5 ? '0.9 мм (св. 1000 мм)' : (fMain > 0.1 ? '0.7 мм (250–1000 мм)' : '0.5 мм (до 250 мм)'));
    systems.push({ code, type, count, flow, fMain, fBranch, ductArea, metal, isSmoke });
  };

  pushSys('П1', 'Приточная общеобменная с калорифером и фильтрами (запас +10%)', steadyRooms.filter(r => !isParking(r) && !isDes(r) && !isBattery(r) && r.requiredSupplyAir > 0).length, inflowGeneral);
  pushSys('П2', 'Приточная подземной автостоянки (запас +10%)', steadyRooms.filter(r => isParking(r) && r.requiredSupplyAir > 0).length, inflowParking);
  pushSys('В1', 'Вытяжная общеобменная и тех. зон (запас +10%)', steadyRooms.filter(r => !isParking(r) && !isDes(r) && !isBattery(r) && r.systemTag !== 'В-СУ' && r.systemTag !== 'В-Мусор' && !r.systemTag?.includes('В-Кухня') && r.requiredExhaustAir > 0).length, exhaustGeneral);
  pushSys('В2 (В-СУ)', 'Вытяжная изолированная санузлов и ПУИ (СП 60.13330)', steadyRooms.filter(r => r.systemTag === 'В-СУ').length, exhaustSanitary);
  pushSys('В3', 'Вытяжная подземной автостоянки (запас +10%)', steadyRooms.filter(r => isParking(r) && r.requiredExhaustAir > 0).length, exhaustParking);
  pushSys('В4 (Кухня)', 'Вытяжная изолированная кухни / столовой', steadyRooms.filter(r => r.systemTag?.includes('В-Кухня')).length, exhaustKitchen);
  pushSys('В5 (Мусор)', 'Вытяжная изолированная мусорокамеры (СП 54.13330)', steadyRooms.filter(r => r.systemTag === 'В-Мусор').length, exhaustWaste);
  pushSys('ПД1', 'Противодымный подпор при пожаре (СП 7.13130, без калорифера)', smokeRooms.length, smokeSupply, true);

  const totalDuctArea = +(systems.reduce((s, x) => s + x.ductArea, 0)).toFixed(1);
  const supplyUnits = systems.filter(s => s.code.startsWith('П') && !s.isSmoke).length;
  const smokeUnits = systems.filter(s => s.isSmoke).length;
  const exhaustUnits = systems.filter(s => s.code.startsWith('В')).length;
  const fireCatRooms = rooms.filter(r => r.fireCategory && /^В[1-4]$/i.test(r.fireCategory)).length;
  const ozkCount = Math.max(2, systems.length * 2 + fireCatRooms);
  const roomCount = Math.max(1, rooms.filter(r => r.requiredSupplyAir > 0 || r.requiredExhaustAir > 0).length);

  const baseItems = [];
  if (supplyUnits > 0) {
    baseItems.push({ category: '1. Вентиляционное оборудование', name: 'Приточные установки (П1..Пn) с водяным калорифером, фильтрами и САУ', unit: 'компл.', qty: supplyUnits, price: 420000 });
  }
  if (exhaustUnits > 0) {
    baseItems.push({ category: '1. Вентиляционное оборудование', name: 'Вытяжные радиальные/канальные вентиляторы (В1..Вn, напор 450 Па)', unit: 'компл.', qty: exhaustUnits, price: 165000 });
  }
  if (smokeUnits > 0) {
    baseItems.push({ category: '1. Вентиляционное оборудование', name: 'Вентиляторы противодымного подпора ПД (СП 7.13130, с обратным клапаном)', unit: 'компл.', qty: smokeUnits, price: 195000 });
  }

  baseItems.push(
    { category: '2. Сеть воздуховодов и клапаны', name: 'Воздуховоды из оцинкованной стали класса Н / П (0.5–1.2 мм по СП 60.13330)', unit: 'м²', qty: totalDuctArea, price: 2450 },
    { category: '2. Сеть воздуховодов и клапаны', name: 'Фасонные части (отводы, тройники, переходы) и крепежный профиль (+25%)', unit: 'м²', qty: +(totalDuctArea * 0.25).toFixed(1), price: 2900 },
    { category: '2. Сеть воздуховодов и клапаны', name: 'Клапаны огнезадерживающие (ОЗК EI 60) и дымовые (КД) с электроприводом', unit: 'шт.', qty: ozkCount, price: 18500 },
    { category: '2. Сеть воздуховодов и клапаны', name: 'Дроссель-клапаны регулировочные на ответвлениях (v2 = 2.5 м/с)', unit: 'шт.', qty: roomCount, price: 2200 },
    { category: '3. Воздухораспределители', name: 'Решетки приточно-вытяжные и потолочные диффузоры с КСД', unit: 'шт.', qty: roomCount * 2, price: 3400 }
  );

  const mappedItems = baseItems.map(item => ({ ...item, total: Math.round(item.qty * item.price) }));

  const equipCost = mappedItems.filter(i => i.category.startsWith('1')).reduce((s, i) => s + i.total, 0);
  const matCost = mappedItems.filter(i => !i.category.startsWith('1')).reduce((s, i) => s + i.total, 0);
  const installCost = Math.round((equipCost + matCost) * 0.40);
  const pnrCost = Math.round(installCost * 0.12);

  const items = [
    ...mappedItems,
    { category: '4. Монтаж и ПНР', name: 'Строительно-монтажные работы систем ОВиК (40% от оборудования и сети)', unit: 'усл.', qty: 1, price: installCost, total: installCost },
    { category: '4. Монтаж и ПНР', name: 'Пусконаладочные работы (ПНР) и паспортизация вентсистем (12% от СМР)', unit: 'усл.', qty: 1, price: pnrCost, total: pnrCost }
  ];

  return {
    systems,
    items,
    equipCost,
    matCost,
    installCost,
    pnrCost,
    grandTotal: equipCost + matCost + installCost + pnrCost
  };
}

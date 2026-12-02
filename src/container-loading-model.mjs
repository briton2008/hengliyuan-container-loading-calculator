import { solveLoose } from './vendor/open-cargo-planner/solver/extreme-point.mjs';
import { generateOrientations } from './vendor/open-cargo-planner/domain/orientations.mjs';

// Fleet examples, not a specification for every booked container. Verified 2026-10-27.
export const containerPresets = {
  '20GP': { length: 5900, width: 2352, height: 2395, doorWidth: 2340, doorHeight: 2292, payload: 28130, source: '20-standard' },
  '40GP': { length: 12032, width: 2352, height: 2395, doorWidth: 2340, doorHeight: 2292, payload: 28750, source: '40-standard' },
  '40HC': { length: 12032, width: 2350, height: 2700, doorWidth: 2340, doorHeight: 2597, payload: 28600, source: '40-standard-high-cube' },
};

export const extendedContainerPresets = {
  ...containerPresets,
  '20RF': { length: 5444, width: 2294, height: 2276, doorWidth: 2290, doorHeight: 2264, payload: 27400, source: '20-reefer' },
  '40RH': { length: 11584, width: 2294, height: 2557, doorWidth: 2290, doorHeight: 2500, payload: 29180, source: '40-high-cube-reefer' },
};

export const palletPresets = {
  eur: { id: 'eur', label: 'EUR Pallet (1200×800 mm)', length: 1200, width: 800, height: 144, tare: 25, maxGross: 1500 },
  us: { id: 'us', label: 'US GMA Pallet (1200×1000 mm)', length: 1200, width: 1000, height: 144, tare: 25, maxGross: 1500 },
  asia: { id: 'asia', label: 'Asia Pallet (1100×1100 mm)', length: 1100, width: 1100, height: 144, tare: 22, maxGross: 1500 },
};

export const CONTAINER_PRESETS = [
  {
    id: 'bulk-25kg-carton',
    label: '25 kg Bulk Sweetener Carton',
    labelZh: '25 kg 大货甜味剂出口箱',
    labelJa: '25 kg バルク輸出カートン',
    cargo: { length: '480', width: '380', height: '320', gross: '26.2', net: '25', units: '1' },
    rotation: 'upright',
    stacking: 'stack',
    maxLayers: '6',
    order: '500',
  },
  {
    id: 'retail-454g-master',
    label: '454 g Retail Master Carton (12/ctn)',
    labelZh: '454 g 零售袋外箱（12 袋/箱）',
    labelJa: '454 g 小売マスターカートン（12袋入）',
    cargo: { length: '410', width: '310', height: '270', gross: '6.4', net: '5.448', units: '12' },
    rotation: 'upright',
    stacking: 'stack',
    maxLayers: '',
    order: '1200',
  },
];

export const containerSource = key => {
  const preset = extendedContainerPresets[key] || containerPresets['20GP'];
  return `https://www.hapag-lloyd.com/en/services-information/cargo-fleet/container/${preset.source}.html`;
};

export const newContainerData = () => ({
  type: '20GP',
  mode: 'loose',
  palletType: 'eur',
  palletMaxHeight: '2100',
  container: { ...containerPresets['20GP'] },
  project: '',
  cargo: { length: '', width: '', height: '', gross: '', net: '', units: '' },
  mixedItems: [
    { name: 'SKU A', length: '', width: '', height: '', gross: '', quantity: '', rotation: 'upright' },
    { name: 'SKU B', length: '', width: '', height: '', gross: '', quantity: '', rotation: 'upright' },
  ],
  rotation: '',
  stacking: '',
  maxLayers: '',
  order: '',
  dunnage: '0',
  reserveLength: '0',
  reserveWidth: '0',
  reserveHeight: '0',
});

function summarizeDiagnostics(loadGross, netPayload, packedVolumeMm3, usableVolumeMm3, placements, containerLengthMm) {
  const payloadRatio = netPayload > 0 ? (loadGross / netPayload) * 100 : 0;
  const volumeRatio = usableVolumeMm3 > 0 ? (packedVolumeMm3 / usableVolumeMm3) * 100 : 0;
  const bottleneck = payloadRatio >= 90 && payloadRatio > volumeRatio + 10
    ? 'weight-limited'
    : volumeRatio >= 85 && volumeRatio > payloadRatio + 10
      ? 'volume-limited'
      : 'balanced';
  let cogFrontPct = 50;
  if (placements?.length && containerLengthMm > 0) {
    const avgCenterX = placements.reduce((s, p) => s + p.position[0] + p.dimension[0] / 2, 0) / placements.length;
    cogFrontPct = Number(((avgCenterX / containerLengthMm) * 100).toFixed(1));
  }
  return { payloadRatio, volumeRatio, bottleneck, cogFrontPct };
}

export function calculateContainer(data) {
  const errors = [];
  const number = (value, field, { optional = false, zero = false, whole = false } = {}) => {
    if (value === '' || value === null || value === undefined) { if (!optional) errors.push(field); return null; }
    const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(n) || n < 0 || (!zero && Math.round(n * 10000) < 1) || n > 1e9 || (whole && !Number.isSafeInteger(n)) || Math.abs(n * 10000 - Math.round(n * 10000)) > 1e-5) {
      errors.push(field);
      return null;
    }
    return n;
  };
  const c = data.container || {}, cargo = data.cargo || {};
  const dimensions = ['length', 'width', 'height'].map(k => number(c[k], 'container.' + k));
  const door = [number(c.doorWidth, 'container.doorWidth'), number(c.doorHeight, 'container.doorHeight')];
  const payload = number(c.payload, 'container.payload'), dunnage = number(data.dunnage, 'dunnage', { zero: true });
  const reserve = ['Length', 'Width', 'Height'].map(k => number(data['reserve' + k], 'reserve' + k, { zero: true }));
  const box = ['length', 'width', 'height'].map(k => number(cargo[k], 'cargo.' + k));
  const gross = number(cargo.gross, 'cargo.gross'), net = number(cargo.net, 'cargo.net', { optional: true }), units = number(cargo.units, 'cargo.units', { optional: true, whole: true });
  const order = number(data.order, 'order', { optional: true, whole: true });
  const enteredMaxLayers = number(data.maxLayers, 'maxLayers', { optional: true, whole: true });
  if (enteredMaxLayers !== null && enteredMaxLayers < 1) errors.push('maxLayers');
  const maxLayers = data.stacking === 'floor' ? 1 : enteredMaxLayers;
  if (!['fixed', 'upright', 'any'].includes(data.rotation)) errors.push('rotation');
  if (!['floor', 'stack'].includes(data.stacking)) errors.push('stacking');
  dimensions.forEach((n, i) => { if (n !== null && reserve[i] !== null && reserve[i] >= n) errors.push('reserve' + ['Length', 'Width', 'Height'][i]); });
  if (payload !== null && dunnage !== null && dunnage > payload) errors.push('dunnage');
  if (net !== null && gross !== null && net > gross) errors.push('cargo.net');
  if (errors.length) return { errors: [...new Set(errors)], result: null };

  const usable = dimensions.map((n, i) => n - reserve[i]), [l, w, h] = box;
  const orientations = data.rotation === 'fixed' ? [[l, w, h]] : data.rotation === 'upright' ? [[l, w, h], [w, l, h]] : [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]];
  const fits = orientations.filter(d => d[1] <= door[0] && d[2] <= door[1]);
  let best = { capacity: 0, geometry: 0, cells: [0, 0, 0], d: box };
  // Integer dimensions at 0.0001 mm precision avoid floor undercounts at exact boundaries.
  const floorRatio = (a, b) => Math.floor(Math.round(a * 10000) / Math.round(b * 10000));
  const weightCapacity = Math.floor((Math.round(payload * 10000) - Math.round(dunnage * 10000)) / Math.round(gross * 10000));
  for (const d of fits) {
    const cells = usable.map((n, i) => floorRatio(n, d[i]));
    if (maxLayers !== null) cells[2] = Math.min(cells[2], maxLayers);
    const geometry = cells.reduce((a, b) => a * b, 1);
    if (!Number.isSafeInteger(geometry)) return { errors: ['cargo.length', 'cargo.width', 'cargo.height'], result: null };
    const capacity = Math.min(geometry, weightCapacity);
    if (capacity > best.capacity || (capacity === best.capacity && geometry > best.geometry)) best = { capacity, geometry, cells, d };
  }
  let packed = best.capacity, method = 'grid';
  let placements = Array.from({ length: Math.min(packed, 240) }, (_, i) => ({
    sku: 0,
    position: [i % best.cells[0] * best.d[0], Math.floor(i / (best.cells[0] * best.cells[1])) * best.d[2], Math.floor(i / best.cells[0]) % best.cells[1] * best.d[1]],
    dimension: [best.d[0], best.d[2], best.d[1]],
  }));
  const upper = Math.min(weightCapacity, Math.floor(usable.reduce((a, b) => a * b, 1) / box.reduce((a, b) => a * b, 1)));
  // shortcut: large loads use an exact regular-grid count; bounded heuristic search keeps browsers responsive.
  const optimized = upper > 0 && upper <= 2000 && fits.length > 0;
  if (optimized) {
    const product = {
      id: 'cargo', sku: 'cargo', name: 'cargo', lengthMm: l, widthMm: w, heightMm: h,
      weightG: Math.round(gross * 10000), quantity: upper,
      allowHorizontalRotation: data.rotation !== 'fixed',
      allowSideLoading: data.rotation === 'any',
      allowUpsideDown: false,
      mustStayUpright: data.rotation !== 'any',
      stackable: maxLayers !== 1,
      maxStackLayers: maxLayers ?? undefined,
      palletPolicy: 'forbidden',
      priority: 0,
    };
    product.allowedOrientations = generateOrientations(product).filter(d => d.widthMm <= door[0] && d.heightMm <= door[1]).map(d => d.code);
    const input = {
      id: 'container', mode: 'loose', allocationStrategy: 'MAX_PIECES', products: [product], palletTypes: [],
      containerTypes: [{ id: 'container', code: data.type, name: data.type, innerLengthMm: usable[0], innerWidthMm: usable[1], innerHeightMm: usable[2], doorWidthMm: door[0], doorHeightMm: door[1], maxPayloadG: Math.round(payload * 10000) - Math.round(dunnage * 10000), quantity: 1 }],
      minimumSupportRatio: 1,
    };
    // Both horizontal partitions retain different continuous gaps for rotated cartons.
    for (const horizontalSplit of ['y', 'x']) {
      if (packed >= upper) break;
      const candidate = solveLoose(input, { horizontalSplit });
      if (candidate.placements.length > packed && validateContainerPlacements(candidate.placements, usable, door, product, payload - dunnage)) {
        packed = candidate.placements.length;
        method = 'open-cargo';
        placements = candidate.placements.slice(0, 240).map(p => ({ sku: 0, position: [p.x, p.z, p.y], dimension: [p.orientation.lengthMm, p.orientation.heightMm, p.orientation.widthMm] }));
      }
    }
  }
  const containers = order !== null && packed > 0 ? Math.ceil(order / packed) : null, last = containers === null ? null : (order % packed || packed);
  if (units !== null && !Number.isSafeInteger(units * packed)) return { errors: ['cargo.units'], result: null };
  const cargoVolMm3 = box.reduce((a, b) => a * b, 1);
  const usableVolMm3 = usable.reduce((a, b) => a * b, 1);
  const loadGross = packed * gross;
  const diag = summarizeDiagnostics(loadGross, payload - dunnage, packed * cargoVolMm3, usableVolMm3, placements, usable[0]);

  return {
    errors: [],
    result: {
      ...best, packed, method, optimized, weightCapacity, doorBlocked: !fits.length, containers, last, order, dimensions, usable, door, payload, dunnage, gross, net, units,
      cargoVolume: cargoVolMm3 / 1e9,
      loadGross,
      loadNet: net === null ? null : packed * net,
      totalUnits: units === null ? null : packed * units,
      utilization: (packed * cargoVolMm3 / usableVolMm3) * 100,
      ...diag,
      scene: { bin: [usable[0], usable[2], usable[1]], items: [{ name: 'Cargo', packed }], packed, placements, visualTruncated: packed > 240 },
    },
  };
}

export function calculatePalletizedContainer(data) {
  const baseCheck = calculateContainer({ ...data, stacking: data.stacking || 'stack' });
  if (baseCheck.errors.length) return baseCheck;
  const pallet = palletPresets[data.palletType] || palletPresets.eur;
  const maxPalletH = Math.min(Number(data.palletMaxHeight) || 2100, baseCheck.result.usable[2], baseCheck.result.door[1]);
  const usableHeightOnPallet = Math.max(0, maxPalletH - pallet.height);
  const c = baseCheck.result;
  const [l, w, h] = [Number(data.cargo.length), Number(data.cargo.width), Number(data.cargo.height)];
  const orientations = data.rotation === 'fixed' ? [[l, w, h]] : data.rotation === 'upright' ? [[l, w, h], [w, l, h]] : [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]];
  let bestPallet = { count: 0, perLayer: 0, layers: 0, d: [l, w, h], cells: [0, 0, 0] };
  const maxLayers = data.stacking === 'floor' ? 1 : (Number(data.maxLayers) > 0 ? Number(data.maxLayers) : Infinity);
  for (const d of orientations) {
    const nx = Math.floor(pallet.length / d[0]);
    const ny = Math.floor(pallet.width / d[1]);
    const nz = Math.min(maxLayers, Math.floor(usableHeightOnPallet / d[2]));
    const perLayer = nx * ny;
    const geom = perLayer * nz;
    const byWeight = Math.floor((pallet.maxGross - pallet.tare) / c.gross);
    const count = Math.min(geom, byWeight);
    if (count > bestPallet.count) bestPallet = { count, perLayer, layers: nz, d, cells: [nx, ny, nz] };
  }
  const palletGross = bestPallet.count * c.gross + pallet.tare;
  const loadedPalletHeight = pallet.height + bestPallet.layers * bestPallet.d[2];
  const palletOrientations = [
    [pallet.length, pallet.width],
    [pallet.width, pallet.length],
  ].filter(([, pw]) => pw <= c.door[0]);
  let bestFloor = { pallets: 0, px: 0, py: 0, pl: pallet.length, pw: pallet.width };
  for (const [pl, pw] of palletOrientations) {
    if (loadedPalletHeight > c.usable[2] || loadedPalletHeight > c.door[1]) continue;
    const px = Math.floor(c.usable[0] / pl);
    const py = Math.floor(c.usable[1] / pw);
    const byPayload = palletGross > 0 ? Math.floor((c.payload - c.dunnage) / palletGross) : 0;
    const pallets = Math.min(px * py, byPayload);
    if (pallets > bestFloor.pallets) bestFloor = { pallets, px, py, pl, pw };
  }
  const packed = bestFloor.pallets * bestPallet.count;
  const placements = [];
  for (let pi = 0; pi < bestFloor.pallets && placements.length < 240; pi++) {
    const ox = (pi % bestFloor.px) * bestFloor.pl;
    const oy = Math.floor(pi / bestFloor.px) * bestFloor.pw;
    for (let k = 0; k < bestPallet.count && placements.length < 240; k++) {
      const cx = k % bestPallet.cells[0];
      const cy = Math.floor(k / bestPallet.cells[0]) % bestPallet.cells[1];
      const cz = Math.floor(k / (bestPallet.cells[0] * bestPallet.cells[1]));
      placements.push({
        sku: 0,
        position: [ox + cx * bestPallet.d[0], pallet.height + cz * bestPallet.d[2], oy + cy * bestPallet.d[1]],
        dimension: [bestPallet.d[0], bestPallet.d[2], bestPallet.d[1]],
      });
    }
  }
  const loadGross = bestFloor.pallets * palletGross;
  const cargoVolMm3 = l * w * h;
  const usableVolMm3 = c.usable.reduce((a, b) => a * b, 1);
  const containers = c.order !== null && packed > 0 ? Math.ceil(c.order / packed) : null;
  const last = containers === null ? null : (c.order % packed || packed);
  const diag = summarizeDiagnostics(loadGross, c.payload - c.dunnage, packed * cargoVolMm3, usableVolMm3, placements, c.usable[0]);
  return {
    errors: [],
    result: {
      ...c,
      mode: 'pallet',
      pallet,
      pallets: bestFloor.pallets,
      perPallet: bestPallet.count,
      perLayer: bestPallet.perLayer,
      palletLayers: bestPallet.layers,
      packed,
      method: 'palletized',
      optimized: false,
      containers,
      last,
      loadGross,
      loadNet: c.net === null ? null : packed * c.net,
      totalUnits: c.units === null ? null : packed * c.units,
      utilization: (packed * cargoVolMm3 / usableVolMm3) * 100,
      ...diag,
      scene: { bin: [c.usable[0], c.usable[2], c.usable[1]], items: [{ name: `${pallet.id.toUpperCase()} Pallet`, packed }], packed, placements, visualTruncated: packed > placements.length },
    },
  };
}

export function calculateMixedContainer(data) {
  const c = data.container || {};
  const errors = [];
  const usable = [Number(c.length) - Number(data.reserveLength || 0), Number(c.width) - Number(data.reserveWidth || 0), Number(c.height) - Number(data.reserveHeight || 0)];
  const door = [Number(c.doorWidth), Number(c.doorHeight)];
  const payload = Number(c.payload) - Number(data.dunnage || 0);
  if (usable.some(v => !Number.isFinite(v) || v <= 0) || door.some(v => !Number.isFinite(v) || v <= 0) || !Number.isFinite(payload) || payload <= 0) {
    return { errors: ['container.length'], result: null };
  }
  const rawItems = Array.isArray(data.mixedItems) ? data.mixedItems : [];
  if (rawItems.length < 1 || rawItems.length > 6) return { errors: ['mixedItems'], result: null };
  const products = [];
  let totalReq = 0;
  for (let i = 0; i < rawItems.length; i++) {
    const it = rawItems[i];
    const dims = [Number(it.length), Number(it.width), Number(it.height)];
    const gross = Number(it.gross);
    const qty = Number(it.quantity);
    if (dims.some(v => !Number.isFinite(v) || v <= 0) || !Number.isFinite(gross) || gross <= 0 || !Number.isSafeInteger(qty) || qty < 1) {
      errors.push(`mixedItems.${i}`);
      continue;
    }
    totalReq += qty;
    const p = {
      id: `sku-${i}`,
      sku: `sku-${i}`,
      name: (it.name || `SKU ${i + 1}`).trim(),
      lengthMm: dims[0],
      widthMm: dims[1],
      heightMm: dims[2],
      weightG: Math.round(gross * 10000),
      quantity: qty,
      allowHorizontalRotation: it.rotation !== 'fixed',
      allowSideLoading: it.rotation === 'any',
      allowUpsideDown: false,
      mustStayUpright: it.rotation !== 'any',
      stackable: data.stacking !== 'floor',
      maxStackLayers: data.stacking === 'floor' ? 1 : (Number(data.maxLayers) > 0 ? Number(data.maxLayers) : undefined),
      palletPolicy: 'forbidden',
      priority: 0,
    };
    p.allowedOrientations = generateOrientations(p).filter(d => d.widthMm <= door[0] && d.heightMm <= door[1]).map(d => d.code);
    products.push(p);
  }
  if (totalReq > 400) errors.push('mixedItems');
  if (errors.length) return { errors, result: null };
  const input = {
    id: 'container-mixed',
    mode: 'loose',
    allocationStrategy: 'MAX_PIECES',
    products,
    palletTypes: [],
    containerTypes: [{ id: 'container', code: data.type, name: data.type, innerLengthMm: usable[0], innerWidthMm: usable[1], innerHeightMm: usable[2], doorWidthMm: door[0], doorHeightMm: door[1], maxPayloadG: Math.round(payload * 10000), quantity: 1 }],
    minimumSupportRatio: 1,
  };
  const solved = solveLoose(input, { horizontalSplit: 'y' });
  const skuIndex = Object.fromEntries(products.map((p, idx) => [p.sku, idx]));
  const placements = solved.placements.slice(0, 240).map(p => ({
    sku: skuIndex[p.sku] ?? 0,
    position: [p.x, p.z, p.y],
    dimension: [p.orientation.lengthMm, p.orientation.heightMm, p.orientation.widthMm],
  }));
  const itemSummary = products.map((p, idx) => {
    const packedCount = solved.placements.filter(pl => pl.sku === p.sku).length;
    return { name: p.name, requested: p.quantity, packed: packedCount, remaining: p.quantity - packedCount, gross: Number(rawItems[idx].gross) };
  });
  const packed = solved.placements.length;
  const loadGross = itemSummary.reduce((s, r) => s + r.packed * r.gross, 0);
  const packedVolMm3 = solved.placements.reduce((s, p) => s + p.orientation.lengthMm * p.orientation.widthMm * p.orientation.heightMm, 0);
  const usableVolMm3 = usable.reduce((a, b) => a * b, 1);
  const diag = summarizeDiagnostics(loadGross, payload, packedVolMm3, usableVolMm3, placements, usable[0]);
  return {
    errors: [],
    result: {
      mode: 'mixed',
      packed,
      requested: totalReq,
      remaining: totalReq - packed,
      itemSummary,
      method: 'open-cargo-mixed',
      optimized: true,
      doorBlocked: products.every(p => p.allowedOrientations.length === 0),
      containers: null,
      last: null,
      order: null,
      dimensions: [Number(c.length), Number(c.width), Number(c.height)],
      usable,
      door,
      payload: Number(c.payload),
      dunnage: Number(data.dunnage || 0),
      gross: packed > 0 ? loadGross / packed : 0,
      net: null,
      units: null,
      cargoVolume: packed > 0 ? (packedVolMm3 / packed) / 1e9 : 0,
      loadGross,
      loadNet: null,
      totalUnits: null,
      utilization: (packedVolMm3 / usableVolMm3) * 100,
      ...diag,
      scene: { bin: [usable[0], usable[2], usable[1]], items: itemSummary, packed, placements, visualTruncated: packed > placements.length },
    },
  };
}

export function validateContainerPlacements(placements, bin, door, product, payload) {
  if (placements.length * product.weightG > Math.round(payload * 10000)) return false;
  const boxes = [];
  for (const p of placements) {
    const d = [p.orientation.lengthMm, p.orientation.widthMm, p.orientation.heightMm], pos = [p.x, p.y, p.z];
    if (d[1] > door[0] || d[2] > door[1] || pos.some((n, i) => !Number.isFinite(n) || n < 0 || n + d[i] > bin[i] + 1e-6)) return false;
    if (!product.stackable && p.z > 0) return false;
    let support = 0;
    for (const b of boxes) {
      if (pos.every((n, i) => n < b.pos[i] + b.d[i] - 1e-6 && b.pos[i] < n + d[i] - 1e-6)) return false;
      if (Math.abs(b.pos[2] + b.d[2] - p.z) < 1e-6) support += Math.max(0, Math.min(p.x + d[0], b.pos[0] + b.d[0]) - Math.max(p.x, b.pos[0])) * Math.max(0, Math.min(p.y + d[1], b.pos[1] + b.d[1]) - Math.max(p.y, b.pos[1]));
    }
    if (p.z > 0 && support + 1e-6 < d[0] * d[1]) return false;
    boxes.push({ pos, d });
  }
  return true;
}

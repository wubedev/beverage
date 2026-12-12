import Decimal from 'decimal.js-light';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export function sortZonesNaturally(zones = []) {
  return [...zones].sort((a, b) =>
    String(a).localeCompare(String(b), undefined, { numeric: true })
  );
}

export function filterActiveDeliveryRates(rates = []) {
  return (Array.isArray(rates) ? rates : []).filter((r) => r && r.is_active !== false);
}

export function extractAvailableZones(rates = []) {
  const active = filterActiveDeliveryRates(rates);
  const dbZones = [...new Set(active.map((r) => String(r.zone || '').trim()).filter(Boolean))];
  return sortZonesNaturally(dbZones);
}

export function buildZoneRateSummary(rates = []) {
  const active = filterActiveDeliveryRates(rates);
  const map = new Map();
  for (const r of active) {
    const key = String(r.zone || '').trim();
    if (!key || map.has(key)) continue;
    const rawRate = r.fee_per_unit !== undefined && r.fee_per_unit !== null ? r.fee_per_unit : r.fee_per_crate;
    map.set(key, Number(rawRate ?? 0));
  }
  return map;
}

/**
 * Pure delivery calculation matching backend online.service.js:
 * - Warehouse Pickup (`pickup` / anything !== `owner_delivery`) = ETB 0.00
 * - Company Delivery = sum over categories in cart of:
 *     fee_per_order + (fee_per_unit ?? fee_per_crate) * category_qty
 */
export function calculateCheckoutDelivery({
  deliveryType,
  deliveryZone,
  cartItems = [],
  deliveryRates = [],
}) {
  if (deliveryType !== 'owner_delivery' || !Array.isArray(cartItems) || cartItems.length === 0) {
    return {
      feeDec: new Decimal(0),
      missingCategories: [],
      categoryBreakdown: [],
    };
  }

  const cleanZone = String(deliveryZone || '').trim().toLowerCase();
  if (!cleanZone) {
    return {
      feeDec: new Decimal(0),
      missingCategories: ['zone'],
      categoryBreakdown: [],
    };
  }

  const activeRates = filterActiveDeliveryRates(deliveryRates);
  const qtyByCategory = new Map();
  for (const item of cartItems) {
    const catId = Number(item.category_id);
    const prev = qtyByCategory.get(catId) || { name: item.category_name, unit: item.unit, qty: 0 };
    qtyByCategory.set(catId, {
      name: item.category_name || prev.name,
      unit: item.unit || prev.unit,
      qty: prev.qty + parseInt(item.quantity || 0, 10),
    });
  }

  let fee = new Decimal(0);
  const missing = [];
  const breakdown = [];

  for (const [catId, info] of qtyByCategory.entries()) {
    const rate = activeRates.find(
      (r) =>
        Number(r.category_id) === catId &&
        String(r.zone || '').trim().toLowerCase() === cleanZone
    );
    if (!rate) {
      missing.push(info.name || `Category #${catId}`);
    } else {
      const unitRateRaw =
        rate.fee_per_unit !== undefined && rate.fee_per_unit !== null
          ? rate.fee_per_unit
          : rate.fee_per_crate;
      const orderFee = new Decimal(rate.fee_per_order || 0);
      const unitRate = new Decimal(unitRateRaw || 0);
      const lineFee = orderFee.plus(unitRate.times(info.qty));
      fee = fee.plus(lineFee);
      breakdown.push({
        category_id: catId,
        category_name: info.name,
        unit: info.unit || rate.unit || 'Unit',
        quantity: info.qty,
        unit_rate: Number(unitRate.toFixed(2)),
        fee: Number(lineFee.toFixed(2)),
      });
    }
  }

  return {
    feeDec: fee.toDecimalPlaces(2),
    missingCategories: missing,
    categoryBreakdown: breakdown,
  };
}

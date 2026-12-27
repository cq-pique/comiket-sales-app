import type {
  Bundle,
  BundleAvailabilityStat,
  EventSettings,
  Product,
  ProductInventoryStat,
  SaleRecord,
  SalesDashboardSummary,
} from '../types/models';

/**
 * Computes consistent inventory and sold counts for every single product
 * directly from initialStock and the immutable sales log (including bundle components).
 */
export function computeProductInventory(
  products: Product[],
  sales: SaleRecord[],
): ProductInventoryStat[] {
  const directSoldMap = new Map<string, number>();
  const bundleSoldMap = new Map<string, number>();

  for (const sale of sales) {
    const targetMap = sale.kind === 'bundle' ? bundleSoldMap : directSoldMap;
    for (const comp of sale.components) {
      targetMap.set(comp.productId, (targetMap.get(comp.productId) ?? 0) + comp.quantity);
    }
  }

  const sortedProducts = [...products].sort((a, b) => a.sortOrder - b.sortOrder);

  return sortedProducts.map((product) => {
    const directSold = directSoldMap.get(product.id) ?? 0;
    const bundleSold = bundleSoldMap.get(product.id) ?? 0;
    const totalSold = directSold + bundleSold;
    const rawRemainingStock = product.initialStock - totalSold;
    const remainingStock = Math.max(0, rawRemainingStock);

    return {
      product,
      directSold,
      bundleSold,
      totalSold,
      rawRemainingStock,
      remainingStock,
      isSoldOut: rawRemainingStock <= 0,
    };
  });
}

/**
 * Computes how many of each bundle can still be sold based on component remaining stocks.
 * If any component has remaining stock < required quantity, the bundle is sold out.
 */
export function computeBundleAvailability(
  bundles: Bundle[],
  productStatsById: Record<string, ProductInventoryStat>,
  sales: SaleRecord[],
): BundleAvailabilityStat[] {
  const bundleSoldCountMap = new Map<string, number>();
  for (const sale of sales) {
    if (sale.kind === 'bundle') {
      bundleSoldCountMap.set(sale.refId, (bundleSoldCountMap.get(sale.refId) ?? 0) + 1);
    }
  }

  const sortedBundles = [...bundles].sort((a, b) => a.sortOrder - b.sortOrder);

  return sortedBundles.map((bundle) => {
    if (bundle.items.length === 0) {
      return {
        bundle,
        maxAvailable: 0,
        isSoldOut: true,
        soldCount: bundleSoldCountMap.get(bundle.id) ?? 0,
      };
    }

    // Aggregate quantities in case the same productId appears multiple times in bundle.items
    const requiredByProduct = new Map<string, number>();
    for (const item of bundle.items) {
      if (item.quantity <= 0) continue;
      requiredByProduct.set(
        item.productId,
        (requiredByProduct.get(item.productId) ?? 0) + item.quantity,
      );
    }

    if (requiredByProduct.size === 0) {
      return {
        bundle,
        maxAvailable: 0,
        isSoldOut: true,
        soldCount: bundleSoldCountMap.get(bundle.id) ?? 0,
      };
    }

    let maxAvailable = Infinity;
    for (const [productId, requiredQty] of requiredByProduct.entries()) {
      const stat = productStatsById[productId];
      if (!stat || stat.rawRemainingStock < requiredQty) {
        maxAvailable = 0;
        break;
      }
      const possible = Math.floor(stat.rawRemainingStock / requiredQty);
      if (possible < maxAvailable) {
        maxAvailable = possible;
      }
    }

    const finalMax = Number.isFinite(maxAvailable) ? Math.max(0, maxAvailable) : 0;

    return {
      bundle,
      maxAvailable: finalMax,
      isSoldOut: finalMax <= 0,
      soldCount: bundleSoldCountMap.get(bundle.id) ?? 0,
    };
  });
}

export function computeSalesDashboardSummary(
  settings: EventSettings,
  products: Product[],
  bundles: Bundle[],
  sales: SaleRecord[],
): SalesDashboardSummary {
  const productStats = computeProductInventory(products, sales);
  const productStatsById: Record<string, ProductInventoryStat> = {};
  for (const stat of productStats) {
    productStatsById[stat.product.id] = stat;
  }

  const bundleStats = computeBundleAvailability(bundles, productStatsById, sales);
  const bundleStatsById: Record<string, BundleAvailabilityStat> = {};
  for (const stat of bundleStats) {
    bundleStatsById[stat.bundle.id] = stat;
  }

  let totalRevenueYen = 0;
  for (const sale of sales) {
    totalRevenueYen += sale.priceYen;
  }

  const breakEvenYen = Math.max(0, settings.breakEvenYen);
  const recoveryRatePercent =
    breakEvenYen > 0 ? (totalRevenueYen / breakEvenYen) * 100 : 0;

  return {
    totalRevenueYen,
    totalTransactions: sales.length,
    breakEvenYen,
    recoveryRatePercent,
    productStats,
    productStatsById,
    bundleStats,
    bundleStatsById,
  };
}

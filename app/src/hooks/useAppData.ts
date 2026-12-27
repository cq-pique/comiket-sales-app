import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  createDefaultEventSettings,
  createDefaultNotificationState,
  createDefaultProxySecrets,
  db,
  ensureInitializedDb,
} from '../db/database';
import { computeSalesDashboardSummary } from '../domain/inventory';
import type {
  Bundle,
  BundleItem,
  ColorKey,
  EventSettings,
  Product,
  ProxySecrets,
  SaleRecord,
} from '../types/models';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useAppData() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void ensureInitializedDb().then(() => setReady(true));
  }, []);

  const settings = useLiveQuery(() => db.settings.get('singleton'), []);
  const secrets = useLiveQuery(() => db.secrets.get('proxy'), []);
  const products = useLiveQuery(() => db.products.orderBy('sortOrder').toArray(), []);
  const bundles = useLiveQuery(() => db.bundles.orderBy('sortOrder').toArray(), []);
  const sales = useLiveQuery(() => db.sales.orderBy('soldAt').reverse().toArray(), []);
  const notificationState = useLiveQuery(() => db.notificationState.get('state'), []);

  const resolvedSettings = settings ?? createDefaultEventSettings();
  const resolvedSecrets = secrets ?? createDefaultProxySecrets();
  const resolvedProducts = products ?? [];
  const resolvedBundles = bundles ?? [];
  const resolvedSales = sales ?? [];
  const resolvedNotificationState = notificationState ?? createDefaultNotificationState();

  const summary = useMemo(
    () =>
      computeSalesDashboardSummary(
        resolvedSettings,
        resolvedProducts,
        resolvedBundles,
        resolvedSales,
      ),
    [resolvedSettings, resolvedProducts, resolvedBundles, resolvedSales],
  );

  const latestSale: SaleRecord | null = resolvedSales.length > 0 ? resolvedSales[0] : null;

  const actions = useMemo(
    () => ({
      async recordProductSale(product: Product): Promise<{ ok: boolean; sale?: SaleRecord; error?: string }> {
        const allSales = await db.sales.toArray();
        const soldCount = allSales.reduce((acc, s) => {
          const match = s.components
            .filter((c) => c.productId === product.id)
            .reduce((sum, c) => sum + c.quantity, 0);
          return acc + match;
        }, 0);

        if (product.initialStock - soldCount <= 0) {
          return { ok: false, error: `${product.name} は完売しています。` };
        }

        const sale: SaleRecord = {
          id: createId(),
          soldAt: new Date().toISOString(),
          kind: 'product',
          refId: product.id,
          labelSnapshot: product.name,
          priceYen: product.priceYen,
          components: [{ productId: product.id, quantity: 1 }],
        };
        await db.sales.add(sale);
        return { ok: true, sale };
      },

      async recordBundleSale(bundle: Bundle): Promise<{ ok: boolean; sale?: SaleRecord; error?: string }> {
        if (bundle.items.length === 0) {
          return { ok: false, error: '構成商品が未設定のセットは販売できません。' };
        }

        const [allProducts, allSales] = await Promise.all([
          db.products.toArray(),
          db.sales.toArray(),
        ]);

        const soldByProduct = new Map<string, number>();
        for (const s of allSales) {
          for (const c of s.components) {
            soldByProduct.set(c.productId, (soldByProduct.get(c.productId) ?? 0) + c.quantity);
          }
        }

        const productById = new Map(allProducts.map((p) => [p.id, p]));
        const requiredByProduct = new Map<string, number>();
        for (const item of bundle.items) {
          requiredByProduct.set(
            item.productId,
            (requiredByProduct.get(item.productId) ?? 0) + item.quantity,
          );
        }

        for (const [productId, requiredQty] of requiredByProduct.entries()) {
          const p = productById.get(productId);
          if (!p) {
            return { ok: false, error: '構成商品が見つかりません。' };
          }
          const remaining = p.initialStock - (soldByProduct.get(productId) ?? 0);
          if (remaining < requiredQty) {
            return { ok: false, error: `${p.name} の在庫不足のため完売しています。` };
          }
        }

        const sale: SaleRecord = {
          id: createId(),
          soldAt: new Date().toISOString(),
          kind: 'bundle',
          refId: bundle.id,
          labelSnapshot: bundle.name,
          priceYen: bundle.priceYen,
          components: Array.from(requiredByProduct.entries()).map(([productId, quantity]) => ({
            productId,
            quantity,
          })),
        };
        await db.sales.add(sale);
        return { ok: true, sale };
      },

      async undoLatestSale(): Promise<SaleRecord | null> {
        const newest = await db.sales.orderBy('soldAt').reverse().first();
        if (!newest) return null;
        await db.sales.delete(newest.id);
        return newest;
      },

      async deleteSale(saleId: string): Promise<void> {
        await db.sales.delete(saleId);
      },

      async saveProduct(input: {
        id?: string;
        name: string;
        priceYen: number;
        initialStock: number;
        color: ColorKey;
      }): Promise<void> {
        const nowIso = new Date().toISOString();
        if (input.id) {
          const existing = await db.products.get(input.id);
          if (existing) {
            await db.products.put({
              ...existing,
              name: input.name.trim(),
              priceYen: Math.max(0, Math.round(input.priceYen)),
              initialStock: Math.max(0, Math.round(input.initialStock)),
              color: input.color,
              updatedAt: nowIso,
            });
            return;
          }
        }

        const all = await db.products.orderBy('sortOrder').toArray();
        const maxOrder = all.length > 0 ? all[all.length - 1].sortOrder : -1;
        await db.products.add({
          id: createId(),
          name: input.name.trim(),
          priceYen: Math.max(0, Math.round(input.priceYen)),
          initialStock: Math.max(0, Math.round(input.initialStock)),
          color: input.color,
          sortOrder: maxOrder + 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      },

      async deleteProduct(productId: string): Promise<void> {
        await db.transaction('rw', [db.products, db.bundles], async () => {
          await db.products.delete(productId);
          // Remove deleted product references from bundles
          const allBundles = await db.bundles.toArray();
          for (const b of allBundles) {
            if (b.items.some((item) => item.productId === productId)) {
              await db.bundles.put({
                ...b,
                items: b.items.filter((item) => item.productId !== productId),
                updatedAt: new Date().toISOString(),
              });
            }
          }
        });
      },

      async moveProduct(productId: string, direction: 'up' | 'down'): Promise<void> {
        const list = await db.products.orderBy('sortOrder').toArray();
        const idx = list.findIndex((p) => p.id === productId);
        if (idx === -1) return;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= list.length) return;

        const reordered = [...list];
        const [moved] = reordered.splice(idx, 1);
        reordered.splice(swapIdx, 0, moved);

        await db.transaction('rw', db.products, async () => {
          for (let i = 0; i < reordered.length; i++) {
            await db.products.update(reordered[i].id, { sortOrder: i });
          }
        });
      },

      async saveBundle(input: {
        id?: string;
        name: string;
        priceYen: number;
        color: ColorKey;
        items: BundleItem[];
      }): Promise<void> {
        const nowIso = new Date().toISOString();
        const cleanItems = input.items
          .filter((item) => item.productId && item.quantity >= 1)
          .map((item) => ({
            productId: item.productId,
            quantity: Math.max(1, Math.round(item.quantity)),
          }));

        if (input.id) {
          const existing = await db.bundles.get(input.id);
          if (existing) {
            await db.bundles.put({
              ...existing,
              name: input.name.trim(),
              priceYen: Math.max(0, Math.round(input.priceYen)),
              color: input.color,
              items: cleanItems,
              updatedAt: nowIso,
            });
            return;
          }
        }

        const all = await db.bundles.orderBy('sortOrder').toArray();
        const maxOrder = all.length > 0 ? all[all.length - 1].sortOrder : -1;
        await db.bundles.add({
          id: createId(),
          name: input.name.trim(),
          priceYen: Math.max(0, Math.round(input.priceYen)),
          color: input.color,
          sortOrder: maxOrder + 1,
          items: cleanItems,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      },

      async deleteBundle(bundleId: string): Promise<void> {
        await db.bundles.delete(bundleId);
      },

      async moveBundle(bundleId: string, direction: 'up' | 'down'): Promise<void> {
        const list = await db.bundles.orderBy('sortOrder').toArray();
        const idx = list.findIndex((b) => b.id === bundleId);
        if (idx === -1) return;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= list.length) return;

        const reordered = [...list];
        const [moved] = reordered.splice(idx, 1);
        reordered.splice(swapIdx, 0, moved);

        await db.transaction('rw', db.bundles, async () => {
          for (let i = 0; i < reordered.length; i++) {
            await db.bundles.update(reordered[i].id, { sortOrder: i });
          }
        });
      },

      async updateSettings(patch: Partial<Omit<EventSettings, 'id'>>): Promise<void> {
        const current = (await db.settings.get('singleton')) ?? createDefaultEventSettings();
        await db.settings.put({ ...current, ...patch, id: 'singleton' });
      },

      async updateSecrets(patch: Partial<Omit<ProxySecrets, 'id'>>): Promise<void> {
        const current = (await db.secrets.get('proxy')) ?? createDefaultProxySecrets();
        await db.secrets.put({ ...current, ...patch, id: 'proxy' });
      },
    }),
    [],
  );

  return {
    ready,
    settings: resolvedSettings,
    secrets: resolvedSecrets,
    products: resolvedProducts,
    bundles: resolvedBundles,
    sales: resolvedSales,
    notificationState: resolvedNotificationState,
    summary,
    latestSale,
    actions,
  };
}

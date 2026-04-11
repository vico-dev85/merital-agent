import type { StoreConfig } from './types';
import { getMeritalConfig } from '../tenants/merital/config';

const REGISTRY: Record<string, () => StoreConfig> = {
  merital: getMeritalConfig,
};

export function getTenantConfig(tenantId: string): StoreConfig {
  const loader = REGISTRY[tenantId];
  if (!loader) {
    throw new Error(
      `Unknown tenant: ${tenantId}. Known: ${Object.keys(REGISTRY).join(', ')}`
    );
  }
  return loader();
}

export function listTenants(): string[] {
  return Object.keys(REGISTRY);
}

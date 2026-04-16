import type { StoreConfig } from '../types';
import { buildSearchProductsTool } from './search-products';
import { buildGetProductDetailsTool } from './get-product-details';
import { buildGetShopFactsTool } from './get-shop-facts';
import { buildEscalateToHumanTool } from './escalate-to-human';
import { buildGetProductFamilyTool } from './get-product-family';
import { buildGetInstallationGuideTool } from './get-installation-guide';

export type ToolExecutionContext = {
  priorQueryEmbeddings: Map<string, number[]>;
  queriesTriedThisTurn: string[];
  activeFamilyId?: string | null;
};

export function buildTools(config: StoreConfig, execState: ToolExecutionContext) {
  return {
    search_products: buildSearchProductsTool(config, execState),
    get_product_details: buildGetProductDetailsTool(config),
    get_shop_facts: buildGetShopFactsTool(config),
    escalate_to_human: buildEscalateToHumanTool(config),
    get_product_family: buildGetProductFamilyTool(config),
    get_installation_guide: buildGetInstallationGuideTool(config),
  };
}

export type InventorySummaryItem = {
  reorderPoint: number;
  unitCost: number | null;
  productId: number;
  itemId: string;
  productName: string;
  productType: "SEALED" | "SINGLE";
  catalogEligible: boolean;
  unitsPurchased: number;
  unitsReceived: number;
  unitsInbound: number;
  unitsSold: number;
  unitsConvertedOut: number;
  unitsOnHand: number;
  inventoryValue: number;
  onHandInventoryValue: number;
  inboundInventoryValue: number;
  expectedSalePrice: number | null;
  retailValue: number;
  potentialGrossProfit: number;
  potentialGrossMargin: number;
  batchCount: number;
  packPoolCount: number;
  unitType: "CASE" | "BOX" | "ITEM";
  packsPerBox: number | null;
  packDisplayName: string | null;
  defaultPackPrice: number | null;
};

export type FundsSummary = {
  sealedBalance: string | number;
  singlesBalance: string | number;
  singlesCashBalance: string | number;
  singlesDigitalBalance: string | number;
  singlesUnallocatedBalance: string | number;
  totalBusinessFunds: string | number;
};

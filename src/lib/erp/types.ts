export type OpType =
  | 'item_upsert' | 'party_upsert' | 'sale' | 'sale_return' | 'purchase' | 'expense'
  | 'debt_payment' | 'stock_adjust' | 'transfer_out' | 'transfer_in' | 'transfer_reject' | 'platform_sale';

export type Op = {
  id: string; store_id: string; device_id: string; type: OpType;
  payload: any; client_ts: string;
};

export type Item = {
  id: string; name: string; barcode?: string | null; unit: string; price: number; cost: number;
  min_qty: number; linked_offer_id?: string | null; archived?: boolean; version: number;
};
export type Party = { id: string; name: string; phone?: string | null; kind: 'customer' | 'supplier' };
export type StockRow = { qty: number; avgCost: number; needsCount: boolean };
export type Line = { item_id: string; qty: number; price?: number; cost?: number };

export type DocKind = 'sale' | 'sale_return' | 'purchase' | 'expense' | 'debt_payment' | 'platform_sale';
export type Doc = {
  id: string; kind: DocKind; ts: string; party_id?: string | null;
  total: number; paid: number; discount: number; lines: Line[];
  cogs: number; note?: string | null; category?: string | null; currency: string; op_id: string;
};
export type CashEntry = { ts: string; amount: number; kind: DocKind; ref: string };
export type TransferRec = { item_id: string; qty: number; dir: 'out' | 'in'; status: 'pending' | 'rejected' };

export type State = {
  items: Record<string, Item>;
  parties: Record<string, Party>;
  stock: Record<string, StockRow>;
  /** رصيد الطرف: للعميل موجب = عليه لنا، وللمورد موجب = علينا له */
  balance: Record<string, number>;
  docs: Doc[];
  cash: number;
  cashLog: CashEntry[];
  transfers: Record<string, TransferRec>;
};

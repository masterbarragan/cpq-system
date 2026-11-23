/**
 * Mock data. All money values are PRE-FORMATTED strings (as the real API will
 * deliver them): no money maths happens in the UI. `exact` is the full
 * precision value, shown only in the precision tooltip.
 */
export interface Product {
  sku: string;
  name: string;
  category: string;
  price: string;
  /** exact value when display rounding hides digits */
  exact?: string;
  currency: string;
  active: boolean;
}

export const PRODUCTS: readonly Product[] = [
  { sku: 'CAB-CAT6A-50', name: 'Cat6A Patch Cable, 50-pack', category: 'Accessories', price: '129.90', currency: 'USD', active: true },
  { sku: 'LIC-VPN-100', name: 'VPN Gateway License, 100 seats', category: 'Software', price: '899.00', currency: 'GBP', active: true },
  { sku: 'NET-SW48-POE', name: '48-Port PoE+ Managed Switch', category: 'Networking', price: '2,399.99', currency: 'USD', active: true },
  { sku: 'SRV-EDGE-02', name: 'Edge Compute Node, fanless', category: 'Hardware', price: '745.25', currency: 'EUR', active: false },
  { sku: 'SRV-R740-01', name: 'Rack Server R740, 2x Xeon Silver, 128 GB', category: 'Hardware', price: '1,250.00', currency: 'USD', active: true },
  { sku: 'STO-NAS-24T', name: 'NAS Appliance 24 TB, 4-bay', category: 'Storage', price: '3,150.50', exact: '3,150.4950', currency: 'EUR', active: true },
  { sku: 'SUP-PRM-1Y', name: 'Premium Support, 1 year, 24x7', category: 'Services', price: '499.00', currency: 'USD', active: true },
  { sku: 'SVC-INST-DAY', name: 'On-site Installation, per day', category: 'Services', price: '150,000', currency: 'JPY', active: true },
  { sku: 'SW-ERP-ENT', name: 'ERP Suite Enterprise License (per named user, annual)', category: 'Software', price: '1,890.00', currency: 'USD', active: true },
  { sku: 'UPS-3KVA-RM', name: 'UPS 3 kVA Rack-mount, Line-interactive', category: 'Power', price: '1,249.99', currency: 'USD', active: false },
];

export interface BreakdownStep {
  label: string;
  reason: string;
  adj: string;
  adjExact?: string;
  total: string;
  totalExact?: string;
}

export const CURRENCY = 'USD';

export const STEPS: readonly BreakdownStep[] = [
  { label: 'List', reason: '1,249.99 × 6', adj: '', total: '7,499.94' },
  { label: 'Volume tier', reason: 'Qty 5–9 · −5%', adj: '−375.00', adjExact: '−374.9970', total: '7,124.94', totalExact: '7,124.9430' },
  { label: 'Partner', reason: 'Gold · −5%', adj: '−356.25', adjExact: '−356.2472', total: '6,768.70', totalExact: '6,768.6959' },
  { label: 'Rounding', reason: 'Half-up, once', adj: '+0.00', adjExact: '+0.0041', total: '6,768.70' },
];

export const NET = {
  perUnit: '1,128.12',
  perUnitExact: '1,128.1160',
  total: '6,768.70',
  totalExact: '6,768.6959',
};

export const CATEGORIES = ['Hardware', 'Software', 'Networking', 'Storage', 'Services', 'Accessories', 'Power'] as const;
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY'] as const;

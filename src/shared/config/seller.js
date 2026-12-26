/**
 * Who sells on Asset Bench, for the legal pages and emails. The owner's legal name and address go in here when they
 * confirm they may be published (see GO-LIVE-CHECKLIST.md); until then only the trading name is shown.
 */
const name = '';
const address = '';
export const SELLER = {
  confirmed: Boolean(name && address),
  line: name && address ? `Asset Bench is run by ${name}, trading as Workbench Labs, ${address}` : 'Asset Bench is run by Workbench Labs, United Kingdom',
};

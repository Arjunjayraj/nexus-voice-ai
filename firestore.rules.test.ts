/**
 * Firestore Security Rules Verification Suite (Test Vectors)
 * Covers positive owner flows and the 12 negative Dirty Dozen attack payloads
 * defined in security_spec.md.
 */

export const TEST_SHOP_ID = 'owner_uid_123';
export const ATTACKER_UID = 'attacker_uid_999';

export const VALID_SHOP_DOC = {
  ownerId: TEST_SHOP_ID,
  shopName: 'Sri Sai Darshini Hotel',
  businessType: 'Hotel & Restaurant',
  ownerName: 'Arjun Rao',
  phone: '+91 98450 11223',
  location: 'Jayanagar 4th Block, Bengaluru',
  gstin: '29AABCS1429B1Z5',
  upiId: 'srisaidarshini@okaxis',
  defaultLanguage: 'auto',
  lowStockAlertsEnabled: true,
  seeded: true,
};

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on /shops/{uid}', expectAllowed: false },
  { name: 'Cross-tenant read by attacker on victim /shops/{uid}', expectAllowed: false },
  { name: 'Spoofed ownerId on inventory create', expectAllowed: false },
  { name: 'Immutable ownerId mutation on update', expectAllowed: false },
  { name: 'Immutable createdAt mutation on update', expectAllowed: false },
  { name: 'Extra undocumented field injection (isAdmin: true)', expectAllowed: false },
  { name: 'Negative inventory quantity', expectAllowed: false },
  { name: 'Oversized string field (> 120 chars shopName)', expectAllowed: false },
  { name: 'Oversized localNames array (> 20 items)', expectAllowed: false },
  { name: 'Malformed transaction line item element', expectAllowed: false },
  { name: 'Client-forged createdAt timestamp != request.time', expectAllowed: false },
  { name: 'Attempted update of immutable transaction record', expectAllowed: false },
] as const;

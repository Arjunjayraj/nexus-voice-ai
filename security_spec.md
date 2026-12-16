# Security Specification & Data Invariants

## 1. Access Control Model
- **Authentication**: Firebase Authentication with Google Sign-In (`email_verified == true` required for all writes).
- **Multi-Tenant Isolation**: Every shop document and subcollection lives under `/shops/{shopId}` where `shopId` MUST equal `request.auth.uid`.
- **Default Deny**: Global catch-all `match /{document=**} { allow read, write: if false; }` denies access to any unconfigured path.

## 2. Data Invariants
1. **Owner Binding (`ownerId`)**: Every document at `/shops/{shopId}` and all subcollections (`/inventory/{itemId}`, `/transactions/{txId}`, `/creditLedger/{customerId}`) MUST have `ownerId == request.auth.uid` on create and keep `ownerId` immutable on update.
2. **Immutable Audit Fields**: `createdAt` is stamped with `request.time` on creation and cannot be modified on update.
3. **Strict Schema Enforcement**: `keys().hasAll(...)` and `keys().hasOnly(...)` prevent arbitrary payload injection (`admin: true`, oversized blobs).
4. **Numeric & String Bounds**:
   - Quantities, prices, balances, and transaction totals are non-negative numbers.
   - All text fields have bounded character lengths (`shopName <= 120`, `note <= 300`, etc.).
   - Arrays (`localNames <= 20`, `items <= 50`, `entries <= 100`) are size-bounded and element-validated.
5. **Immutable Transaction Ledger**: `/shops/{shopId}/transactions/{txId}` records are append-only (`allow update: if false; allow delete: if isOwner(shopId)` for demo reset only).

## 3. Dirty Dozen Negative Test Payloads
1. Unauthenticated read/write to `/shops/{uid}`.
2. Cross-tenant read/write by User B (`uidB`) targeting `/shops/{uidA}` or `/shops/{uidA}/inventory/inv-1`.
3. Spoofed `ownerId` on creation (`ownerId: "victimUid"` under `uidB` path).
4. Mutating `ownerId` or `createdAt` during an update on `/shops/{uid}` or `/inventory/{itemId}`.
5. Injecting unexpected privilege/extra fields (`{ isAdmin: true }`) blocked by `hasOnly(...)`.
6. Negative inventory quantity (`quantity: -5`) or negative sellingPrice (`sellingPrice: -10`).
7. Oversized `shopName` (`> 120` chars) or `note` (`> 300` chars).
8. Unbounded array injection (`localNames.size() > 20` or `items.size() > 50`).
9. Malformed `items[0]` missing `unitPrice` or containing non-numeric `quantity`.
10. Backdated/forged `createdAt` or `updatedAt` timestamp not matching `request.time`.
11. Attempting to `update` an immutable transaction document in `/shops/{uid}/transactions/{txId}`.
12. Querying `list` without matching `ownerId` ownership or attempting root collection scan outside `/shops/{uid}`.

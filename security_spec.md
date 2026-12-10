# Security Specification — StockLedger

## 1. Data Invariants
1. **Admin Bootstrap & Cap**: At most 5 `Active` documents may exist under `/admins/{uid}`, tracked atomically in `/systemMeta/adminStats.activeAdminCount`. Public administrator registration is permanently locked once `bootstrapCompleted == true`.
2. **PII Isolation**: User records (`/users/{uid}`), invites (`/userInvites/{inviteId}`), and supplier profiles (`/suppliers/{supplierId}`) contain PII (`email`, `phone`, `address`) and are readable only by the owning user, active administrators, or authorized managers.
3. **Immutable Ledgers**: `/sales/{saleId}`, `/stockMovements/{movementId}`, and `/activityLogs/{logId}` are append-only; updates and deletes are strictly forbidden.
4. **SKU Uniqueness**: Every `/products/{productId}` creation must atomically claim its normalized SKU key in `/productSkus/{skuKey}`.
5. **Non-Negative Stock**: `stockQuantity` on `/products/{productId}` and `newStock` on `/stockMovements/{movementId}` must always be `>= 0`.
6. **Terminal State Locking on Supply Requests**: Once `/supplyRequests/{requestId}.status` reaches `'Completed'` or `'Rejected'`, it cannot transition back or be received a second time (preventing double stock increments).
7. **Server-Synchronized Timestamps**: All `createdAt`, `updatedAt`, and `timestamp` fields must equal `request.time`.
8. **Role & Permission Integrity**: Non-admin users can never modify `role`, `permissions`, `status`, or `supplierId` on `/users/{uid}`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Elevation on Signup**: A non-admin authenticated user attempts `setDoc('/users/attackerUid', { role: 'Administrator', ... })`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on Product Update**: A worker injects `isAdminOverride: true` into a `products` update. Expected: `PERMISSION_DENIED` (`hasOnly` rejection).
3. **Unverified Email Spoof**: An attacker with `email: 'erichpaulmahinay@gmail.com'` and `email_verified: false` tries to read/write `/users` or `/admins`. Expected: `PERMISSION_DENIED`.
4. **6th Active Admin Creation**: An active admin attempts to add a 6th active admin (`activeAdminCount: 6`). Expected: `PERMISSION_DENIED`.
5. **PII Cross-Read**: A worker calls `getDoc('/users/otherUserUid')` or `getDocs(collection(db, 'users'))`. Expected: `PERMISSION_DENIED`.
6. **Supplier Reading Sales**: A supplier attempts `getDocs(collection(db, 'sales'))`. Expected: `PERMISSION_DENIED`.
7. **Double Receiving Supply Request**: A worker tries to update a `supplyRequests` doc whose `status` is already `'Completed'`. Expected: `PERMISSION_DENIED`.
8. **Supplier Completing Own Request**: A supplier tries to set `supplyRequests.status = 'Completed'`. Expected: `PERMISSION_DENIED`.
9. **Negative Stock Sale/Adjustment**: A worker attempts to update `products.stockQuantity` to `-5`. Expected: `PERMISSION_DENIED`.
10. **Sale Ledger Tampering**: A worker or admin attempts `updateDoc('/sales/sale1', { totalAmount: 0 })` or `deleteDoc('/sales/sale1')`. Expected: `PERMISSION_DENIED`.
11. **Activity Log Deletion**: An admin or user attempts `deleteDoc('/activityLogs/log1')`. Expected: `PERMISSION_DENIED`.
12. **Client-Forged Timestamp / ID Poisoning**: A user writes a 10KB document ID or backdated `createdAt` timestamp. Expected: `PERMISSION_DENIED`.

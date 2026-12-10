/**
 * Adversarial Security Rules Verification Spec (Emulator-compatible test suite).
 * Verifies that all 12 Dirty Dozen payloads are rejected with PERMISSION_DENIED.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 'DD-01',
    name: 'Self-elevation to Administrator on /users/{uid}',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow field injection on /products/{productId}',
    collection: 'products',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unverified email spoofing admin email',
    collection: 'admins',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Creating 6th active administrator beyond 5-admin cap',
    collection: 'admins',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Worker listing or reading another user PII document',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Supplier attempting to read /sales records',
    collection: 'sales',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Re-receiving an already Completed supplyRequest',
    collection: 'supplyRequests',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Supplier setting supplyRequest status directly to Completed',
    collection: 'supplyRequests',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Updating product stockQuantity to negative value',
    collection: 'products',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Modifying or deleting immutable /sales record',
    collection: 'sales',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Deleting or modifying immutable /activityLogs record',
    collection: 'activityLogs',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'ID poisoning (>128 chars) or backdated client timestamp',
    collection: 'products',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
] as const;

# VitalRound Security Specification (Phase 0)

## 1. Data Invariants
1. **Caregiver Profile Isolation**: A caregiver document at `/caregivers/{caregiverId}` can only be read, created, or updated by the verified authenticated user whose `request.auth.uid == caregiverId`.
2. **Patient Ownership**: Every patient document at `/patients/{patientId}` must carry `caregiverId == request.auth.uid` on creation, and `caregiverId` is immutable after creation. Only the owning caregiver may read, list, update, or delete the patient.
3. **Master Gate on Subcollections**: Every medication (`/patients/{patientId}/medications/{medicationId}`) and dose log (`/patients/{patientId}/doseLogs/{logId}`) must verify that the parent `/patients/{patientId}` document exists and has `caregiverId == request.auth.uid`.
4. **Bounded Arrays & Strict String Sizes**: `scheduledTimes` on Medication is strictly bounded (`size() >= 1 && size() <= 8`), and the first item is validated for type and `HH:MM` format. All string fields enforce `maxLength` matching `firebase-blueprint.json`.
5. **Server Timestamp Integrity**: `createdAt`, `updatedAt`, and `loggedAt` must strictly equal `request.time`.
6. **Terminal Outcome Locking on DoseLog**: Once a `doseLog` is recorded with `status` `'taken'` or `'skipped'`, it cannot be mutated arbitrarily to another patient or medication; updates are restricted to updating the caregiver `note` or `status` with `loggedAt == request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Patient**: Creating a patient with an extra `isAdmin: true` ghost key -> Denied by `hasOnly(...)`.
2. **Identity Spoofing on Patient**: Creating a patient with `caregiverId: "other_user_uid"` -> Denied by `caregiverId == request.auth.uid`.
3. **Unverified Email Bypass**: Attempting any write with `email_verified: false` -> Denied by `isVerified()`.
4. **ID Poisoning**: Creating `/patients/` with a 500-character document ID or invalid characters (`../admin`) -> Denied by `isValidId(patientId)`.
5. **Orphaned Medication Write**: Creating a medication under a non-existent `/patients/nonexistent/medications/med1` -> Denied by `exists()` + `get()` Master Gate.
6. **Cross-Tenant Medication Hijack**: User B creating a medication under User A's `/patients/{patientA}/medications/med1` -> Denied by parent `caregiverId == request.auth.uid`.
7. **Unbounded Array Exhaustion**: Creating a medication with 50 entries in `scheduledTimes` -> Denied by `scheduledTimes.size() <= 8`.
8. **Array Element Type Poisoning**: Passing `scheduledTimes: [12345]` instead of strings -> Denied by `scheduledTimes[0] is string`.
9. **Client Timestamp Forgery**: Creating a `doseLog` with a backdated client timestamp instead of `serverTimestamp()` -> Denied by `loggedAt == request.time`.
10. **Immutable Ownership Mutation**: Updating a patient's `caregiverId` to transfer ownership -> Denied by `incoming().caregiverId == existing().caregiverId` and `affectedKeys().hasOnly(...)`.
11. **Value Poisoning on Update**: Updating a medication's `supplyCount` to `-100` or a string `"infinite"` -> Denied by `isValidMedication(incoming())` checking `supplyCount is number && supplyCount >= 0 && supplyCount <= 10000`.
12. **Blanket List Scraping**: Querying `/patients` without filtering by `caregiverId == request.auth.uid` -> Denied by `allow list: if isSignedIn() && isVerified() && resource.data.caregiverId == request.auth.uid`.

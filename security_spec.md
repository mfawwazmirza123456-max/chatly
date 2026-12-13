# Chatly Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User emails live exclusively under `/users/{userId}` and are readable/writable only by `request.auth.uid == userId`. `/contactCodes/{code}` exposes only non-PII profile fields (`uid`, `contactCode`, `displayName`, `photoURL`, `about`, `updatedAt`) and strictly forbids `list` queries so attackers cannot enumerate users.
2. **Contact Code Integrity**: A `contactCodes/{code}` document may only be created if `uid == request.auth.uid`, `contactCode == code`, and `code` matches `^CHLY-[A-Z0-9]{4}-[A-Z0-9]{2}$`.
3. **Contact Verification**: Adding a contact under `/users/{userId}/contacts/{contactUid}` requires `exists(/databases/$(database)/documents/contactCodes/$(incoming().contactCode))` and matching `uid == contactUid`.
4. **Chat Membership Gate**: All subcollections under `/chats/{chatId}` (`messages`, `typing`, `calls`, `members`) use the Master Gate (`get(/databases/$(database)/documents/chats/$(chatId)).data.participantIds`) to verify `request.auth.uid` is a current participant.
5. **Sender & Temporal Integrity**: Messages must have `senderId == request.auth.uid`, `chatId == chatId`, and `createdAt == request.time`. Terminal `deletedForAll == true` messages cannot be resurrected or edited.
6. **Bounded Arrays & String Lengths**: `participantIds` is capped at `<= 20` string IDs; message `text` <= 4000 chars; `reactions` <= 20 string entries; all document IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Read Leak**: Non-owner attempts `get /users/victimUid` -> `PERMISSION_DENIED`.
2. **Directory Scraping**: Signed-in user attempts `list /contactCodes` -> `PERMISSION_DENIED`.
3. **Contact Code Hijack**: Attacker creates `/contactCodes/CHLY-AAAA-11` with `uid: "victimUid"` -> `PERMISSION_DENIED`.
4. **Ghost Field Shadow Write**: Attacker creates `/users/attackerUid` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Fake Contact Injection**: Attacker adds `/users/attackerUid/contacts/fakeUid` with non-existent `contactCode: "CHLY-ZZZZ-99"` -> `PERMISSION_DENIED`.
6. **Unauthorized Chat List**: Attacker queries `list /chats` without `array-contains` on `request.auth.uid` -> `PERMISSION_DENIED`.
7. **Chat Snooping**: Non-participant attempts `get /chats/alice_bob/messages/msg1` -> `PERMISSION_DENIED`.
8. **Sender Spoofing**: Participant Bob writes `/chats/alice_bob/messages/msg2` with `senderId: "aliceUid"` -> `PERMISSION_DENIED`.
9. **Timestamp Forgery**: User creates a message with backdated `createdAt` (`new Date(2020, 0, 1)`) instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **ID Poisoning / DoW**: User writes `/chats/alice_bob/messages/a*500` or `text` with 10,000 chars -> `PERMISSION_DENIED`.
11. **Terminal State Resurrection**: Sender attempts to update a message where `existing().deletedForAll == true` back to `deletedForAll: false` -> `PERMISSION_DENIED`.
12. **Unverified Status Snooping**: Stranger (not in `users/aliceUid/contacts`) attempts `list /users/aliceUid/statuses` -> `PERMISSION_DENIED`.

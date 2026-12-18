# Finekarts Build Agreement

Purpose: one written list of what the client asked for and where each item stands, so that every report is made against this list and nothing is built from an interpretation. The client confirms it once ("Approved", or a correction per line). After that, work follows this list in order and each report says which line changed status.

Statuses: **Built** (works and was tested on our side), **Partly** (some of it works, the missing part is named), **Not built**, **Waiting** (needs the client's answer).

Honest limit: every status below was checked in the code and in local tests. Nothing here has been verified on the live site by us, and screens have not been reviewed in a browser by us.

## 1. Tabs of an order (the client's order)

| # | Client's tab | Status | What exists today |
|---|---|---|---|
| 1 | Onboarding | Partly | Invitation, registration and approval exist at account level, not as a tab inside an order. |
| 2 | Company profile | Partly | Company profile exists at account level, not as a tab inside an order. |
| 3 | Workflow | Partly | Two tabs ("7 steps" and "Workflow") still exist separately; the client wants one. Each step now has its own fill-in form. |
| 4 | Banking | Built | Banking tab exists. |
| 5 | Inspection | Partly | Exists on buyer orders only. |
| 6 | Verification | Not built | Verification documents (CIS, RWA, FIS) are inside Step 3, not a tab. |
| 7 | Documents | Built | Documents tab exists, with the requested documents and invoices on separate tabs. |
| 8 | Tracking Shipment | Built | "Shipment tracking" tab exists. |
| 9 | Audit Trails | Built | Separate page per order, managers only, page by page, CSV, PDF and JSON export, integrity check. |

Order tabs that are not in the client's list and still exist: Overview, Cost schedule, Fees and payments, Finance. To be removed or moved only when the client confirms.

## 2. Workflow steps and forms

| Item | Status |
|---|---|
| Buyer stage: 8 steps, supplier stage: 9 steps | Built |
| Fill-in form inside the step: document skeleton, red parts to fill, fixed text locked, live preview of the whole document, error naming every empty red part (SCO, FCO, PSA, LC wording, Proforma, Commercial Invoice, ICPO on the supplier side) | Built for staff |
| Same form for the buyer, inside the buyer's step (the buyer fills the ICPO) | Not built |
| Skeleton loads itself when none was published | Built |
| Commercial Invoice is the last document, sent to the buyer's bank to request the final payment, and is unavailable until the supplier-portal step that confirms all documents agreed in the PSA is complete | Waiting: which supplier step unlocks it (Step 8, or a "documents received" confirmation inside Step 9, because Step 9 as built also contains the final payment) |
| Manager can open, skip or reopen a step with a written reason | Built |

## 3. Logistics

| Item | Status |
|---|---|
| List of logistics companies (the client's list plus MSC), each with a status and whose carrier account bookings use (Finekarts or the shipper) | Built |
| Booking, rates, schedules and tracking through one shared interface, tested with a simulated carrier | Built (simulated only) |
| Real company connections (MSC, DHL, Kuehne + Nagel and the others) | Not built: each needs its API access granted; credentials go only into the server's secure settings, never into a chat |
| Hire the logistics company directly (the safer option against fraudulent or ghost suppliers) as a flow where the logistics company's documents are received into the order | Partly: bookings and company list exist; the receiving flow for the logistics company's documents does not |
| Switch Bill of Lading request flow (first set of the MBL/HBL surrendered before the switch) | Not built: the document type exists, the request flow does not |
| Written instruction to the third-party inspector about whose name appears on certificates | Not built |

## 4. Commodity Trade Document Matrix (25 documents, UCP 600 / ISBP 745)

| Item | Status |
|---|---|
| The 25 documents of the matrix as platform data: issuer, LC requirement, confidentiality rule and timing | Built |
| The 14 documents the platform did not have: MBL, HBL, Switch B/L, CMR Waybill, Booking Confirmation, EIR, Delivery Order, Cargo Manifest, Freight Invoice, Proof of Delivery, Vessel Certificate, VGM, Customs Release Confirmation, ACI eManifest | Built |
| Issuer, timing and handling rule shown when a document type is chosen (LC and handling notes shown to staff only) | Built |
| Documents the matrix says are never shared with the end buyer (Freight Invoice, EIR, Dock/Mate's Receipt, origin Export Declaration) are hidden from the buyer, whatever is requested | Built |
| Booking Confirmation and VGM: hidden from the buyer by default; staff may share them after supplier details are removed | Partly: hidden always; the staff share action does not exist |
| Cross-document match of weight, quantity and quality (Commercial Invoice, B/L, inspector certificates) | Partly: a comparison exists (quantity, amount, consignee, shipper, B/L number, product, ports); it is not verified that uploaded documents supply the values, and weights and quality are not compared |

## 5. Audit trail (client's specification, 15 pages)

| Item | Status |
|---|---|
| Per-order chain of events, tamper check, 15-year retention (no automatic deletion), page by page, CSV, PDF, JSON, managers only | Built |
| Daily encrypted backup and locked copy of the chain head hashes | Not built: needs the Canada storage bucket |
| Business change and audit event saved together in one database transaction | Not built: needs a database setup that supports it |

## 6. Other open items from the client

| Item | Status |
|---|---|
| Alerts on every portal; list of stuck orders | Not built |
| Admin message inbox | Not built |
| Inspection photo and video | Not built |
| Canada AWS S3 storage | Not built (after testing) |
| Phone page titles too big (client's colleague) | Waiting: phone model or a screenshot |
| RBC Business Banking APIs | Waiting: the direct RBC link and what to do with it |
| Buyer leads and traffic (bulk buyers, ads, AI-assisted outreach) | Not built; an admin "Buyer leads" page was offered and is Waiting for the go-ahead |

## How we work from here

1. The client confirms this list once, line by line.
2. We build in the order of the client's tabs and rules, and report only against these lines.
3. One question at a time, only when a line cannot be built without the answer.

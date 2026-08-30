# E-Way Bill official-source snapshot

Checked: 2026-08-16. This project uses the GSTN E-Way Bill Developer Portal's current **v1.03** navigation and documents. It is a local dry-run implementation, not a NIC/GST connection.

| Rule | Implemented meaning | Official source / section | Local location |
|---|---|---|---|
| EWB-GEN-001..010 | GSTIN, document, PIN, item, HSN, value and distance shape checks | [Generate EWB v1.03](https://docs.ewaybillgst.gov.in/apidocs/), payloads/validations | `src/domain/eway.ts#validateEwayDraft` |
| EWB-PARTB-001..003 | Part-B absence/staleness and vehicle format | [Master codes](https://docs.ewaybillgst.gov.in/apidocs/master-codes-list.html), Update Part B v1.03 | `validateEwayDraft` |
| EWB-EXT-001..003 | Current transporter/delegate and ±8 hour extension window | [User Manual 1.6 §5.10](https://docs.ewaybillgst.gov.in/documents/usermanual_ewb.pdf), [Extend Validity](https://docs.ewaybillgst.gov.in/apidocs/version1.03/extend-validity.html) | `extensionPreflight` |
| validity | 200 km/day standard validity model | [GSTN release notes](https://docs.ewaybillgst.gov.in/apidocs/release-notes.html), 22 Dec 2020 change | `validityMs` |
| CEWB-001..006 | CEWB is a transporter trip sheet; each EWB stays independently valid and vehicle-consistent | [Official FAQ](https://docs.ewaybillgst.gov.in/html/faq.html), Consolidated EWB | `validateConsolidated` |
| cancellation | local dry-run cancellation only; never automatic on a shipment cancellation | [Official FAQ](https://docs.ewaybillgst.gov.in/html/faq.html) | `applyDryRun` |

The portal currently presents v1.03 operations including Generate, Update Part B, Update Transporter, Consolidate, Cancel, Reject, Extend Validity and Regenerate Consolidated EWB. Release notes dated 30 July 2026 describe future/held Ship-To and closure changes; they are deliberately not implemented in this bounded profile.

Multi-vehicle movement and recipient rejection are researched but out of scope: the product has no split-consignment execution or recipient-GSTIN identity workflow sufficient to model either safely. E-invoice/IRN is also out of scope; synthetic goods documents can carry only a clearly synthetic reference and do not create an IRN.

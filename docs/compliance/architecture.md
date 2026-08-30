# Compliance preflight architecture

`EwayComplianceProfile` pins source version `NIC_EWB_V1_03_2026_08`; all validation results retain the profile id and source-keyed rule IDs. `DryRunEwayBillGateway` is represented by pure `applyDryRun` operations: it validates and stores local request/history records but has no network client, credentials, tokens, QR codes, NIC acknowledgement, or official number.

Supported dry-run mappings are Generate, Part-B update, transporter update, consolidated/regenerate consolidated readiness, validity extension and cancellation. Multi-vehicle movement and rejection are intentionally unsupported. A consolidated EWB is modeled as a trip sheet over individual EWB records, never a replacement single EWB for multiple shippers.

Goods value comes from a synthetic `GoodsDocument`, distinct from carrier freight rates. The movement gate combines individual Part A/B, current operational vehicle/transporter, validity, and consolidated readiness. Shippers may prepare their own document records; fleet is limited to transport changes; drivers see readiness only; operations has review access. The session persists drafts, histories, source profile, goods documents and consolidated records without secrets.

THIS IS NOT GOVERNMENT CERTIFICATION. It is a curated local preflight based on the documented source snapshot and must not be used to assert legal applicability or government acceptance.

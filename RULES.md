# Clash Intelligence BI - Valid Result Status Rules

- **Open** = `resultstatus` **New + Active**.
- **Closed** = `resultstatus` **Resolved** only.
- **Total Valid** = Open + Closed.
- **Resolution Rate** = Closed / (Open + Closed) × 100%. If denominator is zero: **N/A**.
- Reviewed, Approved, Old, Ok, Unknown and any other status are ignored in all primary statistics.
- Flattened Navisworks XLSX uses `resultstatus` and `resultstatus27`, not test-level `status`.
- Raw records remain internally available for audit and history.
- The original HTML layout and CSS are unchanged.
- GUID-based new/removed measures compare valid clash result sets, not proof of physical resolution.

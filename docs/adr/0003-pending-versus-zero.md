# Pending versus zero is decided per criterion

A student's grade on an activity is Pending while no criterion has been graded. Pending activities do not count toward the current grade, and they stay Pending after publishing. Once any criterion is graded, the empty criteria count as 0. Not Submitted sets every criterion to 0 explicitly. The old Excel turned every failed lookup into a silent 0 (`IFERROR(VLOOKUP(...), 0)`), which hid grading gaps. The teacher wants "default 0", but not for work nobody has looked at yet.

## Consequences

- The first grade entered on a Pending activity after it was published is not an Amendment and needs no reason, but History still records it.
- Publishing an activity warns how many students are still Pending.
- Exporting grading-period or final grades warns while any grade is Pending.
